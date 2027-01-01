/**
 * 资产中心页面（route module）：`load` 选资产并算好标题，`view` 只按数据装配。
 *
 * 展示层只做两件事：选资产（这里）→ 由区块装配出来（showcase/react/blocks.ts）。
 * 每种资产展示哪几块、什么顺序，登记在 blocks.ts 的 ASSET_VIEWS；页面不按资产手写结构。
 */
import * as React from 'react';
import type { LearningJourney } from '../../model/learning-journey.ts';
import type { LiveModelOverview } from '../../model/live-model-overview.ts';
import type { ModelGraph } from '../../model/shared/index.ts';
import type { ModelRealizationEntry } from '../../public/contracts/model-system/src/index.ts';
import { renderRuntimeConfigView } from './models-view.ts';
import { renderLearningJourney } from './journey-view.ts';
import { LayoutsView } from './layouts-view.ts';
// 只按类型消费：台账模块会遍历注册表、装载页面，值引入会把 node:fs 拖进浏览器包。
import type { LayoutConsumerRow, LayoutConsumers } from '../../app/layout-consumers.ts';
import type { LayoutCarriage } from '../../app/layout-carriage.ts';
import type { PageLayoutId } from '../../public/contracts/page-layout/src/index.ts';
import { RButton, REmptyState, ReactInput, ReactTabs } from '../../app/renderers/react/ui.ts';
import type { ShowcaseCatalogView, ShowcaseEndView, ShowcaseAssetView } from '../../app/showcase/index.ts';
import type { AssetProjection } from '../../app/showcase/model/projection.ts';
import { findCategory, type CategoryDef } from '../../app/showcase/model/category-model.ts';
import { renderAssetView } from '../../app/showcase/react/blocks.ts';
import { renderCategoryPage } from '../../app/showcase/react/category-view.ts';
import { componentFacts, contractFacts, shellFacts, slotCardFacts, slotFacts, themeFacts } from '../../app/showcase/model/facts.ts';
import { renderOverview, renderSlotCoverageMatrix, type CatalogHref } from '../../app/showcase/react/overview.ts';
import { renderTemplateLibrary } from '../../app/showcase/react/library.ts';
import type { TemplateInstance } from '../../public/contracts/template-instance/src/index.ts';
import { phrase } from '../../app/showcase/model/glossary.ts';
import type { AssetPreviewEnd, AssetPreviewTheme } from '../../public/contracts/asset-preview/src/index.ts';
import { linksHref, previewHref, routeLinks, type RouteLinks } from '../../app/links.ts';
import type { AppContext, ModuleRoutePage, RouteViewState } from '../../app/types.ts';

const h = React.createElement;

type EndMode = 'all' | AssetPreviewEnd;

/** 页面种类：`load` 判定一次，`view` 与标题都按它分派，不在渲染里重新猜参数。 */
export type AssetPageKind =
  | 'empty'
  | 'slot'
  | 'component'
  | 'theme'
  | 'contract'
  | 'workbench'
  | 'category'
  | 'slot-catalog'
  | 'overview'
  | 'library'
  | 'journey'
  | 'models'
  | 'layout'
  | 'not-found';

export interface AssetsData {
  /** 标题在装载时一次算定：页签、文档标题与页面头共用同一份事实。 */
  title: string;
  kind: AssetPageKind;
  hint: string;
  params: Record<string, string>;
  projection: AssetProjection;
  showcase: readonly ShowcaseCatalogView[];
  /** 品类声明由服务端装载；没有命中时为 null。 */
  category: CategoryDef | null;
  /** 页面内链接出口（可序列化）：链接拼法只在 `links.ts` 一处，视图不拼 URL。 */
  links: RouteLinks;
  /** 模板实例在服务端 load 阶段按源适配器装载，视图只消费纯数据。 */
  templateInstances: readonly TemplateInstance[];
  templateErrors: readonly string[];
  journey: LearningJourney;
  liveModelOverview: LiveModelOverview;
  /** 模型工作台当前选中规范的 ContextSlice 简报 Markdown（服务端装载时按真实模型图预计算）。 */
  modelGraph?: ModelGraph;
  modelRealizations?: readonly ModelRealizationEntry[];
  /** 布局维度矩阵：装配处已算好并提供，视图只画。 */
  layoutCarriage?: LayoutCarriage;
  /** 布局的真实消费者：哪些页面的求值分区落在哪。只在看布局视图时现算。 */
  layoutConsumers?: LayoutConsumers;
}

