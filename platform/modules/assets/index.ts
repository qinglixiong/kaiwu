/** Assets 模块（第三层）：平台声明投影资产中心（槽位目录 → 应用外壳 → 其余五层）、多端预览与能力资产目录。 */
import { badge, emptyState, esc } from '../../app/html.ts';
import type { ShowcaseCatalogView, ShowcaseEndView, ShowcaseStoryView } from '../../app/showcase/index.ts';
import type { AssetProjection, ComponentProjection, ContractProjection, ShellProjection, SlotProjection, ThemeProjection } from '../../app/showcase/projection.ts';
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

const GROUP_LABELS: Readonly<Record<string, string>> = { global: '全局', navigation: '导航', content: '内容' };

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
      children = [...catalogNavNodes(ctx, 'component'), ...projection.components.map((component, componentIndex) => ({
        id: `assets.component.${slugId(component.id)}`, kind: 'page' as const, labelKey: component.title, iconId: 'box', order: 100 + (componentIndex + 1) * 10,
        target: { routeId: 'assets.catalog', params: { component: component.id } },
      }))];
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

function bindingText(bindings: SlotProjection['layouts'][number]['bindings']): string {
  if (bindings.length === 0) return '—';
  return bindings.map((binding) => `${binding.breakpoint}: ${binding.region} / ${binding.presentation}${binding.order === undefined ? '' : ` #${binding.order}`}`).join('；');
}

function renderSlotList(projection: AppContext['projection']): string {
  const groups = ['global', 'navigation', 'content'];
  const sections = groups.map((group) => {
    const slots = projection.slots.filter((slot) => slot.group === group).sort((a, b) => a.id.localeCompare(b.id));
    const rows = slots.map((slot) => `<tr>
      <td><a href="#/assets.catalog?slot=${esc(slot.id)}"><strong>${esc(slot.label)}</strong></a> <code>${esc(slot.id)}</code></td>
      <td>${esc(slot.description)}</td>
      <td>${slot.baseline ? badge('底线') : '—'}</td>
      <td>${slot.layouts.map((layout) => `${esc(layout.layout)}: ${esc(layout.state)}`).join(' · ') || '—'}</td>
    </tr>`).join('');
    return `<section class="kw-stack"><h3 class="kw-section-title">${esc(GROUP_LABELS[group] ?? group)}</h3>
      <div class="aw-table-wrap"><table class="kw-table"><thead><tr><th>槽位</th><th>承载什么</th><th>级别</th><th>外壳能力状态</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  }).join('');
  return `<section class="kw-stack asset-workbench" data-aw-root aria-labelledby="showcase-title">
    <div class="aw-head"><div><h2 class="kw-section-title" id="showcase-title">槽位目录</h2>
    <p class="kw-muted">平台能承载哪些内容：12 个固定语义槽位，直接投影自 <code>kaiwu.shell-slots/1</code> 与各外壳 <code>appearance/capabilities.json</code>。</p></div></div>
    ${sections}
  </section>`;
}

function renderBrandDetail(slot: SlotProjection, brand: AssetProjection['brand'], projection: AssetProjection): string {
  const mark = brand.markSvg ? `<span class="aw-brand-mark" aria-hidden="true">${brand.markSvg}</span>` : '';
  const placementCards = slot.layouts.map((layout) => {
    const shell = projection.shells.find((item) => item.id === layout.layout);
    const bindings = layout.resolvedBindings ?? layout.bindings;
    const regionNames = [...new Set(bindings.map((binding) => shell?.regions.find((region) => region.id === binding.region)?.label ?? binding.region))];
    const targetLabel = layout.degradedTo ? projection.slots.find((item) => item.id === layout.degradedTo)?.label ?? layout.degradedTo : '';
    const technicalTip = `${layout.layout} · ${layout.state}${layout.degradedTo ? ` → ${layout.degradedTo}` : ''} · ${bindingText(bindings)}`;
    return `<article class="aw-placement-card">
      <div class="aw-placement-head">${mark}<div><strong>${esc(layout.title)}</strong>
      <span class="kw-muted">${esc(regionNames.join(' / ') || '外壳内')}${targetLabel ? ` · 由「${esc(targetLabel)}」位置承载` : ''}</span></div>
      <button type="button" class="aw-info-btn aw-tip" aria-label="查看承载方式的技术参数" data-tip="${esc(technicalTip)}">i</button></div>
      <p class="kw-muted">${layout.degradedTo ? `出现在${esc(regionNames.join(' / ') || '外壳内')}的「${esc(targetLabel)}」位置，与它合并为一个入口。` : `出现在${esc(regionNames.join(' / ') || '外壳内')}的「品牌标识」位置。`}</p>
    </article>`;
  }).join('');
  const techShellRows = slot.layouts.map((layout) => `<tr><td><a href="#/assets.catalog?asset=${esc(layout.layout)}"><strong>${esc(layout.title)}</strong></a> <code>${esc(layout.layout)}</code></td><td>${badge(layout.state)}</td><td>${layout.degradedTo ? `显式降级到 <code>${esc(layout.degradedTo)}</code> · 解析落点：${esc(bindingText(layout.resolvedBindings ?? []))}` : esc(bindingText(layout.bindings))}</td></tr>`).join('');
  return `<section class="kw-stack asset-workbench aw-detail" data-aw-root aria-labelledby="showcase-title">
    <div class="aw-brand-hero">
      ${mark}
      <div class="aw-brand-id">
        <span class="aw-eyebrow">品牌标识 · ${esc(slot.id)}</span>
        <h2 class="aw-hero-title" id="showcase-title">${esc(brand.fullName)}</h2>
        <p class="kw-muted">${esc(slot.description)}</p>
      </div>
      <span class="aw-brand-pill">${slot.baseline ? '平台底线槽位' : '标准槽位'}</span>
    </div>

    <div class="aw-detail-section">
      <div class="aw-section-head"><h3 class="kw-section-title">在界面中的位置</h3><span class="kw-muted">按各应用外壳的现行声明自动生成。</span></div>
      <div class="aw-placement-grid">${placementCards || '<p class="kw-muted">当前没有外壳声明承载该槽位。</p>'}</div>
    </div>

    <details class="aw-tech-details">
      <summary>技术信息（专业查看）</summary>
      <p class="kw-muted">以下内容直接投影自 <code>${esc(brand.source)}</code> 与各外壳槽位绑定声明，页面不维护手写副本；平台声明变化后本页自动同步。</p>
      <table class="kw-table"><tbody>
        <tr><th>品牌名称</th><td>${esc(brand.name)} / ${esc(brand.internationalName)} / ${esc(brand.fullName)}</td></tr>
        <tr><th>品牌标识</th><td><code>${esc(brand.markIconId)}</code>${brand.markDescription ? ` · ${esc(brand.markDescription)}` : ''}</td></tr>
        <tr><th>外壳标题 / 项目切换器</th><td>${esc(brand.railTitle ?? '—')} / ${esc(brand.projectSwitcherLabel ?? '—')}</td></tr>
        <tr><th>品牌入口</th><td><code>${esc(brand.homeRoute ?? '—')}</code></td></tr>
      </tbody></table>
      <h4 class="kw-section-title">各外壳承载方式</h4>
      <div class="aw-table-wrap"><table class="kw-table"><thead><tr><th>承载外壳</th><th>能力状态</th><th>落点与呈现</th></tr></thead><tbody>${techShellRows || '<tr><td colspan="3" class="kw-muted">未声明</td></tr>'}</tbody></table></div>
    </details>
  </section>`;
}

function renderSlotDetail(slot: SlotProjection, projection: AssetProjection): string {
  if (slot.id === 'brand') return renderBrandDetail(slot, projection.brand, projection);
  const rows = slot.layouts.map((layout) => `<tr>
    <td><a href="#/assets.catalog?asset=${esc(layout.layout)}"><strong>${esc(layout.title)}</strong></a> <code>${esc(layout.layout)}</code></td>
    <td>${badge(layout.state)}</td><td>${layout.degradedTo ? `显式降级到 <code>${esc(layout.degradedTo)}</code> · ${esc(bindingText(layout.resolvedBindings ?? []))}` : esc(bindingText(layout.bindings))}</td></tr>`).join('');
  return `<section class="kw-stack asset-workbench" data-aw-root aria-labelledby="showcase-title">
    <div class="aw-head"><div><h2 class="kw-section-title" id="showcase-title">${esc(slot.label)} <code>${esc(slot.id)}</code></h2>
    <p class="kw-muted">${esc(slot.description)} · 分组：${esc(GROUP_LABELS[slot.group] ?? slot.group)} · ${slot.baseline ? '平台底线槽位' : '非底线槽位'}</p></div></div>
    <div class="aw-table-wrap"><table class="kw-table"><thead><tr><th>承载外壳</th><th>能力状态</th><th>落点与呈现</th></tr></thead><tbody>${rows}</tbody></table></div>
  </section>`;
}

function renderShellDeclaration(shell: ShellProjection): string {
  const regions = shell.regions.map((region) => `<tr><td><code>${esc(region.id)}</code> ${esc(region.label)}</td><td>${esc(region.role)}</td><td>${esc(region.description)}</td></tr>`).join('');
  const bindings = shell.slots.map((slot) => `<tr><td><code>${esc(slot.slot)}</code></td><td>${badge(slot.state)}</td><td>${esc(bindingText(slot.bindings))}</td></tr>`).join('');
  const nav = shell.navigation;
  const navText = [
    nav.presentation ? `呈现：${nav.presentation}` : '',
    nav.maxDepth !== undefined ? `最大深度：${nav.maxDepth === null ? '不限' : String(nav.maxDepth)}` : '',
    nav.localNav ? `局部导航：${nav.localNav.state ?? '—'}${nav.localNav.presentation ? ` / ${nav.localNav.presentation}` : ''}` : '',
  ].filter(Boolean).join(' · ');
  return `<details class="aw-catalog-details" open><summary>外壳声明投影 · ${esc(shell.title)} v${esc(shell.version)}</summary>
    <p class="kw-muted" style="margin:8px 0">${esc(shell.description)}</p>
    <p class="kw-muted">导航承载能力：${esc(navText || '未声明')}</p>
    <h4 class="kw-section-title">物理区域</h4><div class="aw-table-wrap"><table class="kw-table"><thead><tr><th>区域</th><th>角色</th><th>说明</th></tr></thead><tbody>${regions}</tbody></table></div>
    <h4 class="kw-section-title" style="margin-top:12px">槽位绑定</h4><div class="aw-table-wrap"><table class="kw-table"><thead><tr><th>槽位</th><th>状态</th><th>落点与呈现</th></tr></thead><tbody>${bindings}</tbody></table></div>
  </details>`;
}

function renderComponentDetail(component: ComponentProjection): string {
  const stateChips = component.states.length === 0 ? '<span class="kw-muted">外观声明未提供状态矩阵</span>' : component.states.map((state) => badge(`${state.name}${state.declared ? '' : ' · 不适用'}`)).join(' ');
  const surface = component.publicSurface.map((item) => `<li><code>${esc(item)}</code></li>`).join('');
  const tokens = component.tokens.map((token) => `<code>${esc(token)}</code>`).join(' ');
  return `<section class="kw-stack asset-workbench" data-aw-root aria-labelledby="showcase-title">
    <div class="aw-head"><div><h2 class="kw-section-title" id="showcase-title">${esc(component.title)} <code>${esc(component.id)}</code></h2>
    <p class="kw-muted">v${esc(component.version)} · ${component.hasSkin ? '已声明独立皮肤 appearance.json' : '无独立皮肤声明'}${component.maturity ? ` · 成熟度 ${esc(component.maturity)}` : ''}</p></div></div>
    <h3 class="kw-section-title">状态矩阵</h3><p>${stateChips}</p>
    <h3 class="kw-section-title">尺寸</h3><p>${component.sizes.length > 0 ? component.sizes.map((size) => badge(size)).join(' ') : '<span class="kw-muted">未声明</span>'}</p>
    <h3 class="kw-section-title">令牌依赖</h3><p>${tokens || '<span class="kw-muted">未声明</span>'}</p>
    <h3 class="kw-section-title">交互模型</h3><p class="kw-muted">${esc(component.interactionModel ?? '未声明')}</p>
    <h3 class="kw-section-title">公开接口</h3><ul>${surface}</ul>
  </section>`;
}

function tokenSpecimen(token: ThemeProjection['tokens'][number]): string {
  const variable = `var(${token.name})`;
  switch (token.group) {
    case 'color':
      return `<span class="aw-token-color" style="background:${token.light && token.dark ? `linear-gradient(90deg, ${esc(token.light)} 50%, ${esc(token.dark)} 50%)` : variable}" aria-hidden="true"></span>`;
    case 'font-family':
      return `<span class="aw-token-specimen aw-token-font-family" style="font-family:${variable}">开物 Aa</span>`;
    case 'font':
      return `<span class="aw-token-specimen" style="font-size:${variable};line-height:1">Aa</span>`;
    case 'leading':
      return `<span class="aw-token-specimen aw-token-leading" style="line-height:${variable}">文字行高<br>样例对照</span>`;
    case 'weight':
      return `<span class="aw-token-specimen" style="font-weight:${variable}">文字粗细</span>`;
    case 'space':
      return `<span class="aw-token-track"><span class="aw-token-bar" style="width:${variable}" aria-hidden="true"></span></span>`;
    case 'size':
      return `<span class="aw-token-track"><span class="aw-token-box" style="height:${variable}" aria-hidden="true"></span></span>`;
    case 'radius':
      return `<span class="aw-token-specimen aw-token-radius" style="border-radius:${variable}" aria-hidden="true"></span>`;
    case 'border':
      return `<span class="aw-token-track"><span class="aw-token-border" style="border-top-width:${variable}" aria-hidden="true"></span></span>`;
    case 'shadow':
      return `<span class="aw-token-track is-tall"><span class="aw-token-shadow" style="box-shadow:${variable}" aria-hidden="true"></span></span>`;
    case 'motion':
      return token.name.includes('ease')
        ? `<span class="aw-token-track is-tall"><span class="aw-token-dot" style="animation-timing-function:${variable}" aria-hidden="true"></span></span>`
        : `<span class="aw-token-track is-tall"><span class="aw-token-dot" style="animation-duration:${variable}" aria-hidden="true"></span></span>`;
    case 'icon':
      return token.name.includes('stroke')
        ? `<span class="aw-token-specimen">线宽 ${esc(token.light ?? '—')}</span>`
        : `<span class="aw-token-track"><span class="aw-token-icon" style="width:${variable};height:${variable}" aria-hidden="true"></span></span>`;
    case 'effect':
      return `<span class="aw-token-track is-tall"><span class="aw-token-effect" style="filter:blur(${variable})" aria-hidden="true"></span></span>`;
    case 'underline':
      return `<span class="aw-token-specimen aw-token-underline" style="text-underline-offset:${variable}">下划线文字</span>`;
    default:
      return `<span class="aw-token-specimen">${esc(token.light ?? '—')}</span>`;
  }
}

function renderTabRow(kind: string, items: ReadonlyArray<{ id: string; label: string; count?: number }>, ariaLabel: string, secondary = false): string {
  const buttons = items.map((item, index) => `<button type="button" class="aw-tab" role="tab" id="${esc(kind)}-tab-${esc(item.id)}" data-tab-value="${esc(item.id)}" data-tab-label="${esc(item.label)}"${item.count === undefined ? '' : ` data-tab-count="${item.count}"`} aria-selected="${index === 0}" aria-controls="${esc(kind)}-panel-${esc(item.id)}"><span class="aw-tab-label">${esc(item.label)}</span>${item.count === undefined ? '' : `<span class="aw-tab-count">${item.count}</span>`}</button>`).join('');
  const gridIcon = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="2" y="2" width="4.5" height="4.5" rx="1"/><rect x="9.5" y="2" width="4.5" height="4.5" rx="1"/><rect x="2" y="9.5" width="4.5" height="4.5" rx="1"/><rect x="9.5" y="9.5" width="4.5" height="4.5" rx="1"/></svg>';
  const prevIcon = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M10 3.5 5.5 8 10 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const nextIcon = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  return `<div class="kw-row aw-tab-row${secondary ? ' is-secondary' : ''}" data-tab-row="${esc(kind)}">
    <button type="button" class="aw-tab-expand" data-tab-expand aria-label="展开全部${esc(ariaLabel)}" aria-expanded="false" title="展开全部">${gridIcon}</button>
    <div class="aw-tab-track" role="tablist" aria-label="${esc(ariaLabel)}" data-tab-track>${buttons}</div>
    <button type="button" class="aw-tab-nav prev" data-tab-nav="-1" aria-label="向左滚动${esc(ariaLabel)}" title="向左">${prevIcon}</button>
    <button type="button" class="aw-tab-nav next" data-tab-nav="1" aria-label="向右滚动${esc(ariaLabel)}" title="向右">${nextIcon}</button>
    <div class="aw-tab-popover" data-tab-popover hidden></div>
  </div>`;
}

function tokenCards(tokens: ThemeProjection['tokens']): string {
  return tokens.map((token) => {
    const tip = `${token.name} · 浅色 ${token.light ?? '—'} · 深色 ${token.dark ?? '—'}`;
    return `<article class="aw-token-card">
      <div class="aw-token-stage">${tokenSpecimen(token)}</div>
      <div class="aw-token-meta"><strong>${esc(token.label)}</strong></div>
      <button type="button" class="aw-info-btn aw-tip" aria-label="查看${esc(token.label)}的技术参数" data-tip="${esc(tip)}">i</button>
    </article>`;
  }).join('');
}

function renderThemeDetail(theme: ThemeProjection): string {
  const techRows = theme.tokens.map((token) => `<tr><td><code>${esc(token.name)}</code></td><td>${esc(token.group)}</td><td>${token.light !== undefined ? `<code>${esc(token.light)}</code>` : '—'}</td><td>${token.dark !== undefined ? `<code>${esc(token.dark)}</code>` : '—'}</td></tr>`).join('');
  const typeRow = renderTabRow('theme-type', theme.groups.map((group) => ({ id: group.id, label: group.label, count: group.tokens.length })), '变量类型');
  const panels = theme.groups.map((group, index) => {
    const groupId = `theme-type-panel-${group.id}`;
    let body = '';
    if (group.subgroups && group.subgroups.length > 0) {
      const subRow = renderTabRow('color-family', group.subgroups.map((sub) => ({ id: sub.id, label: sub.label, count: sub.tokens.length })), '颜色分类', true);
      const subPanels = group.subgroups.map((sub, subIndex) => `<div class="aw-token-grid" role="tabpanel" id="color-family-panel-${esc(sub.id)}" aria-labelledby="color-family-tab-${esc(sub.id)}" data-tab-panel="color-family" data-tab-value="${esc(sub.id)}" ${subIndex === 0 ? '' : 'hidden'}>${tokenCards(sub.tokens)}</div>`).join('');
      body = `<div class="aw-color-panel">
        <div class="aw-color-head"><span class="kw-muted">色块左为浅色、右为深色；悬停卡片查看变量名与浅深取值。</span></div>
        ${subRow}
        ${subPanels}
      </div>`;
    } else {
      body = `<div class="aw-token-grid">${tokenCards(group.tokens)}</div>`;
    }
    return `<div class="aw-theme-panel" role="tabpanel" id="${groupId}" aria-labelledby="theme-type-tab-${esc(group.id)}" data-tab-panel="theme-type" data-tab-value="${esc(group.id)}" ${index === 0 ? '' : 'hidden'}>${body}</div>`;
  }).join('');
  const darkMode = theme.modes.find((mode) => mode.label === '深色');
  const prompt = `使用${theme.title}${darkMode ? '的深色模式' : ''}`;
  return `<section class="kw-stack asset-workbench aw-detail aw-theme-page" data-aw-root aria-labelledby="showcase-title">
    <header class="aw-theme-head">
      <div class="aw-theme-head-row">
        <h2 class="aw-hero-title" id="showcase-title">${esc(theme.title)}</h2>
        <span class="aw-brand-pill">${esc(theme.modes.map((mode) => mode.label).join(' / '))}</span>
        <span class="aw-theme-count">${theme.tokens.length} 项 CSS 变量</span>
      </div>
      <div class="aw-theme-prompt"><span class="kw-muted">对 AI 说</span><button type="button" class="aw-prompt-chip" data-copy-prompt="${esc(prompt)}" title="点击复制">${esc(prompt)}</button></div>
    </header>
    ${typeRow}
    ${panels || '<p class="kw-muted">该主题暂无可解析的 CSS 变量。</p>'}
    <details class="aw-tech-details">
      <summary>技术信息（专业查看）</summary>
      <p class="kw-muted">直接解析自主题与令牌样式文件，共 ${theme.tokens.length} 项语义变量；平台声明变化后本页自动同步。</p>
      <div class="aw-table-wrap"><table class="kw-table"><thead><tr><th>变量</th><th>类型</th><th>浅色取值</th><th>深色取值</th></tr></thead><tbody>${techRows || '<tr><td colspan="4" class="kw-muted">未解析到令牌声明</td></tr>'}</tbody></table></div>
    </details>
  </section>`;
}

function renderContractDetail(contract: ContractProjection): string {
  const surface = contract.publicSurface.map((item) => `<li><code>${esc(item)}</code></li>`).join('');
  return `<section class="kw-stack asset-workbench" data-aw-root aria-labelledby="showcase-title">
    <div class="aw-head"><div><h2 class="kw-section-title" id="showcase-title">${esc(contract.id)}</h2>
    <p class="kw-muted">v${esc(contract.version)} · ${esc(contract.kind)} · 依赖 ${contract.dependencies} 项 · 直接投影自契约 manifest。</p></div></div>
    <h3 class="kw-section-title">公开契约面</h3><ul>${surface || '<li class="kw-muted">未声明</li>'}</ul>
  </section>`;
}

function renderPlannedCategory(title: string, hint: string): string {
  return `<section class="kw-stack asset-workbench" data-aw-root aria-labelledby="showcase-title">
    <div class="aw-head"><div><h2 class="kw-section-title" id="showcase-title">${esc(title)}</h2><p class="kw-muted">${esc(hint)}</p></div></div>
    ${emptyState('目录待建：平台标准已定义该层口径，暂未独立成资产目录；不编造内容。')}
  </section>`;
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
  return `<section class="kw-stack asset-workbench" data-aw-root aria-labelledby="showcase-title">
    <div class="aw-head">
      <div>
        <h2 class="kw-section-title" id="showcase-title">${esc(catalog.title)}</h2>
        <p class="kw-muted">${esc(catalog.description ?? '应用外壳声明投影与多端故事预览：导航栏选外壳与故事，顶部切端与主题，中间画布直接交互。')}</p>
      </div>
      <div class="aw-toolbar" role="group" aria-label="预览工具条">
        <div class="aw-group"><span class="aw-label">端</span><div class="aw-seg" data-aw-end-modes>${renderEndModeButtons(story, endMode)}</div></div>
        <div class="aw-group"><span class="aw-label">主题</span><div class="aw-seg" data-aw-themes>${renderThemeButtons(story, theme)}</div></div>
        <button type="button" class="kw-btn is-sm is-ghost" data-aw-refresh>刷新预览</button>
      </div>
    </div>
    ${shell ? renderShellDeclaration(shell) : ''}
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
  let body: string | undefined;
  if (params.slot) {
    const slot = projection.slots.find((item) => item.id === params.slot);
    body = slot ? renderSlotDetail(slot, ctx.projection) : renderPlannedCategory('槽位不存在', `没有找到槽位：${params.slot}`);
  } else if (params.component) {
    const component = projection.components.find((item) => item.id === params.component);
    body = component ? renderComponentDetail(component) : renderPlannedCategory('组件不存在', `没有找到组件：${params.component}`);
  } else if (params['theme-id']) {
    const theme = projection.themes.find((item) => item.id === params['theme-id']);
    body = theme ? renderThemeDetail(theme) : renderPlannedCategory('主题不存在', `没有找到主题：${params['theme-id']}`);
  } else if (params.contract) {
    const contract = projection.contracts.find((item) => item.id === params.contract);
    body = contract ? renderContractDetail(contract) : renderPlannedCategory('契约不存在', `没有找到契约：${params.contract}`);
  } else if (params.asset || params.story) {
    body = renderWorkbench(ctx, params);
  } else {
    body = renderSlotList(projection);
  }
  return { title: '资产中心', html: body };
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
