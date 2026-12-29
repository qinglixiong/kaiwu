/** Assets 模块（第三层）：平台声明投影资产中心（总览 → 主题 → 槽位 → 外壳 → 模板/区块口径 → 组件 → 契约）、多端预览与能力资产目录。
 *
 * 展示层只做两件事：选资产（这里）→ 由区块装配出来（showcase/blocks.ts）。
 * 每种资产展示哪几块、什么顺序，登记在 blocks.ts 的 ASSET_VIEWS；模块里不再按资产手写页面结构。
 */
import * as React from 'react';
import { RButton, REmptyState, ReactInput, ReactTabs, reactPage } from '../../app/react-ui.ts';
import type { ShowcaseCatalogView, ShowcaseEndView, ShowcaseStoryView } from '../../app/showcase/index.ts';
import type { AssetProjection } from '../../app/showcase/projection.ts';
import { renderAssetView } from '../../app/showcase/blocks.ts';
import { findCategory, loadCategoryCatalog, renderCategoryPage, categoryCatalogPath } from '../../app/showcase/category.ts';
import { componentFacts, contractFacts, shellFacts, slotCardFacts, slotFacts, themeFacts } from '../../app/showcase/facts.ts';
import { renderOverview, renderSlotCoverageMatrix } from '../../app/showcase/overview.ts';
import { phrase } from '../../app/showcase/glossary.ts';
import type { AssetPreviewEnd, AssetPreviewTheme } from '../../public/contracts/asset-preview/src/index.ts';
import type { NavigationNodeDef, NavigationSectionDef } from '../../public/contracts/navigation/src/index.ts';
import type { AppContext, KaiwuModule, ModulePageResult } from '../../app/types.ts';

type CategoryId = 'slot' | 'app-shell' | 'page-template' | 'block' | 'component' | 'theme' | 'contract' | 'category';

const WORKBENCH_CATEGORIES: readonly { id: CategoryId; title: string; hint: string }[] = [
  { id: 'theme', title: '主题', hint: '界面外观由哪些 CSS 变量组成：按变量类型直接可视化' },
  { id: 'slot', title: '槽位目录', hint: '平台提供哪些标准槽位、每个槽位是什么、放在哪' },
  { id: 'app-shell', title: '应用外壳', hint: '页面长什么样：外壳目录 → 区域与排列、绑定表、断点变化、导航承载能力' },
  { id: 'page-template', title: '页面模板', hint: '这类页面该有哪些区、哪些状态（按标准 §7.2 逐类建立）' },
  { id: 'block', title: '业务区块 / 模式', hint: '常见组合怎么拼（目录待建）' },
  { id: 'component', title: '基础组件', hint: '具体控件有哪些、状态矩阵、尺寸、令牌依赖' },
  { id: 'contract', title: '契约与绑定', hint: '这些东西怎么接线：公开契约与依赖声明' },
  { id: 'category', title: '品类', hint: '一类交互问题的标准解：共享契约 + 变体资产 + 样板间' },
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
  // 组件样例按桌面单端聚焦展示，避免与手机端并排后内容缩在左上角；多端外壳故事仍默认并排对比。
  const defaultEnd: EndMode = ends.length === 1
    ? ends[0]!.id
    : catalog.category === 'component'
      ? (ends.find((end) => end.id === 'desktop')?.id ?? ends[0]!.id)
      : 'all';
  let endMode: EndMode = defaultEnd;
  if (ends.length > 1 && params.ends && params.ends !== 'all' && ends.some((end) => end.id === params.ends)) endMode = params.ends as AssetPreviewEnd;
  const theme = story.themes.includes(params.theme as AssetPreviewTheme) ? params.theme as AssetPreviewTheme : story.defaultTheme;
  return { catalog, story, endMode, theme };
}

function visibleEnds(story: ShowcaseStoryView, endMode: EndMode): readonly ShowcaseEndView[] {
  const ends = endMode === 'all' ? story.ends : story.ends.filter((end) => end.id === endMode);
  return ends.length > 0 ? ends : story.ends;
}

const h = React.createElement;

function renderFrame(catalog: ShowcaseCatalogView, story: ShowcaseStoryView, theme: AssetPreviewTheme, end: ShowcaseEndView): React.ReactElement {
  const src = story.previewUrls[theme][end.id] ?? story.previewUrl;
  return h('figure', { className: 'aw-frame', 'data-aw-frame': end.id },
    h('figcaption', { className: 'aw-frame-cap' }, h('strong', null, end.label), h('span', null, `${end.width}×${end.height}`)),
    h('div', { className: 'aw-viewport', 'data-aw-w': end.width, 'data-aw-h': end.height },
      h('iframe', { src, width: end.width, height: end.height, title: `${catalog.title} · ${story.title} · ${end.label}`, loading: 'eager' })));
}