/** 台账按分区归拢：纯数据变换，留在这里，不从读盘模块值引入。 */
function consumersByLayout(consumers: LayoutConsumers): Readonly<Record<string, readonly LayoutConsumerRow[]>> {
  const byLayout: Record<string, LayoutConsumerRow[]> = {};
  for (const row of consumers.rows) (byLayout[row.layoutId] ??= []).push(row);
  return byLayout;
}

interface Selection {
  catalog: ShowcaseCatalogView;
  view: ShowcaseAssetView;
  endMode: EndMode;
  theme: AssetPreviewTheme;
}

function resolveSelection(catalogs: readonly ShowcaseCatalogView[], params: Record<string, string>): Selection | null {
  const catalog = catalogs.find((item) => item.asset === params['asset'])
    ?? catalogs.find((item) => item.views.length > 0)
    ?? catalogs[0];
  if (!catalog) return null;
  const view = catalog.views.find((item) => item.id === params['view']) ?? catalog.views[0];
  if (!view) return null;
  const ends = view.ends;
  // 组件样例按桌面单端聚焦展示，避免与手机端并排后内容缩在左上角；多端外壳视图仍默认并排对比。
  const defaultEnd: EndMode = ends.length === 1
    ? ends[0]!.id
    : catalog.category === 'component'
      ? (ends.find((end) => end.id === 'desktop')?.id ?? ends[0]!.id)
      : 'all';
  let endMode: EndMode = defaultEnd;
  if (ends.length > 1 && params['ends'] && params['ends'] !== 'all' && ends.some((end) => end.id === params['ends'])) endMode = params['ends'] as AssetPreviewEnd;
  const theme = view.themes.includes(params['theme'] as AssetPreviewTheme) ? params['theme'] as AssetPreviewTheme : view.defaultTheme;
  return { catalog, view, endMode, theme };
}

function visibleEnds(view: ShowcaseAssetView, endMode: EndMode): readonly ShowcaseEndView[] {
  const ends = endMode === 'all' ? view.ends : view.ends.filter((end) => end.id === endMode);
  return ends.length > 0 ? ends : view.ends;
}

function renderFrame(catalog: ShowcaseCatalogView, view: ShowcaseAssetView, theme: AssetPreviewTheme, end: ShowcaseEndView): React.ReactElement {
  const src = view.previewUrls[theme][end.id] ?? view.previewUrl;
  return h('figure', { className: 'aw-frame', 'data-aw-frame': end.id },
    h('figcaption', { className: 'aw-frame-cap' }, h('strong', null, end.label), h('span', null, `${end.width}×${end.height}`)),
    h('div', { className: 'aw-viewport', 'data-aw-w': end.width, 'data-aw-h': end.height },
      h('iframe', { src, width: end.width, height: end.height, title: `${catalog.title} · ${view.title} · ${end.label}`, loading: 'eager' })));
}

function renderStage(catalog: ShowcaseCatalogView, view: ShowcaseAssetView, endMode: EndMode, theme: AssetPreviewTheme): React.ReactElement {
  if (!catalog.renderable) {
    return h('div', { className: 'aw-unavailable' }, catalog.diagnostic ?? '暂无预览渲染器');
  }
  const ends = visibleEnds(view, endMode);
  const frames = ends.map((end) => h(React.Fragment, { key: end.id }, renderFrame(catalog, view, theme, end)));
  const stack = endMode === 'all' && ends.length > 1 ? ' is-multi' : '';
  return h('div', { className: `aw-stage${stack}`, 'data-aw-stage': '' }, frames);
}

/** 页签选择只广播事件：导航与重渲染归应用入口，页面视图不持有第二份状态。 */
function requestTabsChange(key: string, value: string): void {
  if (typeof document === 'undefined') return;
  document.dispatchEvent(new CustomEvent('kw:tabs-change', { detail: { key, value } }));
}

