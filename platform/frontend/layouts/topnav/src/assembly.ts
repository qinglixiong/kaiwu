/** 顶栏 + 内容区 Shell 的模型类型与壳交互运行时。 */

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
