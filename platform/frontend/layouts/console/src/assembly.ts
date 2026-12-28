/** 五区 Console Shell 的标准 HTML 装配器（纯字符串，不读写 DOM、不依赖框架）。
 *  结构对齐 `examples/cockpit-shell.html`；图标由调用方注入（通常来自 svg-icons 资产），
 *  壳样式、几何与状态机仍是本资产唯一事实源。宿主/应用只需提供 Shell 模型即可得到标准壳文档，
 *  不再手拼顶栏、侧栏、标签、底栏和右侧浮层结构。 */

export type ConsoleIconSize = 'xs' | 'sm' | 'md' | 'lg';
export type ConsoleIconRenderer = (iconId: string, options?: { size?: ConsoleIconSize; className?: string }) => string;

export type ConsoleNavState = 'default' | 'planned' | 'disabled';

export interface ConsoleNavButton {
  id: string;
  routeId: string;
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
}

export interface ConsoleStatusView {
  level: 'normal' | 'attention' | 'warning' | 'critical';
  stale?: boolean;
  iconId: string;
  label: string;
  detail: string;
}

export interface ConsoleShellModel {
  appTitle: string;
  /** 浏览器文档标题前缀；缺省与 appTitle 相同。 */
  documentTitle?: string;
  workspaceName: string;
  projectCount: number;
  railTitle: string;
  accountName: string;
  accountSubtitle: string;
  accountInitial: string;
  /** 单分区导航（兼容旧调用）；与 navSections 二选一，navSections 优先。 */
  navItems?: readonly ConsoleNavButton[];
  /** 分区导航（推荐）：支持分区标题、系统区沉底、分组与子菜单。 */
  navSections?: readonly ConsoleNavSection[];
  footerNavItems?: readonly ConsoleNavButton[];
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
  toggleTheme: string;
  themeButton: string;
  overlay: string;
}

const DEFAULT_LABELS: ConsoleShellLabels = {
  workspace: '工作区',
  project: '项目',
  account: '本地用户',
  skipToContent: '跳到主内容',
  primaryNav: '主导航',
  tabs: '打开的视图',
  globalStatus: '全局状态',
  close: '关闭',
  closeAllTabs: '关闭全部标签',
  hideRail: '隐藏侧栏',
  toggleTheme: '收起侧栏',
  themeButton: '切换到深色主题',
  overlay: '详情',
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
    return `<span class="label">${icon(item.iconId)}<span class="kw-nav-copy"><span class="kw-nav-title-line"><span class="kw-nav-label">${esc(item.label)}</span>${badge}</span><span class="kw-nav-subtitle">${esc(item.subtitle)}</span></span></span>`;
  }
  return `<span class="label">${icon(item.iconId)}<span class="kw-nav-label">${esc(item.label)}</span>${badge}</span>`;
}

function navStateClass(item: ConsoleNavButton, active: boolean): string {
  const state = item.state ?? 'default';
  return `kw-btn is-ghost is-md kw-nav-row${active ? ' is-active' : ''}${state === 'planned' ? ' is-planned' : ''}${state === 'disabled' ? ' is-disabled' : ''}${item.subtitle ? ' has-subtitle' : ''}`;
}