function renderEndModeTabs(view: ShowcaseAssetView, endMode: EndMode): React.ReactElement {
  const items = view.ends.length > 1
    ? [{ id: 'all', label: '并排' }, ...view.ends.map((end) => ({ id: end.id, label: end.label }))]
    : view.ends.map((end) => ({ id: end.id, label: end.label }));
  return h(ReactTabs, {
    tabsKey: 'aw-end-mode', items, value: endMode, ariaLabel: '预览端', inline: true,
    onChange: (value: string): void => requestTabsChange('aw-end-mode', value),
  });
}

function renderThemeTabs(view: ShowcaseAssetView, theme: AssetPreviewTheme): React.ReactElement {
  return h(ReactTabs, {
    tabsKey: 'aw-theme',
    items: view.themes.map((item) => ({ id: item, label: item === 'light' ? '浅色' : '深色' })),
    value: theme,
    ariaLabel: '预览主题',
    inline: true,
    onChange: (value: string): void => requestTabsChange('aw-theme', value),
  });
}

function renderSlotCatalog(projection: AssetProjection, catalogHref: CatalogHref): React.ReactElement {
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
    }, renderAssetView(slotCardFacts(projection, slot, catalogHref), { variant: 'card' })));
    return h('section', { key: group, className: 'aw-block aw-block--group' },
      h('header', { className: 'aw-section-head' },
        h('h3', { className: 'kw-section-title' }, phrase('group', group)),
        h('span', { className: 'kw-muted' }, `${slots.length} 个`)),
      h('div', { className: 'aw-card-grid' }, cards));
  });
  return h('section', { className: 'kw-stack asset-workbench', 'data-aw-root': '', 'aria-labelledby': 'showcase-title' },
    h('div', { className: 'aw-head' }, h('div', null,
      h('h2', { className: 'kw-section-title', id: 'showcase-title' }, '槽位目录'),
      h('p', { className: 'kw-muted' }, '平台能承载哪些内容：', `${projection.slots.length} 个语义槽位，直接投影自 `, h('code', null, 'kaiwu.shell-slots/2'), ' 与各外壳 ', h('code', null, 'appearance/capabilities.json'), '。先在这里认识有哪些位置，再进外壳看它们各自摆在哪。'))),
    renderSlotCoverageMatrix(projection, catalogHref),
    h('div', { className: 'aw-ov-filterbar' },
      h(ReactInput, { type: 'search', label: '快速定位', placeholder: '筛选槽位名称、说明或标识…', autocomplete: 'off', 'data-aw-filter': '' }),
      h('span', { className: 'aw-ov-filter-state', 'data-aw-filter-state': '', 'aria-live': 'polite' }, '显示全部槽位')),
    sections);
}

function renderNotFound(title: string, hint: string): React.ReactElement {
  return h('section', { className: 'kw-stack asset-workbench', 'data-aw-root': '', 'aria-labelledby': 'showcase-title' },
    h('div', { className: 'aw-head' }, h('div', null,
      h('h2', { className: 'kw-section-title', id: 'showcase-title' }, title),
      h('p', { className: 'kw-muted' }, hint))),
    h(REmptyState, { message: '没有在现行声明里找到对应资产；这里不做推测性展示。' }));
}

