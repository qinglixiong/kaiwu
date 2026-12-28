/** 顶栏 + 内容区 Shell 的标准 HTML 装配器（纯字符串，不读写 DOM、不依赖框架）。
 *  顶栏承载项目切换、主导航、全局动作与账号入口；内容区通栏；窄屏主导航进入抽屉，右侧浮层承载详情与顶层容器。
 *  图标由调用方注入；壳样式、结构与交互运行时由本资产提供。 */

export type TopnavIconSize = 'xs' | 'sm' | 'md' | 'lg';
export type TopnavIconRenderer = (iconId: string, options?: { size?: TopnavIconSize; className?: string }) => string;

export type TopnavNavState = 'default' | 'planned' | 'disabled';

export interface TopnavNavItem {
  id: string;
  routeId: string;
  /** 显式跳转地址（局部导航下可带稳定参数）；省略时按 #/routeId 生成。 */
  href?: string;
  label: string;
  iconId: string;
  active?: boolean;
  badge?: string;
  state?: TopnavNavState;
  children?: readonly TopnavNavItem[];
  /** 顶栏分组是否默认展开；只用于预览/固定示例，实际应用默认收起。 */
  expanded?: boolean;
}

export interface TopnavNavSection {
  id?: string;
  label?: string;
  system?: boolean;
  items: readonly TopnavNavItem[];
}

export interface TopnavTopAction {
  id: string;
  label: string;
  iconId?: string;
  keep?: boolean;
  href?: string;
  pressed?: boolean;
  active?: boolean;
}

export interface TopnavProjectSwitcher {
  label: string;
  iconId?: string;
  href?: string;
  items?: readonly { id: string; label: string; checked?: boolean; href?: string }[];
}

export interface TopnavAccountMenuItem {
  id: string;
  label: string;
  href?: string;
  danger?: boolean;
}

/** 局部导航上下文：顶栏以一个根菜单承载整棵局部树，并可返回上级。 */
export interface TopnavNavContext {
  title: string;
  iconId?: string;
  backHref?: string;
  backLabel?: string;
  breadcrumb: readonly { label: string; href?: string; current?: boolean }[];
}

export interface TopnavShellModel {
  appTitle: string;
  documentTitle?: string;
  workspaceName: string;
  projectCount: number;
  projectTitle: string;
  projectSwitcher?: TopnavProjectSwitcher;
  accountName: string;
  accountSubtitle: string;
  accountInitial: string;
  accountMenuItems?: readonly TopnavAccountMenuItem[];
  navSections?: readonly TopnavNavSection[];
  /** 存在时为局部导航：顶栏主菜单以该上下文为根，内容区顶部显示面包屑。 */
  navContext?: TopnavNavContext;
  topActions?: readonly TopnavTopAction[];
  pageTitle: string;
  pageHtml: string;
  stylesheets: readonly string[];
  spriteHtml: string;
  /** 仅页面内容区需要的附加排版样式；壳样式不得写在这里。 */
  appCss?: string;
  theme?: 'cockpit' | 'cockpit-dark';
  boot: unknown;
  clientScript: string;
  overlayTitle?: string;
  overlayHtml?: string;
  labels?: Partial<TopnavShellLabels>;
}

export interface TopnavShellLabels {
  workspace: string;
  project: string;
  account: string;
  skipToContent: string;
  primaryNav: string;
  overlay: string;
  close: string;
  openNav: string;
  closeNav: string;
  resizePanel: string;
}