function renderStage(catalog: ShowcaseCatalogView, story: ShowcaseStoryView, endMode: EndMode, theme: AssetPreviewTheme): React.ReactElement {
  if (!catalog.renderable) {
    return h('div', { className: 'aw-unavailable' }, catalog.diagnostic ?? '暂无预览渲染器');
  }
  const ends = visibleEnds(story, endMode);
  const frames = ends.map((end) => h(React.Fragment, { key: end.id }, renderFrame(catalog, story, theme, end)));
  const stack = endMode === 'all' && ends.length > 1 ? ' is-multi' : '';
  return h('div', { className: `aw-stage${stack}`, 'data-aw-stage': '' }, frames);
}

function renderEndModeTabs(story: ShowcaseStoryView, endMode: EndMode): React.ReactElement {
  const items = story.ends.length > 1
    ? [{ id: 'all', label: '并排' }, ...story.ends.map((end) => ({ id: end.id, label: end.label }))]
    : story.ends.map((end) => ({ id: end.id, label: end.label }));
  return h(ReactTabs, { tabsKey: 'aw-end-mode', items, value: endMode, ariaLabel: '预览端', inline: true });
}

function renderThemeTabs(story: ShowcaseStoryView, theme: AssetPreviewTheme): React.ReactElement {
  return h(ReactTabs, {
    tabsKey: 'aw-theme',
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

/** 资产中心主导航子树：总览 → 主题 → 槽位 → 外壳 → 页面模板 → 业务区块 → 基础组件 → 契约与绑定。
 *  按「外观词汇 → 语义承载 → 组合单元 → 交互与接线」的依赖顺序组织；每层声明直接投影，未建目录的分类标待建。 */
export function assetNavigation(ctx: AppContext): readonly NavigationSectionDef[] {
  const projection = ctx.projection;
  const categoryCatalog = loadCategoryCatalog(categoryCatalogPath(ctx.resourcesRoot));
  const counts: Readonly<Record<CategoryId, number>> = {
    theme: projection.themes.length,
    slot: projection.slots.length,
    'app-shell': projection.shells.length,
    'page-template': projection.pageTemplates.length,
    block: 0,
    component: projection.components.length,
    contract: projection.contracts.length,
    category: categoryCatalog.categories.length,
  };
  const categories: NavigationNodeDef[] = WORKBENCH_CATEGORIES.map((category, index) => {
    const base = {
      id: `assets.cat.${category.id}`,
      kind: 'group' as const,
      labelKey: category.title,
      iconId: 'folder',
      order: (index + 2) * 10,
      badge: counts[category.id] > 0 ? String(counts[category.id]) : '待建',
    };
    let children: NavigationNodeDef[] = [];
    if (category.id === 'slot') {
      children = [
        { id: 'assets.slot.catalog', kind: 'page', labelKey: '槽位目录总览', iconId: 'layout-grid', order: 5,
          target: { routeId: 'assets.catalog', params: { view: 'catalog' } } },
        ...projection.slots.slice().sort((a, b) => a.id.localeCompare(b.id)).map((slot, slotIndex) => ({
          id: `assets.slot.${slugId(slot.id)}`, kind: 'page' as const, labelKey: slot.label, iconId: 'layout-grid', order: (slotIndex + 1) * 10,
          target: { routeId: 'assets.catalog', params: { slot: slot.id } },
        })),
      ];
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
    } else if (category.id === 'page-template') {
      // 页面模板一个模板一条主线：父节点是模板的多端活样例，子节点是它声明的故事。
      children = projection.pageTemplates.map((template, templateIndex) => ({
        id: `assets.template.${slugId(template.id)}`, kind: 'page' as const, labelKey: template.title, iconId: 'file-text', order: (templateIndex + 1) * 10,
        target: { routeId: 'assets.catalog', params: { asset: template.id } },
        children: template.previews.map((story, storyIndex) => ({
          id: `assets.template.${slugId(template.id)}.${slugId(story.id)}`, kind: 'page' as const, labelKey: story.title, iconId: 'file-text', order: (storyIndex + 1) * 10,
          subtitle: story.ends.map((end) => phrase('breakpoint', end)).join(' · '),
          target: { routeId: 'assets.catalog', params: { asset: template.id, story: story.id } },
        })),
      }));
    } else if (category.id === 'theme') {
      children = projection.themes.map((theme, themeIndex) => ({
        id: `assets.theme.${slugId(theme.id)}`, kind: 'page' as const, labelKey: theme.title, iconId: 'sun', order: (themeIndex + 1) * 10,
        target: { routeId: 'assets.catalog', params: { 'theme-id': theme.id } },
      }));
    } else if (category.id === 'category') {
      children = categoryCatalog.categories.map((item, categoryIndex) => ({
        id: `assets.category.${slugId(item.id)}`, kind: 'page' as const, labelKey: item.title, iconId: 'file-text', order: (categoryIndex + 1) * 10,
        target: { routeId: 'assets.catalog', params: { view: 'category', category: item.id } },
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
      target: { routeId: 'assets.catalog', params: { view: 'overview' } },
      children: [
        {
          id: 'assets.overview',
          kind: 'page',
          labelKey: '资产总览',
          iconId: 'layout-grid',
          order: 10,
          target: { routeId: 'assets.catalog', params: { view: 'overview' } },
        },
        ...categories,
      ],
    }],
  }];
}

/* ---------------- 页面：只负责取资产与套用登记视图 ---------------- */

function renderSlotCatalog(projection: AssetProjection): React.ReactElement {
  const groups = [...new Set([...projection.slots.map((slot) => slot.group)])];
  const ordered = ['global', 'navigation', 'content', ...groups].filter((group, index, list) => list.indexOf(group) === index);
  const sections = ordered.map((group) => {
    const slots = projection.slots.filter((slot) => slot.group === group).sort((a, b) => a.id.localeCompare(b.id));
    if (slots.length === 0) return null;
    const cards = slots.map((slot) => h('article', {
      key: slot.id,
      className: 'aw-card',
      'data-aw-filter-item': '',
      'data-search': `${slot.label} ${slot.id} ${slot.description} ${phrase('group', slot.group)}`,
    }, renderAssetView(slotCardFacts(projection, slot), { variant: 'card' })));
    return h('section', { key: group, className: 'aw-block aw-block--group' },
      h('header', { className: 'aw-section-head' },
        h('h3', { className: 'kw-section-title' }, phrase('group', group)),
        h('span', { className: 'kw-muted' }, `${slots.length} 个`)),
      h('div', { className: 'aw-card-grid' }, cards));
  });
  return h('section', { className: 'kw-stack asset-workbench', 'data-aw-root': '', 'aria-labelledby': 'showcase-title' },
    h('div', { className: 'aw-head' }, h('div', null,
      h('h2', { className: 'kw-section-title', id: 'showcase-title' }, '槽位目录'),
      h('p', { className: 'kw-muted' }, '平台能承载哪些内容：', `${projection.slots.length} 个语义槽位，直接投影自 `, h('code', null, 'kaiwu.shell-slots/1'), ' 与各外壳 ', h('code', null, 'appearance/capabilities.json'), '。先在这里认识有哪些位置，再进外壳看它们各自摆在哪。'))),
    renderSlotCoverageMatrix(projection),
    h('div', { className: 'aw-ov-filterbar' },
      h(ReactInput, { type: 'search', label: '快速定位', placeholder: '筛选槽位名称、说明或标识…', autocomplete: 'off', 'data-aw-filter': '' }),
      h('span', { className: 'aw-ov-filter-state', 'data-aw-filter-state': '', 'aria-live': 'polite' }, '显示全部槽位')),
    sections);
}

function renderSlotPage(projection: AssetProjection, slotId: string): ModulePageResult {
  const slot = projection.slots.find((item) => item.id === slotId);
  if (!slot) return renderNotFound('槽位不存在', `没有找到槽位：${slotId}`);
  return reactPage(`资产中心 · ${slot.label}`, renderAssetView(slotFacts(projection, slot, projection.brand), { variant: 'slot' }));
}

function renderNotFound(title: string, hint: string): ModulePageResult {
  return reactPage(title, h('section', { className: 'kw-stack asset-workbench', 'data-aw-root': '', 'aria-labelledby': 'showcase-title' },
    h('div', { className: 'aw-head' }, h('div', null,
      h('h2', { className: 'kw-section-title', id: 'showcase-title' }, title),
      h('p', { className: 'kw-muted' }, hint))),
    h(REmptyState, { message: '没有在现行声明里找到对应资产；这里不做推测性展示。' })));
}

function renderWorkbench(ctx: AppContext, params: Record<string, string>): React.ReactElement {
  const selection = resolveSelection(ctx, params);
  if (!selection) {
    return h('section', { className: 'kw-stack asset-workbench', 'data-aw-root': '', 'aria-labelledby': 'showcase-title' },
      h('h2', { className: 'kw-section-title', id: 'showcase-title' }, '资产体验中心'),
      h(REmptyState, { message: '还没有资产提供预览故事（在资产 manifest.preview 声明 stories/*.json）。' }));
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
  const declaration = shell ? renderAssetView(shellFacts(ctx.projection, shell), { blocks: ['placements', 'table', 'provenance'], variant: 'shell-declaration' }) : null;
  return h('section', { className: 'kw-stack asset-workbench', 'data-aw-root': '', 'aria-labelledby': 'showcase-title' },
    h('div', { className: 'aw-head' },
      h('div', null,
        h('h2', { className: 'kw-section-title', id: 'showcase-title' }, catalog.title),
        h('p', { className: 'kw-muted' }, catalog.description ?? '应用外壳声明投影与多端故事预览：导航栏选外壳与故事，顶部切端与主题，中间画布直接交互。')),
      h('div', { className: 'aw-toolbar', role: 'group', 'aria-label': '预览工具条' },
        h('div', { className: 'aw-group' }, h('span', { className: 'aw-label' }, '端'), h('div', { className: 'aw-switch', 'data-aw-end-modes': '' }, renderEndModeTabs(story, endMode))),
        h('div', { className: 'aw-group' }, h('span', { className: 'aw-label' }, '主题'), h('div', { className: 'aw-switch', 'data-aw-themes': '' }, renderThemeTabs(story, theme))),
        h(RButton, { size: 'sm', variant: 'text', 'data-aw-refresh': '' }, '刷新预览'),
        h(RButton, { size: 'sm', variant: 'text', 'data-aw-zoom': '', 'aria-pressed': 'false' }, '放大画布'))),
    declaration,
    h('div', { className: 'aw-main' },
      h('header', { className: 'aw-story-head' },
        h('div', null,
          h('h3', { className: 'aw-story-title', 'data-aw-story-title': '' }, story.title),
          h('p', { className: 'aw-story-desc', 'data-aw-story-desc': '' }, story.description ?? '')),
        h('span', { className: 'aw-meta', 'data-aw-story-meta': '' }, `${catalog.title} v${catalog.version} · `, h('code', null, story.id))),
      h('div', { 'data-aw-stage-wrap': '' }, renderStage(catalog, story, endMode, theme))),
    h('script', { type: 'application/json', id: 'aw-config', dangerouslySetInnerHTML: { __html: configJson } }));
}

function renderCatalog(ctx: AppContext, params: Record<string, string> = {}): ModulePageResult {
  if (ctx.catalog.length === 0) {
    return reactPage('资产中心', h(REmptyState, { message: '没有读取到资产目录（platform/governance/standards/能力资产目录.json）。' }));
  }
  const projection = ctx.projection;
  if (params.slot) return renderSlotPage(projection, params.slot);
  if (params.component) {
    const component = projection.components.find((item) => item.id === params.component);
    return component
      ? reactPage(`资产中心 · ${component.title}`, renderAssetView(componentFacts(component), { variant: 'component' }))
      : renderNotFound('组件不存在', `没有找到组件：${params.component}`);
  }
  if (params['theme-id']) {
    const theme = projection.themes.find((item) => item.id === params['theme-id']);
    return theme
      ? reactPage(`资产中心 · ${theme.title}`, renderAssetView(themeFacts(theme), { variant: 'theme' }))
      : renderNotFound('主题不存在', `没有找到主题：${params['theme-id']}`);
  }
  if (params.contract) {
    const contract = projection.contracts.find((item) => item.id === params.contract);
    return contract
      ? reactPage(`资产中心 · ${contract.id}`, renderAssetView(contractFacts(contract), { variant: 'contract' }))
      : renderNotFound('契约不存在', `没有找到契约：${params.contract}`);
  }
  if (params.asset || params.story) return reactPage('资产中心', renderWorkbench(ctx, params));
  if (params.view === 'category') {
    const categoryCatalog = loadCategoryCatalog(categoryCatalogPath(ctx.resourcesRoot));
    const category = params.category ? findCategory(categoryCatalog, params.category) : categoryCatalog.categories[0];
    if (!category) return renderNotFound('品类不存在', `没有找到品类：${params.category ?? ''}`);
    return reactPage(`资产中心 · 品类 · ${category.title}`, renderCategoryPage(category, ctx.showcase));
  }
  if (params.view === 'catalog') return reactPage('资产中心 · 槽位目录', renderSlotCatalog(projection));
  return reactPage('资产中心 · 资产总览', renderOverview(projection, ctx.showcase, params));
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