function renderWorkbench(projection: AssetProjection, showcase: readonly ShowcaseCatalogView[], params: Record<string, string>): React.ReactElement {
  const selection = resolveSelection(showcase, params);
  const declaredShell = projection.shells.find((item) => item.id === (params['asset'] ?? ''));
  // 布局形态先要能看清自己：区域划分 + 16 个槽位落点都由声明投影而来，不依赖是否有预览视图。
  if (declaredShell && selection?.catalog.asset !== declaredShell.id) {
    return h('section', { className: 'kw-stack asset-workbench', 'data-aw-root': '', 'aria-labelledby': 'showcase-title' },
      h('div', { className: 'aw-head' }, h('div', null,
        h('h2', { className: 'kw-section-title', id: 'showcase-title' }, declaredShell.title),
        h('p', { className: 'kw-muted' }, declaredShell.description || '这套布局的区域划分与槽位落点，直接投影自它的声明。'))),
      renderAssetView(shellFacts(projection, declaredShell), { blocks: ['placements', 'table', 'provenance'], variant: 'shell-declaration' }),
      h('p', { className: 'kw-muted' }, '这套布局还没有登记预览视图（manifest.preview.views），这里只列声明。'));
  }
  if (!selection) {
    return h('section', { className: 'kw-stack asset-workbench', 'data-aw-root': '', 'aria-labelledby': 'showcase-title' },
      h('h2', { className: 'kw-section-title', id: 'showcase-title' }, '资产体验中心'),
      h(REmptyState, { message: '还没有资产提供预览视图（在资产 manifest.preview 声明 views/*.json）。' }));
  }
  const { catalog, view, endMode, theme } = selection;
  const storyConfigs: Record<string, unknown> = {};
  for (const item of showcase) {
    for (const s of item.views) {
      storyConfigs[`${item.asset}::${s.id}`] = {
        asset: item.asset, view: s.id, title: s.title, description: s.description ?? '',
        ends: s.ends, defaultEnd: s.defaultEnd, themes: s.themes, defaultTheme: s.defaultTheme, previewUrl: s.previewUrl, previewUrls: s.previewUrls,
      };
    }
  }
  const config = {
    default: { asset: catalog.asset, view: view.id, ends: endMode, theme },
    catalogs: Object.fromEntries(showcase.map((item) => [item.asset, { title: item.title, version: item.version, kind: item.kind, renderable: item.renderable, diagnostic: item.diagnostic ?? '' }])),
    views: storyConfigs,
  };
  const configJson = JSON.stringify(config).replace(/</g, '\\u003c');
  const shell = projection.shells.find((item) => item.id === catalog.asset);
  const declaration = shell ? renderAssetView(shellFacts(projection, shell), { blocks: ['placements', 'table', 'provenance'], variant: 'shell-declaration' }) : null;
  return h('section', { className: 'kw-stack asset-workbench', 'data-aw-root': '', 'aria-labelledby': 'showcase-title' },
    h('div', { className: 'aw-head' },
      h('div', null,
        h('h2', { className: 'kw-section-title', id: 'showcase-title' }, catalog.title),
        h('p', { className: 'kw-muted' }, catalog.description ?? '应用外壳声明投影与多端视图预览：导航栏选外壳与视图，顶部切端与主题，中间画布直接交互。')),
      h('div', { className: 'aw-toolbar', role: 'group', 'aria-label': '预览工具条' },
        h('div', { className: 'aw-group' }, h('span', { className: 'aw-label' }, '端'), h('div', { className: 'aw-switch', 'data-aw-end-modes': '' }, renderEndModeTabs(view, endMode))),
        h('div', { className: 'aw-group' }, h('span', { className: 'aw-label' }, '主题'), h('div', { className: 'aw-switch', 'data-aw-themes': '' }, renderThemeTabs(view, theme))),
        h(RButton, { size: 'sm', variant: 'text', 'data-aw-refresh': '' }, '刷新预览'),
        h(RButton, { size: 'sm', variant: 'text', 'data-aw-zoom': '', 'aria-pressed': 'false' }, '放大画布'))),
    declaration,
    h('div', { className: 'aw-main' },
      h('header', { className: 'aw-view-head' },
        h('div', null,
          h('h3', { className: 'aw-view-title', 'data-aw-view-title': '' }, view.title),
          h('p', { className: 'aw-view-desc', 'data-aw-view-desc': '' }, view.description ?? '')),
        h('span', { className: 'aw-meta', 'data-aw-view-meta': '' }, `${catalog.title} v${catalog.version} · `, h('code', null, view.id))),
      h('div', { 'data-aw-stage-wrap': '' }, renderStage(catalog, view, endMode, theme))),
    h('script', { type: 'application/json', id: 'aw-config', dangerouslySetInnerHTML: { __html: configJson } }));
}

