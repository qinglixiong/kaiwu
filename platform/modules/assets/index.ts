/** Assets 模块（第三层）：平台能力资产目录 + 资产体验中心（应用内工作台：六层分类、故事树、多端画布、主题切换）。 */
import { badge, emptyState, esc, pageHead } from '../../app/html.ts';
import type { ShowcaseCatalogView, ShowcaseEndView, ShowcaseStoryView } from '../../app/showcase/index.ts';
import type { AssetPreviewEnd, AssetPreviewTheme } from '../../public/contracts/asset-preview/src/index.ts';
import type { NavigationNodeDef, NavigationSectionDef } from '../../public/contracts/navigation/src/index.ts';
import type { AppContext, KaiwuModule, ModulePageResult } from '../../app/types.ts';

type CategoryId = 'app-shell' | 'page-template' | 'block' | 'component' | 'theme' | 'contract';

const WORKBENCH_CATEGORIES: readonly { id: CategoryId; title: string; hint: string }[] = [
  { id: 'app-shell', title: '应用外壳', hint: '壳分区、导航模型、顶栏、标签栏、底栏、右浮层、多端行为、壳状态' },
  { id: 'page-template', title: '页面模板', hint: '概览、列表、详情、表单/编辑、设置' },
  { id: 'block', title: '业务区块 / 模式', hint: '统计卡、筛选条、数据表格、时间线、看板等组合模式' },
  { id: 'component', title: '基础组件', hint: '按钮、输入、徽标、菜单、表格等原子控件与状态矩阵' },
  { id: 'theme', title: '主题令牌', hint: '浅 / 深主题色板、间距、字体、圆角与焦点环' },
  { id: 'contract', title: '契约与宿主绑定', hint: '资产预览、页面实例与宿主能力的机读契约' },
];

type EndMode = 'all' | AssetPreviewEnd;

interface Selection {
  catalog: ShowcaseCatalogView;
  story: ShowcaseStoryView;
  endMode: EndMode;
  theme: AssetPreviewTheme;
}

function resolveSelection(ctx: AppContext, params: Record<string, string>): Selection | null {
  const catalogs = ctx.showcase;
  const catalog = catalogs.find((item) => item.asset === params.asset)
    ?? catalogs.find((item) => item.stories.length > 0)
    ?? catalogs[0];
  if (!catalog) return null;
  const story = catalog.stories.find((item) => item.id === params.story) ?? catalog.stories[0];
  if (!story) return null;
  const ends = story.ends;
  let endMode: EndMode = ends.length === 1 ? ends[0]!.id : 'all';
  if (ends.length > 1 && params.ends && params.ends !== 'all' && ends.some((end) => end.id === params.ends)) endMode = params.ends as AssetPreviewEnd;
  const theme = story.themes.includes(params.theme as AssetPreviewTheme) ? params.theme as AssetPreviewTheme : story.defaultTheme;
  return { catalog, story, endMode, theme };
}

function visibleEnds(story: ShowcaseStoryView, endMode: EndMode): readonly ShowcaseEndView[] {
  const ends = endMode === 'all' ? story.ends : story.ends.filter((end) => end.id === endMode);
  return ends.length > 0 ? ends : story.ends;
}

function renderFrame(catalog: ShowcaseCatalogView, story: ShowcaseStoryView, theme: AssetPreviewTheme, end: ShowcaseEndView): string {
  const src = story.previewUrls[theme][end.id] ?? story.previewUrl;
  return `<figure class="aw-frame" data-aw-frame="${esc(end.id)}">
    <figcaption class="aw-frame-cap"><strong>${esc(end.label)}</strong><span>${end.width}&times;${end.height}</span></figcaption>
    <div class="aw-viewport" data-aw-w="${end.width}" data-aw-h="${end.height}">
      <iframe src="${esc(src)}" width="${end.width}" height="${end.height}" title="${esc(catalog.title)} · ${esc(story.title)} · ${esc(end.label)}" loading="eager"></iframe>
    </div>
  </figure>`;
}

function renderStage(catalog: ShowcaseCatalogView, story: ShowcaseStoryView, endMode: EndMode, theme: AssetPreviewTheme): string {
  if (!catalog.renderable) {
    return `<div class="aw-unavailable">${esc(catalog.diagnostic ?? '暂无预览渲染器')}</div>`;
  }
  const frames = visibleEnds(story, endMode).map((end) => renderFrame(catalog, story, theme, end)).join('');
  const stack = endMode === 'all' && visibleEnds(story, endMode).length > 1 ? ' is-multi' : '';
  return `<div class="aw-stage${stack}" data-aw-stage>${frames}</div>`;
}