export function renderConsoleNavButton(item: ConsoleNavButton, icon: ConsoleIconRenderer, depth = item.depth ?? 0): string {
  const children = item.children ?? [];
  if (children.length > 0) {
    const active = item.active === true || children.some((child) => child.active === true || (child.children ?? []).some((leaf) => leaf.active === true));
    const expanded = item.expanded !== false;
    const renderedChildren = children.map((child) => renderConsoleNavButton(child, icon, depth + 1)).join('');
    const groupBase: ConsoleNavButton = {
      id: item.id,
      routeId: item.routeId,
      label: item.label,
      iconId: item.iconId,
      ...(item.state === undefined ? {} : { state: item.state }),
    };
    return `<div class="kw-nav-group"><button type="button" class="${navStateClass(groupBase, active)} is-group" data-group="${esc(item.id)}" data-depth="${depth}" aria-expanded="${expanded}" title="${esc(item.label)}">${renderConsoleNavLabel(groupBase, icon)}${icon('chevron-down', { size: 'sm', className: `kw-nav-chevron${expanded ? '' : ' is-closed'}` })}</button><div class="kw-nav-children${expanded ? ' is-open' : ''}"><div class="kw-nav-children-inner">${renderedChildren}</div></div></div>`;
  }
  const active = item.active === true;
  const disabled = (item.state ?? 'default') === 'disabled';
  const attrs = `type="button"${disabled ? ' disabled' : ''} data-nav="${esc(item.id)}" data-route="${esc(item.routeId)}" data-depth="${depth}"${active ? ' aria-current="page"' : ''}${item.state === 'planned' ? ' aria-disabled="true"' : ''}`;
  return `<button class="${navStateClass(item, active)}" ${attrs} title="${esc(item.subtitle ? `${item.label} · ${item.subtitle}` : item.label)}">${renderConsoleNavLabel(item, icon)}</button>`;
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

export function renderConsoleTabs(tabs: readonly ConsoleTabView[], icon: ConsoleIconRenderer): string {
  return tabs.map((tab) => `<div class="kw-tab${tab.active ? ' is-active' : ''}" role="tab" aria-selected="${tab.active}"${tab.active ? ' tabindex="0"' : ' tabindex="-1"'} data-tab="${esc(tab.id)}"><a class="kw-tab-main" href="#/${esc(tab.viewId)}">${icon(tab.iconId ?? 'home', { size: 'sm' })}<span class="kw-tab-name">${esc(tab.title)}</span></a><button type="button" class="kw-btn kw-tab-close" aria-label="${esc('关闭 ' + tab.title)}">${icon('x', { size: 'sm' })}</button></div>`).join('');
}

export function renderConsoleStatuses(statuses: readonly ConsoleStatusView[], icon: ConsoleIconRenderer): string {
  return statuses.map((item) => `<span class="kw-status-item" data-level="${esc(item.level)}" data-stale="${item.stale === true}" title="${esc(item.detail)}" aria-label="${esc(`${item.label}：${item.detail}`)}">${icon(item.iconId, { size: 'sm' })}<span class="kw-status-label">${esc(item.label)}</span></span>`).join('<span class="kw-status-sep" aria-hidden="true"></span>');
}

/** 标准五区 Shell 文档：topbar-band / body(rail-space+rail+main-col(tabs+center)) / bottom-wrap / right overlay。 */
export function renderConsoleShell(model: ConsoleShellModel, icon: ConsoleIconRenderer): string {
  const labels = { ...DEFAULT_LABELS, ...(model.labels ?? {}) };
  const theme = model.theme ?? 'cockpit';
  const navSections = model.navSections ?? [{ items: model.navItems ?? [] }];
  const nav = renderConsoleNavSections(navSections, icon);
  const footerNav = renderConsoleNav(model.footerNavItems ?? [], icon);
  const tabs = renderConsoleTabs(model.tabs, icon);
  const statuses = renderConsoleStatuses(model.statuses, icon);
  const stylesheets = model.stylesheets.map((href) => `<link rel="stylesheet" href="${esc(href)}">`).join('\n');
  const appCss = model.appCss ? `<style>${model.appCss}</style>` : '';
  return `<!doctype html>
<html lang="zh-CN" data-theme="${esc(theme)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(model.documentTitle ?? model.appTitle)} · ${esc(model.pageTitle)}</title>
${stylesheets}
${appCss}
</head>
<body>
${model.spriteHtml}
<a class="kw-sr-only" href="#main-content">${esc(labels.skipToContent)}</a>
<div class="kw-shell" id="shell">
  <div class="kw-topbar-band kw-panel">
    <div class="kw-row kw-topbar" role="banner">
      <div class="kw-topbar-window-controls" aria-hidden="true"></div>
      <div class="kw-topbar-lead" id="topbar-lead" style="width:var(--kw-c-rail-width);justify-content:flex-end">
        <button type="button" class="kw-btn is-md is-ghost is-icon-only kw-topbar-toggle" id="rail-toggle" aria-label="${esc(labels.toggleTheme)}" aria-expanded="true" aria-controls="rail">${icon('panel-left')}</button>
      </div>
      <div class="kw-top-center">
        <span class="kw-status">
          <span class="kw-status-item is-strong">${esc(model.appTitle)}</span>
          <span class="kw-status-sep" aria-hidden="true"></span>
          <span class="kw-status-item">${esc(labels.workspace)} <span class="kw-status-value">${esc(model.workspaceName)}</span></span>
          <span class="kw-status-sep" aria-hidden="true"></span>
          <span class="kw-status-item">${esc(labels.project)} <span class="kw-status-value">${esc(model.projectCount)}</span></span>
        </span>
      </div>
      <div class="kw-topbar-actions">
        <button class="kw-btn is-md is-ghost kw-theme-toggle" type="button" id="theme-btn" aria-label="${esc(labels.themeButton)}" aria-pressed="false">${icon('moon')}<span id="theme-label">深色</span></button>
        <span class="kw-account-avatar is-initial" title="${esc(labels.account)}" aria-label="${esc(labels.account)}">${esc(model.accountInitial)}</span>
      </div>
    </div>
  </div>

  <div class="kw-body">
    <div class="kw-rail-space" id="rail-space" style="width:var(--kw-c-rail-width)"></div>
    <aside class="kw-rail kw-panel" id="rail" data-collapsed="false" aria-label="${esc(labels.primaryNav)}">
      <div class="kw-rail-head kw-row">
        <span class="kw-project-mark" aria-hidden="true">${icon('package', { size: 'sm' })}</span>
        <span class="kw-rail-title">${esc(model.railTitle)}</span>
        <button type="button" class="kw-btn is-sm is-ghost is-icon-only kw-rail-close" id="rail-close" aria-label="${esc(labels.hideRail)}">${icon('panel-left-close', { size: 'sm' })}</button>
      </div>
      <div class="kw-rail-scroll">
        <nav class="kw-nav" id="nav-main" aria-label="${esc(labels.primaryNav)}">
          ${nav}
        </nav>
      </div>
      <div class="kw-rail-foot kw-account-bar" id="nav-footer">
        ${footerNav}
        <button type="button" class="kw-btn is-ghost is-md kw-account-trigger" aria-label="${esc(`${labels.account}：${model.accountName}`)}" title="${esc(model.accountSubtitle)}">
          <span class="kw-account-avatar is-initial" aria-hidden="true">${esc(model.accountInitial)}</span>
          <span class="kw-nav-label">${esc(model.accountName)}</span>
          ${icon('chevron-down', { size: 'xs', className: 'kw-account-chevron' })}
        </button>
      </div>
    </aside>

    <div class="kw-main-col">
      <div class="kw-tabs kw-panel">
        <div class="kw-tabbar kw-row">
          <div class="kw-tabstrip" id="tabs" role="tablist" aria-label="${esc(labels.tabs)}">${tabs}</div>
          <button type="button" class="kw-btn is-sm is-ghost is-icon-only kw-tab-close-all" id="tab-close-all" aria-label="${esc(labels.closeAllTabs)}">${icon('x', { size: 'sm' })}</button>
        </div>
      </div>
      <main class="kw-center kw-panel" id="main-content" tabindex="-1" role="main">
        <div id="page">${model.pageHtml}</div>
      </main>
    </div>
  </div>

  <div class="kw-bottom-wrap kw-panel">
    <div class="kw-row">
      <span class="kw-status" id="bottom" role="contentinfo" aria-label="${esc(labels.globalStatus)}">${statuses}</span>
    </div>
  </div>

  <div class="kw-right" id="overlay" hidden>
    <aside class="kw-right-panel" role="dialog" aria-modal="false" aria-labelledby="overlay-title">
      <div class="kw-right-head">
        <h2 class="kw-right-title" id="overlay-title">${esc(model.overlayTitle ?? labels.overlay)}</h2>
        <button class="kw-btn is-sm is-ghost is-icon-only" type="button" id="overlay-close" aria-label="${esc(labels.close)}">${icon('x', { size: 'sm' })}</button>
      </div>
      <div class="kw-right-body" id="overlay-body">${model.overlayHtml ?? ''}</div>
    </aside>
  </div>
</div>
<script>window.__KAIWU_BOOT__ = ${serializeBoot(model.boot)};</script>
<script type="module">${model.clientScript}</script>
</body>
</html>`;
}