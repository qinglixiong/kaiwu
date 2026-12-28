/** 五区 Console Shell 的标准 HTML 装配器（纯字符串，不读写 DOM、不依赖框架）。
 *  结构与驾驶舱 LayoutConsole/ShellTopBar/ShellTabs/ShellRail/ShellDrawer/ShellRight 对齐；
 *  图标由调用方注入（通常来自 svg-icons 资产），壳样式、几何与状态机仍是本资产唯一事实源。
 *  宿主/应用只需提供 Shell 模型即可得到标准壳文档，不再手拼顶栏、侧栏、标签、底栏和右侧浮层结构。 */

import { consoleShellRuntimeScript } from './runtime.ts';

export type ConsoleIconSize = 'xs' | 'sm' | 'md' | 'lg';
export type ConsoleIconRenderer = (iconId: string, options?: { size?: ConsoleIconSize; className?: string }) => string;

export type ConsoleNavState = 'default' | 'planned' | 'disabled';

export interface ConsoleNavButton {
  id: string;
  routeId: string;
  /** 显式跳转地址（局部导航下可带稳定参数）；省略时按 #/routeId 生成。 */
  href?: string;
  label: string;
  iconId: string;
  active?: boolean;
  subtitle?: string;
  badge?: string;
  state?: ConsoleNavState;
  /** 提供子节点时渲染为可展开分组（点击标题切换展开/收起）。 */
  children?: readonly ConsoleNavButton[];
  /** 分组默认是否展开；省略时默认展开。 */
  expanded?: boolean;
  /** 缩进层级；默认 0，子节点由装配器自动 +1。 */
  depth?: number;
}

export interface ConsoleNavSection {
  id?: string;
  label?: string;
  system?: boolean;
  items: readonly ConsoleNavButton[];
}

export interface ConsoleTabView {
  id: string;
  viewId: string;
  title: string;
  iconId?: string;
  active: boolean;
  pinned?: boolean;
}

export interface ConsoleStatusView {
  level: 'normal' | 'attention' | 'warning' | 'critical';
  stale?: boolean;
  iconId: string;
  label: string;
  detail: string;
}

/** 顶栏中段动作（放不下自动收进「更多」，参照 ShellTopActions）。 */
export interface ConsoleTopAction {
  id: string;
  label: string;
  iconId?: string;
  /** 常驻项：永不收进更多。 */
  keep?: boolean;
  /** 有值时作为链接动作。 */
  href?: string;
  /** 可切换动作（如主题开关）的按下态。 */
  pressed?: boolean;
  /** 按钮生效状态（等宽切换等）。 */
  active?: boolean;
}

/** 左栏头部项目切换器（参照 ShellRail 的 switcher / rail.brand.name 两个分支）。 */
export interface ConsoleRailSwitcher {
  label: string;
  iconId?: string;
  /** 有 href 时渲染为链接，否则是按钮（可配合客户端菜单）。 */
  href?: string;
  items?: readonly { id: string; label: string; checked?: boolean; href?: string }[];
}

/** 内容区悬浮工具条动作（参照 ShellToolbar）。 */
export interface ConsoleToolbarItem {
  id?: string;
  label: string;
  iconId?: string;
  href?: string;
  pressed?: boolean;
}

/** 内容区右上视图切换（参照 ShellViewToggle）。 */
export interface ConsoleViewToggleItem {
  id: string;
  label: string;
  active?: boolean;
}

export interface ConsoleAccountMenuItem {
  id: string;
  label: string;
  href?: string;
  danger?: boolean;
}

/** 局部导航上下文：返回入口、当前导航根标题与由平台解析的面包屑。 */
export interface ConsoleNavContext {
  title: string;
  iconId?: string;
  backHref?: string;
  backLabel?: string;
  breadcrumb: readonly { label: string; href?: string; current?: boolean }[];
}