/** 由参数判定页面种类与标题：`load` 与 `view` 共用同一判定，避免两处各猜一次。 */
function resolvePage(ctx: AppContext, params: Record<string, string>): { kind: AssetPageKind; title: string; hint: string; category: CategoryDef | null } {
  if (ctx.catalog.length === 0) return { kind: 'empty', title: '资产中心', hint: '', category: null };
  const projection = ctx.projection;
  if (params['slot']) {
    const slot = projection.slots.find((item) => item.id === params['slot']);
    return slot
      ? { kind: 'slot', title: `资产中心 · ${slot.label}`, hint: '', category: null }
      : { kind: 'not-found', title: '槽位不存在', hint: `没有找到槽位：${params['slot']}`, category: null };
  }
  if (params['component']) {
    const component = projection.components.find((item) => item.id === params['component']);
    return component
      ? { kind: 'component', title: `资产中心 · ${component.title}`, hint: '', category: null }
      : { kind: 'not-found', title: '组件不存在', hint: `没有找到组件：${params['component']}`, category: null };
  }
  if (params['theme-id']) {
    const theme = projection.themes.find((item) => item.id === params['theme-id']);
    return theme
      ? { kind: 'theme', title: `资产中心 · ${theme.title}`, hint: '', category: null }
      : { kind: 'not-found', title: '主题不存在', hint: `没有找到主题：${params['theme-id']}`, category: null };
  }
  if (params['contract']) {
    const contract = projection.contracts.find((item) => item.id === params['contract']);
    return contract
      ? { kind: 'contract', title: `资产中心 · ${contract.id}`, hint: '', category: null }
      : { kind: 'not-found', title: '契约不存在', hint: `没有找到契约：${params['contract']}`, category: null };
  }
  // 单资产详情才进旧工作台；具名视图（overview / library / layout 等）各走各的页面，未知视图仍兜到工作台。
  if (params['asset']) return { kind: 'workbench', title: '资产中心', hint: '', category: null };
  const namedView = params['view'] ?? '';
  if (namedView !== '' && !['overview', 'category', 'journey', 'models', 'layout', 'catalog', 'library', 'workbench'].includes(namedView)) {
    return { kind: 'workbench', title: '资产中心', hint: '', category: null };
  }
  if (params['view'] === 'category') {
    const categoryCatalog = ctx.categoryCatalog;
    const category = params['category'] ? findCategory(categoryCatalog, params['category']) : categoryCatalog.categories[0];
    return category
      ? { kind: 'category', title: `资产中心 · 品类 · ${category.title}`, hint: '', category }
      : { kind: 'not-found', title: '品类不存在', hint: `没有找到品类：${params['category'] ?? ''}`, category: null };
  }
  if (params['view'] === 'journey') return { kind: 'journey', title: '资产中心 · 开发主线', hint: '', category: null };
  if (params['view'] === 'models') return { kind: 'models', title: '资产中心 · 运行与配置', hint: '', category: null };
  if (params['view'] === 'layout') return { kind: 'layout', title: '资产中心 · 布局', hint: '', category: null };
  if (params['view'] === 'catalog') return { kind: 'slot-catalog', title: '资产中心 · 槽位目录', hint: '', category: null };
  if (params['view'] === 'library') return { kind: 'library', title: '资产中心 · 模板库', hint: '', category: null };
  return { kind: 'overview', title: '资产中心 · 资产总览', hint: '', category: null };
}

/**
 * 预览链接按应用形态解析：视图里的 URL 只是默认拼法，装载时统一过 `previewHref`，
 * 静态形态才能指到已导出的预览页而不是需要服务端的预览宿主路由。
 */