function renderEndModeButtons(story: ShowcaseStoryView, endMode: EndMode): string {
  const buttons: string[] = [];
  if (story.ends.length > 1) {
    buttons.push(`<button type="button" class="aw-seg-btn" data-aw-end-mode="all" aria-pressed="${endMode === 'all'}">并排</button>`);
  }
  for (const end of story.ends) {
    buttons.push(`<button type="button" class="aw-seg-btn" data-aw-end-mode="${esc(end.id)}" aria-pressed="${endMode === end.id}">${esc(end.label)}</button>`);
  }
  return buttons.join('');
}

function renderThemeButtons(story: ShowcaseStoryView, theme: AssetPreviewTheme): string {
  return story.themes.map((item) => `<button type="button" class="aw-seg-btn" data-aw-theme="${esc(item)}" aria-pressed="${theme === item}">${item === 'light' ? '浅色' : '深色'}</button>`).join('');
}

function slugId(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item';
}

/** 资产中心局部导航树：分类分组 → 资产分支页 → 故事页面项；由平台解析为导航根与激活路径。 */
export function assetNavigation(ctx: AppContext): readonly NavigationSectionDef[] {
  const categories: NavigationNodeDef[] = WORKBENCH_CATEGORIES.map((category, index) => {
    const catalogs = ctx.showcase.filter((item) => item.category === category.id);
    const base = { id: `assets.cat.${category.id}`, kind: 'group' as const, labelKey: category.title, iconId: 'folder', order: (index + 1) * 10 };
    if (catalogs.length === 0) return { ...base, state: 'planned' };
    return {
      ...base,
      children: catalogs.map((catalog, assetIndex) => ({
        id: `assets.asset.${slugId(catalog.asset)}`,
        kind: 'page' as const,
        labelKey: catalog.title,
        iconId: 'box',
        order: (assetIndex + 1) * 10,
        target: { routeId: 'assets.catalog', params: { asset: catalog.asset } },
        children: catalog.stories.map((story, storyIndex) => ({
          id: `assets.story.${slugId(catalog.asset)}.${slugId(story.id)}`,
          kind: 'page' as const,
          labelKey: story.title,
          iconId: 'file-text',
          subtitle: story.ends.map((end) => end.label).join(' · '),
          order: (storyIndex + 1) * 10,
          target: { routeId: 'assets.catalog', params: { asset: catalog.asset, story: story.id } },
        })),
      })),
    };
  });
  return [{
    id: 'workspace',
    labelKey: '工作',
    role: 'primary',
    order: 10,
    items: [{
      id: 'nav.assets',
      kind: 'page',
      labelKey: '资产中心',
      iconId: 'box',
      order: 50,
      target: { routeId: 'assets.catalog' },
      children: categories,
    }],
  }];
}