export interface ConsoleShellModel {
  appTitle: string;
  /** 浏览器文档标题前缀；缺省与 appTitle 相同。 */
  documentTitle?: string;
  workspaceName: string;
  projectCount: number;
  railTitle: string;
  railSwitcher?: ConsoleRailSwitcher;
  accountName: string;
  accountSubtitle: string;
  accountInitial: string;
  /** 账号菜单项；省略时触发器为静态按钮（不弹菜单）。 */
  accountMenuItems?: readonly ConsoleAccountMenuItem[];
  /** 单分区导航（兼容旧调用）；与 navSections 二选一，navSections 优先。 */
  navItems?: readonly ConsoleNavButton[];
  /** 分区导航（推荐）：支持分区标题、系统区沉底、分组与子菜单。 */
  navSections?: readonly ConsoleNavSection[];
  /** 存在时为局部导航：侧栏以该上下文为根，并在内容区顶部展示面包屑。 */
  navContext?: ConsoleNavContext;
  footerNavItems?: readonly ConsoleNavButton[];
  /** 顶栏中段动作带；放不下时收进「更多」。 */
  topActions?: readonly ConsoleTopAction[];
  /** 顶栏右侧保存态提示（参照 ShellTopBar 的 saveLabel）。 */
  saveLabel?: string;
  /** 内容区悬浮工具条动作；省略时不渲染。 */
  toolbar?: readonly ConsoleToolbarItem[];
  /** 内容区右上视图切换；省略时不渲染。 */
  viewToggle?: readonly ConsoleViewToggleItem[];
  pageTitle: string;
  pageHtml: string;
  tabs: readonly ConsoleTabView[];
  statuses: readonly ConsoleStatusView[];
  /** 按顺序加载的壳与基础资产样式 URL。 */
  stylesheets: readonly string[];
  /** 调用方按需内联的图标 sprite HTML。 */
  spriteHtml: string;
  /** 仅页面内容区需要的附加排版样式；壳样式不得写在这里。 */
  appCss?: string;
  theme?: 'cockpit' | 'cockpit-dark';
  /** 启动配置对象；由装配器序列化并转义，避免脚本注入。 */
  boot: unknown;
  clientScript: string;
  overlayTitle?: string;
  overlayHtml?: string;
  labels?: Partial<ConsoleShellLabels>;
}

export interface ConsoleShellLabels {
  workspace: string;
  project: string;
  account: string;
  skipToContent: string;
  primaryNav: string;
  tabs: string;
  globalStatus: string;
  close: string;
  closeAllTabs: string;
  hideRail: string;
  toggleRail: string;
  overlay: string;
  moreActions: string;
  resizePanel: string;
}

