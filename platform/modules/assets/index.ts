/** Assets 模块（第三层）：平台声明投影资产中心（槽位目录 → 应用外壳 → 其余五层）、多端预览与能力资产目录。
 *
 * 展示层只做两件事：选资产（这里）→ 由区块装配出来（showcase/blocks.ts）。
 * 每种资产展示哪几块、什么顺序，登记在 blocks.ts 的 ASSET_VIEWS；模块里不再按资产手写页面结构。
 */
import { emptyState, esc } from '../../app/html.ts';
import { renderTabs } from '../../frontend/components/tabs/src/tabs.ts';
import type { ShowcaseCatalogView, ShowcaseEndView, ShowcaseStoryView } from '../../app/showcase/index.ts';
import type { AssetProjection } from '../../app/showcase/projection.ts';
import { renderAssetView } from '../../app/showcase/blocks.ts';
import { componentFacts, contractFacts, shellFacts, slotCardFacts, slotFacts, themeFacts } from '../../app/showcase/facts.ts';
import { phrase } from '../../app/showcase/glossary.ts';
import type { AssetPreviewEnd, AssetPreviewTheme } from '../../public/contracts/asset-preview/src/index.ts';
import type { NavigationNodeDef, NavigationSectionDef } from '../../public/contracts/navigation/src/index.ts';
import type { AppContext, KaiwuModule, ModulePageResult } from '../../app/types.ts';

type CategoryId = 'slot' | 'app-shell' | 'page-template' | 'block' | 'component' | 'theme' | 'contract';