function renderWorkbench(ctx: AppContext, params: Record<string, string>): string {
  const selection = resolveSelection(ctx, params);
  if (!selection) {
    return `<section class="kw-stack asset-workbench" data-aw-root aria-labelledby="showcase-title">
      <h2 class="kw-section-title" id="showcase-title">资产体验中心</h2>
      ${emptyState('还没有资产提供预览故事（在资产 manifest.preview 声明 stories/*.json）。')}
    </section>`;
  }
  const { catalog, story, endMode, theme } = selection;
  const storyConfigs: Record<string, unknown> = {};
  for (const item of ctx.showcase) {
    for (const s of item.stories) {
      storyConfigs[`${item.asset}::${s.id}`] = {
        asset: item.asset,
        story: s.id,
        title: s.title,
        description: s.description ?? '',
        ends: s.ends,
        defaultEnd: s.defaultEnd,
        themes: s.themes,
        defaultTheme: s.defaultTheme,
        previewUrl: s.previewUrl,
        previewUrls: s.previewUrls,
      };
    }
  }
  const config = {
    default: { asset: catalog.asset, story: story.id, ends: endMode, theme },
    catalogs: Object.fromEntries(ctx.showcase.map((item) => [item.asset, { title: item.title, version: item.version, kind: item.kind, renderable: item.renderable, diagnostic: item.diagnostic ?? '' }])),
    stories: storyConfigs,
  };
  const configJson = JSON.stringify(config).replace(/</g, '\\u003c');
  return `<section class="kw-stack asset-workbench" data-aw-root aria-labelledby="showcase-title">
    <div class="aw-head">
      <div>
        <h2 class="kw-section-title" id="showcase-title">资产体验中心</h2>
        <p class="kw-muted">按应用开发六层资产在界面内连续预览：导航栏选分类与故事，顶部切端与主题，中间画布直接交互；不跳新标签。</p>
      </div>
      <div class="aw-toolbar" role="group" aria-label="预览工具条">
        <div class="aw-group"><span class="aw-label">端</span><div class="aw-seg" data-aw-end-modes>${renderEndModeButtons(story, endMode)}</div></div>
        <div class="aw-group"><span class="aw-label">主题</span><div class="aw-seg" data-aw-themes>${renderThemeButtons(story, theme)}</div></div>
        <button type="button" class="kw-btn is-sm is-ghost" data-aw-refresh>刷新预览</button>
      </div>
    </div>
    <div class="aw-main">
        <header class="aw-story-head">
          <div>
            <h3 class="aw-story-title" data-aw-story-title>${esc(story.title)}</h3>
            <p class="aw-story-desc" data-aw-story-desc>${esc(story.description ?? '')}</p>
          </div>
          <span class="aw-meta" data-aw-story-meta>${esc(catalog.title)} v${esc(catalog.version)} · <code>${esc(story.id)}</code></span>
        </header>
        <div data-aw-stage-wrap>${renderStage(catalog, story, endMode, theme)}</div>
    </div>
    <script type="application/json" id="aw-config">${configJson}</script>
  </section>`;
}

function renderCatalogTable(ctx: AppContext): string {
  const buckets = new Map<string, number>();
  for (const entry of ctx.catalog) buckets.set(entry.bucket ?? 'unknown', (buckets.get(entry.bucket ?? 'unknown') ?? 0) + 1);
  const summary = [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([bucket, count]) => badge(`${bucket} ${count}`)).join(' ');
  const rows = ctx.catalog.map((entry) => `<tr>
      <td><strong>${esc(entry.asset)}</strong></td>
      <td>${badge(entry.version ?? '—')}</td>
      <td>${esc(entry.bucket ?? '—')} / ${esc(entry.kind ?? '—')}</td>
      <td><code>${esc(entry.source ?? '—')}</code></td>
      <td>${esc(entry.summary ?? '')}</td>
      <td>${entry.dependencies}</td>
    </tr>`).join('');
  return `<details class="aw-catalog-details">
    <summary>平台能力资产目录（${ctx.catalog.length}）</summary>
    <p class="kw-muted" style="margin:8px 0">${summary}</p>
    <div class="aw-table-wrap"><table class="kw-table"><thead><tr><th>资产</th><th>版本</th><th>桶 / 种类</th><th>来源</th><th>摘要</th><th>依赖数</th></tr></thead><tbody>${rows}</tbody></table></div>
  </details>`;
}

function renderCatalog(ctx: AppContext, params?: Record<string, string>): ModulePageResult {
  if (ctx.catalog.length === 0) {
    return { title: '资产中心', html: pageHead('资产中心', '平台能力资产目录') + emptyState('没有读取到资产目录（platform/governance/standards/能力资产目录.json）。') };
  }
  return {
    title: '资产中心',
    html: pageHead('资产中心', `${ctx.catalog.length} 项平台能力资产 · 唯一治理源 platform/frontend 等目录`)
      + renderWorkbench(ctx, params ?? {})
      + renderCatalogTable(ctx),
  };
}

export const assetsModule: KaiwuModule = {
  registration: {
    id: 'assets',
    titleKey: 'nav.assets',
    slots: ['primary-nav', 'main'],
    routes: [{ id: 'assets.catalog', path: '/assets', titleKey: 'page.assets', iconId: 'box', tab: 'single', localNav: true }],
    navigation: [{
      id: 'workspace',
      labelKey: '工作',
      role: 'primary',
      order: 10,
      items: [{ id: 'nav.assets', kind: 'page', labelKey: '资产中心', iconId: 'box', order: 50, target: { routeId: 'assets.catalog' } }],
    }],
  },
  navigationFor: assetNavigation,
  pages: { 'assets.catalog': renderCatalog },
};