function withPreviewLinks(ctx: AppContext, showcase: readonly ShowcaseCatalogView[]): ShowcaseCatalogView[] {
  return showcase.map((catalog) => ({
    ...catalog,
    views: catalog.views.map((assetView) => {
      const previewUrls: Record<string, Partial<Record<string, string>>> = {};
      for (const [theme, byEnd] of Object.entries(assetView.previewUrls)) {
        const rewritten: Partial<Record<string, string>> = {};
        for (const [end, url] of Object.entries(byEnd ?? {})) {
          if (url === undefined) continue;
          rewritten[end] = previewHref(ctx, catalog.asset, assetView.id, { theme: theme as AssetPreviewTheme, end: end as AssetPreviewEnd });
        }
        previewUrls[theme] = rewritten;
      }
      return {
        ...assetView,
        previewUrl: previewHref(ctx, catalog.asset, assetView.id, { theme: assetView.defaultTheme, end: assetView.defaultEnd }),
        previewUrls: previewUrls as ShowcaseAssetView['previewUrls'],
      };
    }),
  }));
}

/**
 * 静态导出用的视图状态：可运行资产各一个 canonical 首屏（`asset`），外加每个视图一份（`asset`+`view`）。
 *
 * 状态参数必须与页面内链接产出的参数同一份（`linksHref` 按规范化查询串匹配），
 * 否则静态站点的链接只能回落到目录首页、点出来是另一张页面。主题与端由页面默认值决定，不进状态。
 */