const DEFAULT_LABELS: ConsoleShellLabels = {
  workspace: '工作区',
  project: '项目',
  account: '本地用户',
  skipToContent: '跳到主内容',
  primaryNav: '主导航',
  tabs: '已打开的页面',
  globalStatus: '全局状态',
  close: '关闭',
  closeAllTabs: '关闭全部标签',
  hideRail: '隐藏侧栏',
  toggleRail: '收起侧栏',
  overlay: '详情',
  moreActions: '更多页面动作',
  resizePanel: '调整面板宽度',
};

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function serializeBoot(boot: unknown): string {
  return JSON.stringify(boot)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function renderConsoleNavLabel(item: ConsoleNavButton, icon: ConsoleIconRenderer): string {
  const badge = item.badge
    ? `<span class="kw-nav-badge${item.badge === '·' ? ' is-dot' : ''}" aria-label="${item.badge === '·' ? '有新内容' : esc(item.badge)}">${item.badge === '·' ? '' : esc(item.badge)}</span>`
    : '';
  if (item.subtitle) {
    return `<span class="label">${icon(item.iconId, { size: 'sm' })}<span class="kw-nav-copy"><span class="kw-nav-title-line"><span class="kw-nav-label">${esc(item.label)}</span>${badge}</span><span class="kw-nav-subtitle">${esc(item.subtitle)}</span></span></span>`;
  }
  return `<span class="label">${icon(item.iconId, { size: 'sm' })}<span class="kw-nav-label">${esc(item.label)}</span>${badge}</span>`;
}

function navStateClass(item: ConsoleNavButton, active: boolean): string {
  const state = item.state ?? 'default';
  return `kw-btn is-ghost is-md kw-nav-row${active ? ' is-active' : ''}${state === 'planned' ? ' is-planned' : ''}${state === 'disabled' ? ' is-disabled' : ''}${item.subtitle ? ' has-subtitle' : ''}`;
}

export function renderConsoleNavButton(item: ConsoleNavButton, icon: ConsoleIconRenderer, depth = item.depth ?? 0): string {
  const children = item.children ?? [];
  if (children.length > 0) {
    const active = item.active === true;
    const expanded = item.expanded !== false;
    const renderedChildren = children.map((child) => renderConsoleNavButton(child, icon, depth + 1)).join('');
    const groupBase: ConsoleNavButton = {
      id: item.id,
      routeId: item.routeId,
      label: item.label,
      iconId: item.iconId,
      ...(item.href === undefined ? {} : { href: item.href }),
      ...(item.state === undefined ? {} : { state: item.state }),
    };
    return `<div class="kw-nav-group"><button type="button" class="${navStateClass(groupBase, active)} is-group" data-group="${esc(item.id)}" data-depth="${depth}" aria-expanded="${expanded}" title="${esc(item.label)}">${renderConsoleNavLabel(groupBase, icon)}${icon('chevron-down', { size: 'xs', className: `kw-nav-chevron${expanded ? '' : ' is-closed'}` })}</button><div class="kw-nav-children${expanded ? ' is-open' : ''}"><div class="kw-nav-children-inner">${renderedChildren}</div></div></div>`;
  }
  const active = item.active === true;
  const state = item.state ?? 'default';
  const attrs = `data-nav="${esc(item.id)}" data-route="${esc(item.routeId)}" data-depth="${depth}"${active ? ' aria-current="page"' : ''}`;
  const title = `title="${esc(item.subtitle ? `${item.label} — ${item.subtitle}` : item.label)}"`;
  if (state !== 'default') {
    return `<span class="${navStateClass(item, active)}" ${attrs}${state === 'planned' ? ' aria-disabled="true"' : ''} ${title}>${renderConsoleNavLabel(item, icon)}</span>`;
  }
  const href = item.href ?? `#/${item.routeId}`;
  return `<a class="${navStateClass(item, active)}" href="${esc(href)}" ${attrs} ${title}>${renderConsoleNavLabel(item, icon)}</a>`;
}

export function renderConsoleNavContext(context: ConsoleNavContext, icon: ConsoleIconRenderer): string {
  const back = context.backHref
    ? `<a class="kw-btn is-ghost is-sm kw-nav-back" href="${esc(context.backHref)}">${icon('arrow-left', { size: 'xs' })}<span>${esc(context.backLabel ?? '返回')}</span></a>`
    : '';
  const crumbs = context.breadcrumb.map((crumb, index) => {
    const sep = index > 0 ? '<span class="kw-crumb-sep" aria-hidden="true">/</span>' : '';
    if (crumb.current) return `${sep}<span class="kw-crumb is-current" aria-current="page">${esc(crumb.label)}</span>`;
    return crumb.href
      ? `${sep}<a class="kw-crumb" href="${esc(crumb.href)}">${esc(crumb.label)}</a>`
      : `${sep}<span class="kw-crumb">${esc(crumb.label)}</span>`;
  }).join('');
  return `<div class="kw-nav-context" data-nav-context>${back}<div class="kw-nav-context-title">${icon(context.iconId ?? 'folder', { size: 'sm' })}<span>${esc(context.title)}</span></div><nav class="kw-nav-crumbs" aria-label="面包屑">${crumbs}</nav></div>`;
}

export function renderConsoleContentBreadcrumb(context: ConsoleNavContext | undefined, icon: ConsoleIconRenderer): string {
  if (!context) return '';
  const crumbs = context.breadcrumb.map((crumb, index) => {
    const sep = index > 0 ? '<span class="kw-crumb-sep" aria-hidden="true">/</span>' : '';
    if (crumb.current) return `${sep}<span class="kw-crumb is-current" aria-current="page">${esc(crumb.label)}</span>`;
    return crumb.href
      ? `${sep}<a class="kw-crumb" href="${esc(crumb.href)}">${esc(crumb.label)}</a>`
      : `${sep}<span class="kw-crumb">${esc(crumb.label)}</span>`;
  }).join('');
  const back = context.backHref
    ? `<a class="kw-btn is-ghost is-sm kw-crumb-back" href="${esc(context.backHref)}">${icon('arrow-left', { size: 'xs' })}<span>${esc(context.backLabel ?? '返回')}</span></a>`
    : '';
  return `<nav class="kw-content-breadcrumb" data-nav-breadcrumb aria-label="面包屑">${back}${crumbs}</nav>`;
}

export function renderConsoleNav(items: readonly ConsoleNavButton[], icon: ConsoleIconRenderer): string {
  return items.map((item) => renderConsoleNavButton(item, icon)).join('');
}

export function renderConsoleNavSection(section: ConsoleNavSection, icon: ConsoleIconRenderer): string {
  const label = section.label ? `<div class="kw-nav-section-label">${esc(section.label)}</div>` : '';
  return `<div class="kw-nav-section${section.system ? ' is-system' : ''}"${section.id ? ` data-section="${esc(section.id)}"` : ''}>${label}${section.items.map((item) => renderConsoleNavButton(item, icon)).join('')}</div>`;
}

export function renderConsoleNavSections(sections: readonly ConsoleNavSection[], icon: ConsoleIconRenderer): string {
  return sections.map((section) => renderConsoleNavSection(section, icon)).join('');
}

/** 顶栏中段动作带（参照 ShellTopActions）：全部动作先内联渲染，由客户端按可用宽度收进「更多」。 */
export function renderConsoleTopActions(items: readonly ConsoleTopAction[], icon: ConsoleIconRenderer, labels: ConsoleShellLabels = DEFAULT_LABELS): string {
  if (items.length === 0) return '';
  const rendered = items.map((item) => {
    const inner = `${item.iconId ? icon(item.iconId, { size: 'sm' }) : ''}<span class="label kw-toolbar-label">${esc(item.label)}</span>`;
    const cls = `kw-btn is-ghost is-sm${item.active ? ' is-active' : ''}`;
    const attrs = `data-top-action="${esc(item.id)}" data-action-id="${esc(item.id)}"${item.keep ? ' data-keep="true"' : ''} title="${esc(item.label)}" aria-label="${esc(item.label)}"${item.pressed === undefined ? '' : ` aria-pressed="${item.pressed}"`}`;
    const node = item.href
      ? `<a class="${cls}" href="${esc(item.href)}" ${attrs}>${inner}</a>`
      : `<button type="button" class="${cls}" ${attrs}>${inner}</button>`;
    return `<span class="kw-top-action-slot"${item.keep ? ' data-keep="true"' : ''}>${node}</span>`;
  }).join('');
  return `${rendered}<span class="kw-top-more" id="top-more" hidden><button type="button" class="kw-btn is-ghost is-sm is-icon-only" id="top-more-btn" title="${esc(labels.moreActions)}" aria-label="${esc(labels.moreActions)}" aria-haspopup="menu" aria-expanded="false">${icon('ellipsis', { size: 'sm' })}</button><div class="kw-top-more-menu kw-panel" id="top-more-menu" role="menu" hidden></div></span>`;
}

export function renderConsoleToolbar(items: readonly ConsoleToolbarItem[], icon: ConsoleIconRenderer): string {
  if (items.length === 0) return '';
  const inner = items.map((item) => {
    const body = `${item.iconId ? icon(item.iconId, { size: 'sm' }) : ''}<span class="label kw-toolbar-label">${esc(item.label)}</span>`;
    const cls = `kw-btn is-ghost is-sm${item.pressed ? ' is-active' : ''}`;
    const attrs = `${item.id ? ` data-toolbar-action="${esc(item.id)}"` : ''}${item.pressed === undefined ? '' : ` aria-pressed="${item.pressed}"`} title="${esc(item.label)}" aria-label="${esc(item.label)}"`;
    return item.href
      ? `<a class="${cls}" href="${esc(item.href)}" ${attrs}>${body}</a>`
      : `<button type="button" class="${cls}" ${attrs}>${body}</button>`;
  }).join('');
  return `<div class="kw-toolbar-float" data-shell-insert="canvas-toolbar" role="toolbar" aria-label="页面工具">${inner}</div>`;
}

export function renderConsoleViewToggle(items: readonly ConsoleViewToggleItem[]): string {
  if (items.length === 0) return '';
  return `<div class="kw-view-toggle" role="group" aria-label="视图切换">${items.map((item) => `<button type="button" class="kw-view-toggle-item${item.active ? ' is-active' : ''}" aria-pressed="${item.active === true}" data-view-toggle="${esc(item.id)}">${esc(item.label)}</button>`).join('')}</div>`;
}

export function renderConsoleTabs(tabs: readonly ConsoleTabView[], icon: ConsoleIconRenderer): string {
  return tabs.map((tab) => `<div class="kw-tab${tab.active ? ' is-active' : ''}" data-tab="${esc(tab.id)}" title="${esc(tab.pinned ? `${tab.title}（固定，不可关闭）` : tab.title)}"><a class="kw-tab-main" href="#/${esc(tab.viewId)}"${tab.active ? ' aria-current="page"' : ''}>${icon(tab.iconId ?? 'house', { size: 'sm' })}<span class="kw-tab-name">${esc(tab.title)}</span></a>${tab.pinned ? '' : `<button type="button" class="kw-btn is-sm is-ghost is-icon-only kw-tab-close" aria-label="${esc('关闭 ' + tab.title)}" title="${esc('关闭 ' + tab.title)}">${icon('x', { size: 'xs' })}</button>`}</div>`).join('');
}

export function renderConsoleStatuses(statuses: readonly ConsoleStatusView[], icon: ConsoleIconRenderer): string {
  return statuses.map((item) => `<span class="kw-status-item" data-level="${esc(item.level)}" data-stale="${item.stale === true}" title="${esc(item.detail)}" aria-label="${esc(`${item.label}：${item.detail}`)}">${icon(item.iconId, { size: 'sm' })}<span class="kw-status-label">${esc(item.label)}</span></span>`).join('<span class="kw-status-sep" aria-hidden="true">·</span>');
}

function renderRailHead(model: ConsoleShellModel, icon: ConsoleIconRenderer, labels: ConsoleShellLabels): string {
  const switcher = model.railSwitcher;
  let brand: string;
  if (switcher) {
    const iconName = switcher.iconId ?? 'layout-grid';
    const inner = `<span class="kw-project-mark" aria-hidden="true">${icon(iconName, { size: 'sm' })}</span><span class="kw-nav-label">${esc(switcher.label)}</span>${icon('chevron-down', { size: 'xs', className: 'kw-project-chevron' })}`;
    brand = switcher.href
      ? `<a class="kw-btn is-ghost is-md kw-project-switch" href="${esc(switcher.href)}" aria-label="${esc(switcher.label)}">${inner}</a>`
      : `<button type="button" class="kw-btn is-ghost is-md kw-project-switch" aria-label="${esc(switcher.label)}"${switcher.items && switcher.items.length > 0 ? ' aria-haspopup="menu" aria-expanded="false" id="rail-switcher-btn"' : ''}>${inner}</button>`;
  } else {
    brand = `<span class="kw-rail-title">${esc(model.railTitle)}</span>`;
  }
  const switcherMenu = switcher?.items && switcher.items.length > 0
    ? `<div class="kw-top-more-menu kw-panel kw-rail-switcher-menu" id="rail-switcher-menu" role="menu" hidden>${switcher.items.map((item) => item.href
      ? `<a class="kw-menu-item${item.checked ? ' is-active' : ''}" role="menuitemradio" aria-checked="${item.checked === true}" href="${esc(item.href)}">${esc(item.label)}</a>`
      : `<button type="button" class="kw-menu-item${item.checked ? ' is-active' : ''}" role="menuitemradio" aria-checked="${item.checked === true}" data-switcher-id="${esc(item.id)}">${esc(item.label)}</button>`).join('')}</div>`
    : '';
  return `<div class="kw-rail-head kw-row">${brand}${switcherMenu}<button type="button" class="kw-btn is-sm is-ghost is-icon-only kw-rail-close" id="rail-close" aria-label="${esc(labels.hideRail)}" title="${esc(labels.hideRail)}">${icon('x', { size: 'sm' })}</button></div>`;
}

function renderAccountBar(model: ConsoleShellModel, footerNav: string, icon: ConsoleIconRenderer, labels: ConsoleShellLabels): string {
  const items = model.accountMenuItems ?? [];
  const trigger = `<button type="button" class="kw-btn is-ghost is-md kw-account-trigger" id="account-trigger" aria-label="${esc(`${labels.account}：${model.accountName}`)}" title="${esc(model.accountSubtitle)}"${items.length > 0 ? ' aria-haspopup="menu" aria-expanded="false"' : ''}><span class="kw-account-avatar is-initial" aria-hidden="true">${esc(model.accountInitial)}</span><span class="kw-nav-label">${esc(model.accountName)}</span>${icon('chevron-down', { size: 'xs', className: 'kw-account-chevron' })}</button>`;
  const menu = items.length > 0
    ? `<div class="kw-top-more-menu kw-panel kw-account-menu" id="account-menu" role="menu" hidden>${items.map((item) => item.href
      ? `<a class="kw-menu-item${item.danger ? ' is-danger' : ''}" role="menuitem" href="${esc(item.href)}">${esc(item.label)}</a>`
      : `<button type="button" class="kw-menu-item${item.danger ? ' is-danger' : ''}" role="menuitem" data-account-action="${esc(item.id)}">${esc(item.label)}</button>`).join('')}</div>`
    : '';
  return `<div class="kw-rail-foot kw-account-bar" id="nav-footer">${footerNav}${trigger}${menu}</div>`;
}

/** 标准五区 Shell 文档：左栏通高（rail-space + rail）+ 内容列（topbar-band + tabs + center + bottom-wrap）+ 右浮层 + 手机抽屉。 */
export function renderConsoleShell(model: ConsoleShellModel, icon: ConsoleIconRenderer): string {
  const labels = { ...DEFAULT_LABELS, ...(model.labels ?? {}) };
  const theme = model.theme ?? 'cockpit';
  const navSections = model.navSections ?? [{ items: model.navItems ?? [] }];
  const navContext = model.navContext ? renderConsoleNavContext(model.navContext, icon) : '';
  const contentBreadcrumb = renderConsoleContentBreadcrumb(model.navContext, icon);
  const nav = renderConsoleNavSections(navSections, icon);
  const footerNav = renderConsoleNav(model.footerNavItems ?? [], icon);
  const tabs = renderConsoleTabs(model.tabs, icon);
  const statuses = renderConsoleStatuses(model.statuses, icon);
  const topActions = renderConsoleTopActions(model.topActions ?? [], icon, labels);
  const toolbar = renderConsoleToolbar(model.toolbar ?? [], icon);
  const viewToggle = renderConsoleViewToggle(model.viewToggle ?? []);
  const stylesheets = model.stylesheets.map((href) => `<link rel="stylesheet" href="${esc(href)}">`).join('\n');
  const appCss = model.appCss ? `<style>${model.appCss}</style>` : '';
  const saveChip = model.saveLabel ? `<span class="kw-save-chip">${esc(model.saveLabel)}</span>` : '';
  return `<!doctype html>
<html lang="zh-CN" data-theme="${esc(theme)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="application-name" content="${esc(model.appTitle)}">
<title>${esc(model.documentTitle ?? model.appTitle)} · ${esc(model.pageTitle)}</title>
${stylesheets}
${appCss}
</head>
<body>
${model.spriteHtml}
<a class="kw-sr-only" href="#main-content">${esc(labels.skipToContent)}</a>
<div class="kw-shell" id="shell">
  <div class="kw-body">
    <div class="kw-rail-space" id="rail-space" aria-hidden="true" style="width:var(--kw-c-rail-width)"></div>
    <aside class="kw-rail kw-panel" id="rail" data-region="side" data-collapsed="false" data-workspace="${esc(model.workspaceName)}" data-projects="${esc(model.projectCount)}" aria-label="${esc(labels.primaryNav)}">
      ${renderRailHead(model, icon, labels)}
      <div class="kw-rail-scroll">
        <nav class="kw-nav" id="nav-main" aria-label="${esc(labels.primaryNav)}">
          ${navContext}${nav}
        </nav>
      </div>
      ${renderAccountBar(model, footerNav, icon, labels)}
    </aside>
    <div class="kw-drawer" id="nav-drawer" data-region="drawer" data-open="false" aria-hidden="true">
      <div class="kw-drawer-backdrop" role="presentation" id="nav-drawer-backdrop"></div>
      <div class="kw-drawer-panel kw-panel" id="nav-drawer-panel"></div>
    </div>

    <div class="kw-main-col">
      <div class="kw-topbar-band kw-panel" data-region="header">
        <div class="kw-row kw-topbar" role="banner">
          <div class="kw-topbar-lead" id="topbar-lead">
            <div class="kw-topbar-window-controls" aria-hidden="true"></div>
            <button type="button" class="kw-btn is-md is-ghost is-icon-only kw-topbar-toggle" id="rail-toggle" aria-label="${esc(labels.toggleRail)}" title="${esc(labels.toggleRail)}" aria-expanded="true" aria-controls="rail">${icon('panel-left')}</button>
          </div>
          <div class="kw-top-center" id="top-actions">${topActions}</div>
          <div class="kw-topbar-actions">${saveChip}</div>
        </div>
      </div>
      <div class="kw-tabs kw-panel" data-region="tabstrip">
        <div class="kw-tabbar kw-row">
          <nav class="kw-tabstrip" id="tabs" aria-label="${esc(labels.tabs)}">${tabs}</nav>
          <button type="button" class="kw-btn is-sm is-ghost is-icon-only kw-tab-close-all" id="tab-close-all" title="${esc(labels.closeAllTabs)}" aria-label="${esc(labels.closeAllTabs)}"${model.tabs.length > 1 ? '' : ' hidden'}>${icon('trash-2', { size: 'sm' })}</button>
        </div>
      </div>
      <main class="kw-center kw-panel" id="main-content" data-region="content" tabindex="-1" role="main">
        ${contentBreadcrumb}
        ${toolbar}
        ${viewToggle}
        <div id="page">${model.pageHtml}</div>
      </main>
      <div class="kw-bottom-wrap kw-panel" id="bottom-wrap" data-region="bottom">
        <div class="kw-row">
          <span class="kw-status" id="bottom" role="contentinfo" aria-label="${esc(labels.globalStatus)}">${statuses}</span>
        </div>
      </div>
    </div>

    <div class="kw-right" id="overlay" data-region="overlay" hidden>
      <aside class="kw-right-panel" id="overlay-panel" role="dialog" aria-modal="false" aria-labelledby="overlay-title">
        <div class="kw-right-handle" id="overlay-handle" role="separator" aria-orientation="vertical" aria-label="${esc(labels.resizePanel)}"></div>
        <div class="kw-right-head">
          <h2 class="kw-right-title" id="overlay-title">${esc(model.overlayTitle ?? labels.overlay)}</h2>
          <button class="kw-btn is-sm is-ghost is-icon-only" type="button" id="overlay-close" aria-label="${esc(labels.close)}" title="${esc(labels.close)}">${icon('x', { size: 'sm' })}</button>
        </div>
        <div class="kw-right-body" id="overlay-body">${model.overlayHtml ?? ''}</div>
      </aside>
    </div>
  </div>
</div>
<script>window.__KAIWU_BOOT__ = ${serializeBoot(model.boot)};</script>
<script type="module">${consoleShellRuntimeScript()}
${model.clientScript}</script>
</body>
</html>`;
}