const DEFAULT_LABELS: TopnavShellLabels = {
  workspace: '工作区',
  project: '项目',
  account: '本地用户',
  skipToContent: '跳到主内容',
  primaryNav: '主导航',
  overlay: '详情',
  close: '关闭',
  openNav: '打开主导航',
  closeNav: '关闭主导航',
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

function badgeHtml(item: TopnavNavItem): string {
  if (!item.badge) return '';
  return `<span class="kw-nav-badge${item.badge === '·' ? ' is-dot' : ''}" aria-label="${item.badge === '·' ? '有新内容' : esc(item.badge)}">${item.badge === '·' ? '' : esc(item.badge)}</span>`;
}

function navLabel(item: TopnavNavItem, icon: TopnavIconRenderer): string {
  return `<span class="label">${icon(item.iconId, { size: 'sm' })}<span class="kw-nav-label">${esc(item.label)}</span>${badgeHtml(item)}</span>`;
}

function navStateClass(item: TopnavNavItem, active: boolean, extra = ''): string {
  const state = item.state ?? 'default';
  return `kw-btn is-ghost ${extra} kw-nav-row tn-nav-link${active ? ' is-active' : ''}${state === 'planned' ? ' is-planned' : ''}${state === 'disabled' ? ' is-disabled' : ''}`;
}

function isGroupActive(item: TopnavNavItem): boolean {
  return item.active === true || (item.children ?? []).some((child) => child.active === true || isGroupActive(child));
}

function renderDesktopPanelItems(items: readonly TopnavNavItem[], icon: TopnavIconRenderer, depth = 0): string {
  return items.map((child) => {
    const children = child.children ?? [];
    const state = child.state ?? 'default';
    const active = child.active === true || isGroupActive(child);
    const href = child.href ?? `#/${child.routeId}`;
    const attrs = `data-nav="${esc(child.id)}" data-route="${esc(child.routeId)}"${child.active === true ? ' aria-current="page"' : ''}`;
    if (children.length > 0) {
      const label = state !== 'default'
        ? `<span class="kw-menu-item is-${esc(state)} tn-subgroup-link" aria-disabled="true">${esc(child.label)}</span>`
        : `<a class="kw-menu-item tn-subgroup-link${active ? ' is-active' : ''}" href="${esc(href)}" ${attrs}>${esc(child.label)}${badgeHtml(child)}</a>`;
      return `<div class="tn-subgroup" data-depth="${depth}" data-group="${esc(child.id)}">${label}<div class="tn-subgroup-children">${renderDesktopPanelItems(children, icon, depth + 1)}</div></div>`;
    }
    if (state !== 'default') {
      return `<span class="kw-menu-item is-${esc(state)}" role="menuitem" aria-disabled="true">${esc(child.label)}</span>`;
    }
    return `<a class="kw-menu-item${active ? ' is-active' : ''}" role="menuitem" href="${esc(href)}" ${attrs}>${esc(child.label)}${badgeHtml(child)}</a>`;
  }).join('');
}

function renderDesktopNavItem(item: TopnavNavItem, icon: TopnavIconRenderer): string {
  const children = item.children ?? [];
  if (children.length > 0) {
    const active = isGroupActive(item);
    const expanded = item.expanded === true;
    const items = renderDesktopPanelItems(children, icon);
    return `<div class="tn-menu" data-group="${esc(item.id)}">
      <button type="button" class="${navStateClass(item, active, 'is-sm is-group')}" data-group="${esc(item.id)}" data-tn-menu-trigger aria-haspopup="menu" aria-expanded="${expanded}" title="${esc(item.label)}">${navLabel(item, icon)}<span class="tn-chevron" aria-hidden="true">${icon('chevron-down', { size: 'xs' })}</span></button>
      <div class="tn-menu-panel kw-panel" role="menu"${expanded ? '' : ' hidden'}>${items}</div>
    </div>`;
  }
  const state = item.state ?? 'default';
  const active = item.active === true;
  const attrs = `data-nav="${esc(item.id)}" data-route="${esc(item.routeId)}"${active ? ' aria-current="page"' : ''}`;
  if (state !== 'default') {
    return `<span class="${navStateClass(item, active, 'is-sm')}" ${attrs} aria-disabled="true" title="${esc(item.label)}">${navLabel(item, icon)}</span>`;
  }
  const href = item.href ?? `#/${item.routeId}`;
  return `<a class="${navStateClass(item, active, 'is-sm')}" href="${esc(href)}" ${attrs} title="${esc(item.label)}">${navLabel(item, icon)}</a>`;
}

function renderDesktopNavSections(sections: readonly TopnavNavSection[], icon: TopnavIconRenderer): string {
  return sections.map((section) => `<div class="tn-nav-section${section.system ? ' is-system' : ''}"${section.id ? ` data-section="${esc(section.id)}"` : ''}>${section.items.map((item) => renderDesktopNavItem(item, icon)).join('')}</div>`).join('');
}

function renderDesktopNav(sections: readonly TopnavNavSection[], icon: TopnavIconRenderer, context?: TopnavNavContext): string {
  if (!context) return renderDesktopNavSections(sections, icon);
  const primary = sections.filter((section) => !section.system);
  const secondary = sections.filter((section) => section.system);
  const body = primary.map((section) => {
    const heading = section.label ? `<div class="tn-subgroup-heading">${esc(section.label)}</div>` : '';
    return `<div class="tn-local-section"${section.id ? ` data-section="${esc(section.id)}"` : ''}>${heading}${renderDesktopPanelItems(section.items, icon)}</div>`;
  }).join('');
  const back = context.backHref
    ? `<a class="kw-menu-item tn-local-back" role="menuitem" href="${esc(context.backHref)}">${icon('arrow-left', { size: 'xs' })}<span>${esc(context.backLabel ?? '返回')}</span></a>`
    : '';
  // 进入局部导航后，顶栏根菜单始终代表当前导航段；具体激活项在面板与内容面包屑中体现。
  const active = primary.length > 0;
  return `<div class="tn-nav-section tn-local-nav" data-section="local"><div class="tn-menu" data-group="local-nav">
    <button type="button" class="${navStateClass(primary[0]?.items[0] ?? { id: 'local', routeId: '', label: context.title, iconId: context.iconId ?? 'box' }, active, 'is-sm is-group')}" data-tn-menu-trigger data-local-nav-trigger aria-haspopup="menu" aria-expanded="false" title="${esc(context.title)}">${navLabel({ id: 'local', routeId: '', label: context.title, iconId: context.iconId ?? 'box' }, icon)}<span class="tn-chevron" aria-hidden="true">${icon('chevron-down', { size: 'xs' })}</span></button>
    <div class="tn-menu-panel kw-panel tn-local-panel" role="menu" hidden>${back}${body}</div>
  </div></div>${renderDesktopNavSections(secondary, icon)}`;
}

function renderDrawerNavItem(item: TopnavNavItem, icon: TopnavIconRenderer, depth = 0): string {
  const children = item.children ?? [];
  if (children.length > 0) {
    return `<div class="tn-drawer-group">
      <div class="tn-drawer-group-label" data-depth="${depth}"><span class="label">${icon(item.iconId, { size: 'sm' })}<span class="kw-nav-label">${esc(item.label)}</span></span></div>
      <div class="tn-drawer-children">${children.map((child) => renderDrawerNavItem(child, icon, depth + 1)).join('')}</div>
    </div>`;
  }
  const state = item.state ?? 'default';
  const active = item.active === true;
  const attrs = `data-nav="${esc(item.id)}" data-route="${esc(item.routeId)}" data-depth="${depth}"${active ? ' aria-current="page"' : ''}`;
  const cls = `${navStateClass(item, active, 'is-md')}${depth > 0 ? ' is-nested' : ''}`;
  if (state !== 'default') {
    return `<span class="${cls}" ${attrs} aria-disabled="true" title="${esc(item.label)}">${navLabel(item, icon)}</span>`;
  }
  const href = item.href ?? `#/${item.routeId}`;
  return `<a class="${cls}" href="${esc(href)}" ${attrs} title="${esc(item.label)}">${navLabel(item, icon)}</a>`;
}

function renderDrawerNav(sections: readonly TopnavNavSection[], icon: TopnavIconRenderer, labels: TopnavShellLabels, context?: TopnavNavContext): string {
  const head = context
    ? `<div class="tn-drawer-context">${context.backHref ? `<a class="kw-btn is-ghost is-sm tn-drawer-back" href="${esc(context.backHref)}">${icon('arrow-left', { size: 'xs' })}<span>${esc(context.backLabel ?? '返回')}</span></a>` : ''}<div class="tn-drawer-context-title">${icon(context.iconId ?? 'box', { size: 'sm' })}<span>${esc(context.title)}</span></div></div>`
    : '';
  return head + sections.map((section) => {
    const heading = section.label ? `<div class="tn-drawer-section-label">${esc(section.label)}</div>` : '';
    const items = section.items.map((item) => renderDrawerNavItem(item, icon)).join('');
    return `<section class="tn-drawer-section${section.system ? ' is-system' : ''}"${section.id ? ` data-section="${esc(section.id)}"` : ''} aria-label="${esc(section.label ?? labels.primaryNav)}">${heading}${items}</section>`;
  }).join('');
}

export function renderTopnavTopActions(items: readonly TopnavTopAction[], icon: TopnavIconRenderer): string {
  return items.map((item) => {
    const inner = `${item.iconId ? icon(item.iconId, { size: 'sm' }) : ''}<span class="label kw-toolbar-label">${esc(item.label)}</span>`;
    const cls = `kw-btn is-ghost is-sm tn-action${item.active ? ' is-active' : ''}`;
    const attrs = `data-top-action="${esc(item.id)}" data-action-id="${esc(item.id)}"${item.keep ? ' data-keep="true"' : ''} title="${esc(item.label)}" aria-label="${esc(item.label)}"${item.pressed === undefined ? '' : ` aria-pressed="${item.pressed}"`}`;
    return item.href
      ? `<a class="${cls}" href="${esc(item.href)}" ${attrs}>${inner}</a>`
      : `<button type="button" class="${cls}" ${attrs}>${inner}</button>`;
  }).join('');
}

function renderProjectArea(model: TopnavShellModel, icon: TopnavIconRenderer, labels: TopnavShellLabels): string {
  const switcher = model.projectSwitcher;
  if (!switcher) {
    return `<span class="tn-project-title" title="${esc(model.projectTitle)}">${esc(model.projectTitle)}</span>`;
  }
  const iconName = switcher.iconId ?? 'layout-grid';
  const inner = `<span class="kw-project-mark" aria-hidden="true">${icon(iconName, { size: 'sm' })}</span><span class="kw-nav-label">${esc(switcher.label)}</span>${icon('chevron-down', { size: 'xs', className: 'kw-project-chevron' })}`;
  if (switcher.href) {
    return `<a class="kw-btn is-ghost is-sm tn-project-switch" href="${esc(switcher.href)}" aria-label="${esc(labels.project + '：' + switcher.label)}">${inner}</a>`;
  }
  const hasMenu = Boolean(switcher.items && switcher.items.length > 0);
  const trigger = `<button type="button" class="kw-btn is-ghost is-sm tn-project-switch" id="project-switcher-btn" aria-label="${esc(labels.project + '：' + switcher.label)}"${hasMenu ? ' aria-haspopup="menu" aria-expanded="false"' : ''}>${inner}</button>`;
  const menu = hasMenu
    ? `<div class="tn-menu-panel kw-panel tn-menu-end" id="project-menu" role="menu" hidden>${(switcher.items ?? []).map((item) => item.href
      ? `<a class="kw-menu-item${item.checked ? ' is-active' : ''}" role="menuitemradio" aria-checked="${item.checked === true}" href="${esc(item.href)}">${esc(item.label)}</a>`
      : `<button type="button" class="kw-menu-item${item.checked ? ' is-active' : ''}" role="menuitemradio" aria-checked="${item.checked === true}" data-switcher-id="${esc(item.id)}">${esc(item.label)}</button>`).join('')}</div>`
    : '';
  return `<div class="tn-menu">${trigger}${menu}</div>`;
}

function renderAccountArea(model: TopnavShellModel, icon: TopnavIconRenderer, labels: TopnavShellLabels): string {
  const items = model.accountMenuItems ?? [];
  const trigger = `<button type="button" class="kw-btn is-ghost is-sm tn-account-trigger" id="account-trigger" aria-label="${esc(`${labels.account}：${model.accountName}`)}" title="${esc(model.accountSubtitle)}"${items.length > 0 ? ' aria-haspopup="menu" aria-expanded="false"' : ''}><span class="kw-account-avatar is-initial" aria-hidden="true">${esc(model.accountInitial)}</span><span class="kw-nav-label">${esc(model.accountName)}</span>${icon('chevron-down', { size: 'xs', className: 'tn-chevron' })}</button>`;
  const menu = items.length > 0
    ? `<div class="tn-menu-panel kw-panel tn-menu-end" id="account-menu" role="menu" hidden>${items.map((item) => item.href
      ? `<a class="kw-menu-item${item.danger ? ' is-danger' : ''}" role="menuitem" href="${esc(item.href)}">${esc(item.label)}</a>`
      : `<button type="button" class="kw-menu-item${item.danger ? ' is-danger' : ''}" role="menuitem" data-account-action="${esc(item.id)}">${esc(item.label)}</button>`).join('')}</div>`
    : '';
  return `<div class="tn-menu">${trigger}${menu}</div>`;
}

export function renderTopnavBreadcrumb(context: TopnavNavContext | undefined, icon: TopnavIconRenderer): string {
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
  return `<nav class="tn-breadcrumb" data-nav-breadcrumb aria-label="面包屑">${back}${crumbs}</nav>`;
}

export function renderTopnavNav(sections: readonly TopnavNavSection[], icon: TopnavIconRenderer, context?: TopnavNavContext): string {
  return renderDesktopNav(sections, icon, context);
}

export function renderTopnavDrawerNav(sections: readonly TopnavNavSection[], icon: TopnavIconRenderer, context?: TopnavNavContext): string {
  return renderDrawerNav(sections, icon, DEFAULT_LABELS, context);
}

/** 标准顶栏 + 内容区 Shell 文档。 */
export function renderTopnavShell(model: TopnavShellModel, icon: TopnavIconRenderer): string {
  const labels = { ...DEFAULT_LABELS, ...(model.labels ?? {}) };
  const theme = model.theme ?? 'cockpit';
  const sections = model.navSections ?? [];
  const stylesheets = model.stylesheets.map((href) => `<link rel="stylesheet" href="${esc(href)}">`).join('\n');
  const appCss = model.appCss ? `<style>${model.appCss}</style>` : '';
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
<div class="kw-shell tn-shell" id="shell" data-shell-layout="topnav" data-workspace="${esc(model.workspaceName)}" data-projects="${model.projectCount}">
  <header class="tn-header kw-panel" data-region="header" role="banner">
    <div class="tn-header-lead">
      <button type="button" class="kw-btn is-ghost is-md is-icon-only tn-nav-toggle" id="nav-toggle" aria-label="${esc(labels.openNav)}" title="${esc(labels.openNav)}" aria-controls="nav-drawer" aria-expanded="false">${icon('menu', { size: 'md' })}</button>
      ${renderProjectArea(model, icon, labels)}
    </div>
    <nav class="tn-nav" id="nav-main" aria-label="${esc(labels.primaryNav)}" data-slot="primary-nav">
      ${renderDesktopNav(sections, icon, model.navContext)}
    </nav>
    <div class="tn-header-actions">
      <div class="tn-actions" role="group" aria-label="全局动作">${renderTopnavTopActions(model.topActions ?? [], icon)}</div>
      ${renderAccountArea(model, icon, labels)}
    </div>
  </header>

  <main class="tn-content kw-panel" id="main-content" data-region="content" tabindex="-1" role="main">
    ${renderTopnavBreadcrumb(model.navContext, icon)}
    <div id="page">${model.pageHtml}</div>
  </main>

  <div class="tn-drawer" id="nav-drawer" data-region="drawer" data-open="false" aria-hidden="true">
    <div class="tn-drawer-backdrop" id="nav-drawer-backdrop"></div>
    <aside class="tn-drawer-panel kw-panel" id="nav-drawer-panel" aria-label="${esc(labels.primaryNav)}">
      <div class="tn-drawer-head">
        <span class="tn-drawer-title">${esc(labels.primaryNav)}</span>
        <button type="button" class="kw-btn is-sm is-ghost is-icon-only" id="nav-drawer-close" aria-label="${esc(labels.closeNav)}" title="${esc(labels.closeNav)}">${icon('x', { size: 'sm' })}</button>
      </div>
      <div class="tn-drawer-scroll">
        <nav class="tn-drawer-nav" aria-label="${esc(labels.primaryNav)}">${renderDrawerNav(sections, icon, labels, model.navContext)}</nav>
      </div>
    </aside>
  </div>

  <div class="tn-right" id="overlay" data-region="overlay" hidden>
    <aside class="tn-right-panel" id="overlay-panel" role="dialog" aria-modal="false" aria-labelledby="overlay-title">
      <div class="tn-right-handle" id="overlay-handle" role="separator" aria-orientation="vertical" aria-label="${esc(labels.resizePanel)}"></div>
      <div class="tn-right-head">
        <h2 class="tn-right-title" id="overlay-title">${esc(model.overlayTitle ?? labels.overlay)}</h2>
        <button class="kw-btn is-sm is-ghost is-icon-only" type="button" id="overlay-close" aria-label="${esc(labels.close)}" title="${esc(labels.close)}">${icon('x', { size: 'sm' })}</button>
      </div>
      <div class="tn-right-body" id="overlay-body">${model.overlayHtml ?? ''}</div>
    </aside>
  </div>
</div>
<script>window.__KAIWU_BOOT__ = ${serializeBoot(model.boot)};</script>
<script type="module">${topnavShellRuntimeScript()}
${model.clientScript}</script>
</body>
</html>`;
}

/** 壳交互运行时：项目/账号菜单、顶栏分组菜单、窄屏抽屉与右浮层拖拽；不依赖宿主框架。 */
export function topnavShellRuntimeScript(): string {
  return `(function () {
  const $ = function (sel) { return document.querySelector(sel); };
  const $$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };

  function setupMenu(triggerId, menuId) {
    const trigger = $('#' + triggerId);
    const menu = $('#' + menuId);
    if (!trigger || !menu) return;
    function setOpen(open) {
      menu.hidden = !open;
      trigger.setAttribute('aria-expanded', String(open));
    }
    trigger.addEventListener('click', function (e) {
      e.stopPropagation();
      setOpen(menu.hidden);
    });
    menu.addEventListener('click', function (e) { if (e.target.closest('a, button')) setOpen(false); });
    document.addEventListener('click', function (e) { if (!trigger.contains(e.target) && !menu.contains(e.target)) setOpen(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
  }
  setupMenu('project-switcher-btn', 'project-menu');
  setupMenu('account-trigger', 'account-menu');

  function closeMenus(except) {
    $$('[data-tn-menu-trigger]').forEach(function (trigger) {
      if (trigger === except) return;
      const panel = trigger.parentElement ? trigger.parentElement.querySelector('.tn-menu-panel') : null;
      if (panel) panel.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
    });
  }
  document.addEventListener('click', function (e) {
    const trigger = e.target.closest ? e.target.closest('[data-tn-menu-trigger]') : null;
    if (trigger) {
      e.stopPropagation();
      const panel = trigger.parentElement ? trigger.parentElement.querySelector('.tn-menu-panel') : null;
      if (!panel) return;
      const open = panel.hidden;
      closeMenus(trigger);
      panel.hidden = !open;
      trigger.setAttribute('aria-expanded', String(open));
      return;
    }
    if (e.target.closest && e.target.closest('.tn-menu-panel a, .tn-menu-panel button')) { closeMenus(null); return; }
    if (!e.target.closest || !e.target.closest('.tn-menu')) closeMenus(null);
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenus(null); });

  const toggle = $('#nav-toggle');
  const drawer = $('#nav-drawer');
  const drawerPanel = $('#nav-drawer-panel');
  const drawerBackdrop = $('#nav-drawer-backdrop');
  const drawerClose = $('#nav-drawer-close');
  function setDrawer(open) {
    if (!drawer || !toggle) return;
    drawer.dataset.open = String(open);
    drawer.setAttribute('aria-hidden', String(!open));
    toggle.setAttribute('aria-expanded', String(open));
    const label = open ? '关闭主导航' : '打开主导航';
    toggle.setAttribute('aria-label', label);
    toggle.setAttribute('title', label);
    if (open && drawerPanel) {
      const first = drawerPanel.querySelector('a, button');
      if (first) first.focus();
    }
  }
  if (toggle) toggle.addEventListener('click', function () { setDrawer(drawer ? drawer.dataset.open !== 'true' : false); });
  if (drawerBackdrop) drawerBackdrop.addEventListener('click', function () { setDrawer(false); });
  if (drawerClose) drawerClose.addEventListener('click', function () { setDrawer(false); if (toggle) toggle.focus(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && drawer && drawer.dataset.open === 'true') setDrawer(false); });
  if (drawerPanel) drawerPanel.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a[href]')) setDrawer(false); });

  const overlayHandle = $('#overlay-handle');
  const overlayPanel = $('#overlay-panel');
  if (overlayHandle && overlayPanel) {
    let drag = null;
    overlayHandle.addEventListener('pointerdown', function (e) {
      drag = { x: e.clientX, width: overlayPanel.getBoundingClientRect().width };
      overlayHandle.classList.add('is-active');
      if (overlayHandle.setPointerCapture) overlayHandle.setPointerCapture(e.pointerId);
    });
    overlayHandle.addEventListener('pointermove', function (e) {
      if (!drag) return;
      const width = Math.max(280, Math.min(window.innerWidth - 48, drag.width + (drag.x - e.clientX)));
      overlayPanel.style.width = width + 'px';
    });
    function endDrag() { drag = null; overlayHandle.classList.remove('is-active'); }
    overlayHandle.addEventListener('pointerup', endDrag);
    overlayHandle.addEventListener('pointercancel', endDrag);
  }
})();`;
}