function catalogStates(ctx: AppContext): readonly RouteViewState[] {
  const states: RouteViewState[] = [];
  for (const catalog of ctx.showcase) {
    if (!catalog.renderable || catalog.views.length === 0) continue;
    const id = (params: Record<string, string>): string => `asset-${params['asset']}-${params['view'] ?? 'overview'}`
      .toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    const canonical = { asset: catalog.asset };
    states.push({ id: `asset-${catalog.asset}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-'), params: canonical, title: catalog.title });
    for (const assetView of catalog.views) {
      const params = { asset: catalog.asset, view: assetView.id };
      states.push({ id: id(params), params, title: `${catalog.title} · ${assetView.title}` });
    }
  }
  return states;
}

export const assetsCatalog: ModuleRoutePage<AssetsData> = {
  title: '资产中心',
  states: catalogStates,
  titleOf(data: AssetsData): string {
    return data.title;
  },
  /** 组件详情是主从（样例 + 检查器）；模型工作台是双栏（左配置、右预览）。 */
  layoutOf(data: AssetsData): PageLayoutId | undefined {
    if (data.kind === 'component') return 'split-detail';
    if (data.kind === 'models') return 'two-column';
    return undefined;
  },
  /** 组件详情是这套分区唯一的真实样本：拿投影里第一个带活样例的组件去点它。 */
  layoutSamples(ctx: AppContext): readonly Readonly<Record<string, string>>[] {
    const probe = ctx.projection.components.find((component) => component.previews.length > 0) ?? ctx.projection.components[0];
    // 带参就是组件详情（主从），不带参是该路由的默认视图（仍是单栏）——同一条路由两套分区都要显形。
    return probe === undefined ? [{}] : [{ component: probe.id }, { view: 'models' }, {}];
  },
  insertionsOf(data: AssetsData) {
    if (data.kind === 'component') return [{ point: 'primary-content', kind: 'content' }, { point: 'contextual-detail', kind: 'detail' }] as const;
    if (data.kind === 'models') return [{ point: 'primary-content', kind: 'content' }, { point: 'secondary-content', kind: 'content' }] as const;
    return undefined;
  },
  insertionContent(data: AssetsData): Readonly<Record<string, unknown>> {
    // 每个插入点各自给内容，落在哪个区由所选分区声明决定：换分区时这份代码一个字不改。
    // 双栏的右栏就是同一份配置视图的预览半边：一份实现，两个落点。
    if (data.kind === 'models') {
      return { 'secondary-content': renderRuntimeConfigView(data.showcase, data.modelRealizations ?? [], data.params, 'preview') };
    }
    if (data.kind !== 'component') return {};
    const component = data.projection.components.find((item) => item.id === data.params['component']);
    if (component === undefined) return {};
    return {
      'contextual-detail': renderAssetView(componentFacts(component, (next) => linksHref(data.links, next)), {
        blocks: ['dependencies', 'table', 'provenance'],
        variant: 'component-inspector',
      }),
    };
  },
  async load(ctx: AppContext, params?: Readonly<Record<string, string>>): Promise<AssetsData> {
    const query: Record<string, string> = { ...(params ?? {}) };
    const page = resolvePage(ctx, query);
    // 真实消费者只在看布局视图时现算（能力由上下文提供）：其它视图多一毫秒都不多花。
    const layoutConsumers = page.kind === 'layout' ? await ctx.layoutConsumers?.() : undefined;
    return {
      title: page.title,
      kind: page.kind,
      hint: page.hint,
      params: query,
      projection: ctx.projection,
      showcase: withPreviewLinks(ctx, ctx.showcase),
      category: page.category,
      links: routeLinks(ctx, 'assets.catalog'),
      templateInstances: ctx.templateInstances,
      templateErrors: ctx.templateErrors,
      journey: ctx.learningJourney,
      liveModelOverview: ctx.liveModelOverview,
      ...(ctx.modelGraph ? { modelGraph: ctx.modelGraph } : {}),
      ...(ctx.modelRealizations ? { modelRealizations: ctx.modelRealizations } : {}),
      ...(ctx.layoutCarriage ? { layoutCarriage: ctx.layoutCarriage } : {}),
      ...(layoutConsumers === undefined ? {} : { layoutConsumers }),
    };
  },
  view(data: AssetsData): React.ReactNode {
    const { projection, params } = data;
    const catalogHref = (next: Readonly<Record<string, string>>): string => linksHref(data.links, next);
    switch (data.kind) {
      case 'empty':
        return h(REmptyState, { message: '没有读取到资产目录（platform/governance/standards/能力资产目录.json）。' });
      case 'slot': {
        const slot = projection.slots.find((item) => item.id === params['slot']);
        return slot ? renderAssetView(slotFacts(projection, slot, projection.brand), { variant: 'slot' }) : renderNotFound('槽位不存在', `没有找到槽位：${params['slot'] ?? ''}`);
      }
      case 'component': {
        const component = projection.components.find((item) => item.id === params['component']);
        return component
          ? renderAssetView(componentFacts(component, catalogHref), { blocks: ['identity', 'chips', 'preview', 'gaps'], variant: 'component' })
          : renderNotFound('组件不存在', `没有找到组件：${params['component'] ?? ''}`);
      }
      case 'theme': {
        const theme = projection.themes.find((item) => item.id === params['theme-id']);
        return theme ? renderAssetView(themeFacts(theme), { variant: 'theme' }) : renderNotFound('主题不存在', `没有找到主题：${params['theme-id'] ?? ''}`);
      }
      case 'contract': {
        const contract = projection.contracts.find((item) => item.id === params['contract']);
        return contract ? renderAssetView(contractFacts(contract), { variant: 'contract' }) : renderNotFound('契约不存在', `没有找到契约：${params['contract'] ?? ''}`);
      }
      case 'workbench': return renderWorkbench(projection, data.showcase, params);
      case 'category': return data.category === null
        ? renderNotFound('品类不存在', `没有找到品类：${params['category'] ?? ''}`)
        : renderCategoryPage(data.category, data.showcase, catalogHref);
      case 'slot-catalog': return renderSlotCatalog(projection, catalogHref);
      case 'journey': return renderLearningJourney(data.journey, catalogHref);
      case 'models': return renderRuntimeConfigView(data.showcase, data.modelRealizations ?? [], params, 'controls');
      case 'layout': return data.layoutCarriage
        ? h(LayoutsView, {
          shellIds: data.layoutCarriage.shellIds,
          rows: data.layoutCarriage.rows,
          ...(data.layoutConsumers === undefined
            ? {}
            : { consumers: consumersByLayout(data.layoutConsumers), failures: data.layoutConsumers.failures }),
        })
        : renderNotFound('布局矩阵不可用', '装配处没有提供布局矩阵。');
      case 'not-found': return renderNotFound(data.title, data.hint);
      case 'library': return renderTemplateLibrary(
        projection, data.showcase, data.templateInstances, data.templateErrors, catalogHref, params,
      );
      case 'overview':
      default: return renderOverview(projection, data.showcase, params, catalogHref, {
        instances: data.templateInstances, errors: data.templateErrors,
      });
    }
  },
};