const WORKBENCH_CATEGORIES: readonly { id: CategoryId; title: string; hint: string }[] = [
  { id: 'theme', title: '主题', hint: '界面外观由哪些 CSS 变量组成：按变量类型直接可视化' },
  { id: 'slot', title: '槽位目录', hint: '平台提供哪些标准槽位、每个槽位是什么、放在哪' },
  { id: 'app-shell', title: '应用外壳', hint: '页面长什么样：外壳目录 → 区域与排列、绑定表、断点变化、导航承载能力' },
  { id: 'page-template', title: '页面模板', hint: '这类页面该有哪些区、哪些状态（目录待建）' },
  { id: 'block', title: '业务区块 / 模式', hint: '常见组合怎么拼（目录待建）' },
  { id: 'component', title: '基础组件', hint: '具体控件有哪些、状态矩阵、尺寸、令牌依赖' },
  { id: 'contract', title: '契约与绑定', hint: '这些东西怎么接线：公开契约与依赖声明' },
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

function renderEndModeTabs(story: ShowcaseStoryView, endMode: EndMode): string {
  const items = story.ends.length > 1
    ? [{ id: 'all', label: '并排' }, ...story.ends.map((end) => ({ id: end.id, label: end.label }))]
    : story.ends.map((end) => ({ id: end.id, label: end.label }));
  return renderTabs({ key: 'aw-end-mode', items, value: endMode, ariaLabel: '预览端', inline: true });
}

function renderThemeTabs(story: ShowcaseStoryView, theme: AssetPreviewTheme): string {
  return renderTabs({
    key: 'aw-theme',
    items: story.themes.map((item) => ({ id: item, label: item === 'light' ? '浅色' : '深色' })),
    value: theme,
    ariaLabel: '预览主题',
    inline: true,
  });
}

function slugId(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item';
}

function catalogNavNodes(ctx: AppContext, category: CategoryId): NavigationNodeDef[] {
  return ctx.showcase.filter((item) => item.category === category).map((catalog, assetIndex) => ({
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
  }));
}

/** 资产中心主导航子树：主题 → 槽位目录 → 应用外壳 → 其余各层；每层声明直接投影，未建目录的分类标待建。 */
export function assetNavigation(ctx: AppContext): readonly NavigationSectionDef[] {
  const projection = ctx.projection;
  const categories: NavigationNodeDef[] = WORKBENCH_CATEGORIES.map((category, index) => {
    const base = { id: `assets.cat.${category.id}`, kind: 'group' as const, labelKey: category.title, iconId: 'folder', order: (index + 1) * 10 };
    let children: NavigationNodeDef[] = [];
    if (category.id === 'slot') {
      children = projection.slots.slice().sort((a, b) => a.id.localeCompare(b.id)).map((slot, slotIndex) => ({
        id: `assets.slot.${slugId(slot.id)}`, kind: 'page', labelKey: slot.label, iconId: 'layout-grid', order: (slotIndex + 1) * 10,
        target: { routeId: 'assets.catalog', params: { slot: slot.id } },
      }));
    } else if (category.id === 'component') {
      // 一个组件一条主线：父节点是组件详情，子节点是它声明的活样例；不再额外挂一份预览目录。
      children = projection.components.map((component, componentIndex) => ({
        id: `assets.component.${slugId(component.id)}`, kind: 'page' as const, labelKey: component.title, iconId: 'box', order: (componentIndex + 1) * 10,
        target: { routeId: 'assets.catalog', params: { component: component.id } },
        children: component.previews.map((story, storyIndex) => ({
          id: `assets.story.${slugId(component.id)}.${slugId(story.id)}`, kind: 'page' as const, labelKey: story.title, iconId: 'file-text', order: (storyIndex + 1) * 10,
          subtitle: story.ends.map((end) => phrase('breakpoint', end)).join(' · '),
          target: { routeId: 'assets.catalog', params: { asset: component.id, story: story.id } },
        })),
      }));
    } else if (category.id === 'theme') {
      children = projection.themes.map((theme, themeIndex) => ({
        id: `assets.theme.${slugId(theme.id)}`, kind: 'page' as const, labelKey: theme.title, iconId: 'sun', order: (themeIndex + 1) * 10,
        target: { routeId: 'assets.catalog', params: { 'theme-id': theme.id } },
      }));
    } else if (category.id === 'contract') {
      children = [...catalogNavNodes(ctx, 'contract'), ...projection.contracts.map((contract, contractIndex) => ({
        id: `assets.contract.${slugId(contract.id)}`, kind: 'page' as const, labelKey: contract.id, iconId: 'file-text', order: 100 + (contractIndex + 1) * 10,
        target: { routeId: 'assets.catalog', params: { contract: contract.id } },
      }))];
    } else {
      children = catalogNavNodes(ctx, category.id);
    }
    return children.length === 0 ? { ...base, state: 'planned' } : { ...base, children };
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

/* ---------------- 页面：只负责取资产与套用登记视图 ---------------- */

function renderSlotCatalog(projection: AssetProjection): string {
  const groups = [...new Set([...projection.slots.map((slot) => slot.group)])];
  const ordered = ['global', 'navigation', 'content', ...groups].filter((group, index, list) => list.indexOf(group) === index);
  const sections = ordered.map((group) => {
    const slots = projection.slots.filter((slot) => slot.group === group).sort((a, b) => a.id.localeCompare(b.id));
    if (slots.length === 0) return '';
    const cards = slots.map((slot) => `<article class="aw-card">${renderAssetView(slotCardFacts(projection, slot), { variant: 'card' })}</article>`).join('');
    return `<section class="aw-block aw-block--group">
      <header class="aw-section-head"><h3 class="kw-section-title">${esc(phrase('group', group))}</h3><span class="kw-muted">${slots.length} 个</span></header>
      <div class="aw-card-grid">${cards}</div>
    </section>`;
  }).join('');
  return `<section class="kw-stack asset-workbench" data-aw-root aria-labelledby="showcase-title">
    <div class="aw-head"><div><h2 class="kw-section-title" id="showcase-title">槽位目录</h2>
    <p class="kw-muted">平台能承载哪些内容：${projection.slots.length} 个语义槽位，直接投影自 <code>kaiwu.shell-slots/1</code> 与各外壳 <code>appearance/capabilities.json</code>。先在这里认识有哪些位置，再进外壳看它们各自摆在哪。</p></div></div>
    ${sections}
  </section>`;
}

function renderSlotPage(projection: AssetProjection, slotId: string): ModulePageResult {
  const slot = projection.slots.find((item) => item.id === slotId);
  if (!slot) return renderNotFound('槽位不存在', `没有找到槽位：${slotId}`);
  return { title: `资产中心 · ${slot.label}`, html: renderAssetView(slotFacts(projection, slot, projection.brand), { variant: 'slot' }) };
}

function renderNotFound(title: string, hint: string): ModulePageResult {
  return {
    title,
    html: `<section class="kw-stack asset-workbench" data-aw-root aria-labelledby="showcase-title">
      <div class="aw-head"><div><h2 class="kw-section-title" id="showcase-title">${esc(title)}</h2><p class="kw-muted">${esc(hint)}</p></div></div>
      ${emptyState('没有在现行声明里找到对应资产；这里不做推测性展示。')}
    </section>`,
  };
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
        asset: item.asset, story: s.id, title: s.title, description: s.description ?? '',
        ends: s.ends, defaultEnd: s.defaultEnd, themes: s.themes, defaultTheme: s.defaultTheme, previewUrl: s.previewUrl, previewUrls: s.previewUrls,
      };
    }
  }
  const config = {
    default: { asset: catalog.asset, story: story.id, ends: endMode, theme },
    catalogs: Object.fromEntries(ctx.showcase.map((item) => [item.asset, { title: item.title, version: item.version, kind: item.kind, renderable: item.renderable, diagnostic: item.diagnostic ?? '' }])),
    stories: storyConfigs,
  };
  const configJson = JSON.stringify(config).replace(/</g, '\\u003c');
  const shell = ctx.projection.shells.find((item) => item.id === catalog.asset);
  const declaration = shell ? renderAssetView(shellFacts(ctx.projection, shell), { blocks: ['placements', 'table', 'provenance'], variant: 'shell-declaration' }) : '';
  return `<section class="kw-stack asset-workbench" data-aw-root aria-labelledby="showcase-title">
    <div class="aw-head">
      <div>
        <h2 class="kw-section-title" id="showcase-title">${esc(catalog.title)}</h2>
        <p class="kw-muted">${esc(catalog.description ?? '应用外壳声明投影与多端故事预览：导航栏选外壳与故事，顶部切端与主题，中间画布直接交互。')}</p>
      </div>
      <div class="aw-toolbar" role="group" aria-label="预览工具条">
        <div class="aw-group"><span class="aw-label">端</span><div class="aw-switch" data-aw-end-modes>${renderEndModeTabs(story, endMode)}</div></div>
        <div class="aw-group"><span class="aw-label">主题</span><div class="aw-switch" data-aw-themes>${renderThemeTabs(story, theme)}</div></div>
        <button type="button" class="kw-btn is-sm is-ghost" data-aw-refresh>刷新预览</button>
      </div>
    </div>
    ${declaration}
    <div class="aw-main">
      <header class="aw-story-head">
        <div><h3 class="aw-story-title" data-aw-story-title>${esc(story.title)}</h3><p class="aw-story-desc" data-aw-story-desc>${esc(story.description ?? '')}</p></div>
        <span class="aw-meta" data-aw-story-meta>${esc(catalog.title)} v${esc(catalog.version)} · <code>${esc(story.id)}</code></span>
      </header>
      <div data-aw-stage-wrap>${renderStage(catalog, story, endMode, theme)}</div>
    </div>
    <script type="application/json" id="aw-config">${configJson}</script>
  </section>`;
}

function renderCatalog(ctx: AppContext, params: Record<string, string> = {}): ModulePageResult {
  if (ctx.catalog.length === 0) {
    return { title: '资产中心', html: emptyState('没有读取到资产目录（platform/governance/standards/能力资产目录.json）。') };
  }
  const projection = ctx.projection;
  if (params.slot) return renderSlotPage(projection, params.slot);
  if (params.component) {
    const component = projection.components.find((item) => item.id === params.component);
    return component
      ? { title: `资产中心 · ${component.title}`, html: renderAssetView(componentFacts(component), { variant: 'component' }) }
      : renderNotFound('组件不存在', `没有找到组件：${params.component}`);
  }
  if (params['theme-id']) {
    const theme = projection.themes.find((item) => item.id === params['theme-id']);
    return theme
      ? { title: `资产中心 · ${theme.title}`, html: renderAssetView(themeFacts(theme), { variant: 'theme' }) }
      : renderNotFound('主题不存在', `没有找到主题：${params['theme-id']}`);
  }
  if (params.contract) {
    const contract = projection.contracts.find((item) => item.id === params.contract);
    return contract
      ? { title: `资产中心 · ${contract.id}`, html: renderAssetView(contractFacts(contract), { variant: 'contract' }) }
      : renderNotFound('契约不存在', `没有找到契约：${params.contract}`);
  }
  if (params.asset || params.story) return { title: '资产中心', html: renderWorkbench(ctx, params) };
  return { title: '资产中心', html: renderSlotCatalog(projection) };
}

export const assetsModule: KaiwuModule = {
  registration: {
    id: 'assets', titleKey: 'nav.assets', slots: ['primary-nav', 'main'],
    routes: [{ id: 'assets.catalog', path: '/assets', titleKey: 'page.assets', iconId: 'box', tab: 'single' }],
    navigation: [{ id: 'workspace', labelKey: '工作', role: 'primary', order: 10, items: [{ id: 'nav.assets', kind: 'page', labelKey: '资产中心', iconId: 'box', order: 50, target: { routeId: 'assets.catalog' } }] }],
  },
  navigationFor: assetNavigation,
  pages: { 'assets.catalog': renderCatalog },
};
