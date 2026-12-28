/** 统一应用骨架渲染（第二层）：唯一 Shell 文档，五区结构与模块内容全部由注册表装配。
 *  外观、几何与图标只消费 `platform/frontend` 的驾驶舱资产栈（cockpit-tokens → cockpit-theme → base-primitives → svg-icons → console/shell.css）；
 *  Shell 结构对齐 `layouts/console/examples/cockpit-shell.html`；本文件不定义第二套壳样式，只保留页面内容区（模块 HTML）的排版类。 */
import { esc } from './html.ts';
import { DEFAULT_FRONTEND_DIR, renderIcon, renderIconSprite, resolveAppIconName } from './icons.ts';
import { appRegistry, bottomStatus, defaultRouteId, railNavItems, renderRoute } from './registry.ts';
import { renderConsoleShell, type ConsoleNavButton, type ConsoleNavSection, type ConsoleTabView } from '../frontend/layouts/console/src/assembly.ts';
import { openTab } from '../frontend/layouts/console/src/tabs.ts';
import type { AppContext } from './types.ts';

/** 页面必须按此顺序加载驾驶舱资产栈（与 console/examples/cockpit-shell.html 一致）；少任何一层都会缺变量。 */
export const ASSET_STYLESHEETS: readonly string[] = [
  '/assets/tokens.css',
  '/assets/base.css',
  '/assets/texture.css',
  '/assets/shell-geometry.css',
  '/assets/theme.css',
  '/assets/surface.css',
  '/assets/button.css',
  '/assets/row.css',
  '/assets/icon.css',
  '/assets/shell.css',
];

const SHELL_ICON_NAMES: readonly string[] = [
  'package',
  'panel-left',
  'panel-left-open',
  'panel-left-close',
  'menu',
  'sun',
  'moon',
  'x',
  'user',
  'circle-help',
  'chevron-down',
];

function appCss(): string {
  return `
html,body{height:100%}
.kw-right[hidden]{display:none}
.kw-topbar-lead{transition:width var(--kw-s-motion-duration-normal) var(--kw-s-motion-ease-out)}
.kw-theme-toggle{gap:var(--kw-s-space-inline)}
.kw-status-item .kw-icon{align-self:center;flex:none}
.kw-status-item[data-level="normal"] .kw-icon{color:var(--kw-s-color-state-success)}
.kw-status-item[data-level="attention"] .kw-icon{color:var(--kw-s-color-state-info)}
.kw-status-item[data-level="warning"] .kw-icon{color:var(--kw-s-color-state-warning)}
.kw-status-item[data-level="critical"] .kw-icon{color:var(--kw-s-color-state-danger)}
.kw-status-item[data-stale="true"]{font-style:italic;opacity:.9}
#page{padding:var(--kw-s-space-page);display:flex;flex-direction:column;gap:var(--kw-s-space-section)}
.kw-page-head{display:flex;align-items:center;flex-wrap:wrap;gap:var(--kw-s-space-field)}
.kw-page-head h1{margin:0;font-size:var(--kw-s-font-page-title);line-height:var(--kw-s-leading-title);font-weight:var(--kw-s-weight-heading);letter-spacing:-0.01em}
.kw-sub{color:var(--kw-s-color-label-secondary);font-size:var(--kw-s-font-body);line-height:var(--kw-s-leading-body)}
.kw-actions{margin-left:auto;display:flex;align-items:center;gap:var(--kw-s-space-inline);flex-wrap:wrap}
.kw-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:var(--kw-s-space-card-gap)}
.kw-section-title{margin:0;font-size:var(--kw-s-font-title);line-height:var(--kw-s-leading-title);font-weight:var(--kw-s-weight-heading);color:var(--kw-s-color-label-primary)}
.kw-muted{color:var(--kw-s-color-label-secondary);font-size:var(--kw-s-font-body);line-height:var(--kw-s-leading-body)}
.kw-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:var(--kw-s-space-stack)}
.kw-list li{display:flex;align-items:center;flex-wrap:wrap;gap:var(--kw-s-space-inline);padding:var(--kw-s-space-field) var(--kw-s-space-card);background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control)}
.kw-list li strong{white-space:nowrap;font-weight:var(--kw-s-weight-heading)}
.kw-meta{margin-left:auto;color:var(--kw-s-color-label-tertiary);font-size:var(--kw-s-font-caption);line-height:var(--kw-s-leading-caption);white-space:nowrap}
.kw-badge{font-size:var(--kw-s-font-caption);line-height:1;padding:2px var(--kw-s-space-inline);border-radius:var(--kw-s-radius-pill);background:var(--kw-s-color-surface-sunken);color:var(--kw-s-color-label-secondary);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);white-space:nowrap}
.kw-badge--ok{background:var(--kw-s-color-state-success-soft);color:var(--kw-s-color-state-success)}
.kw-badge--warn{background:var(--kw-s-color-state-warning-soft);color:var(--kw-s-color-state-warning)}
.kw-badge--danger{background:var(--kw-s-color-state-danger-soft);color:var(--kw-s-color-state-danger)}
.kw-empty{padding:var(--kw-s-space-section);text-align:center;color:var(--kw-s-color-label-secondary);border:var(--kw-s-border-hairline) dashed var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-panel);display:flex;flex-direction:column;align-items:center;gap:var(--kw-s-space-field)}
.kw-table{width:100%;border-collapse:collapse;background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);font-size:var(--kw-s-font-label)}
.kw-table th,.kw-table td{text-align:left;padding:var(--kw-s-space-field) var(--kw-s-space-card);border-bottom:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);vertical-align:top}
.kw-table th{color:var(--kw-s-color-label-secondary);font-weight:var(--kw-s-weight-heading);white-space:nowrap}
.kw-dl{display:grid;grid-template-columns:max-content 1fr;gap:var(--kw-s-space-field) var(--kw-s-space-card);margin:0;font-size:var(--kw-s-font-label)}
.kw-dl dt{color:var(--kw-s-color-label-secondary)}
.kw-dl dd{margin:0;word-break:break-all}
.kw-form{display:flex;flex-direction:column;gap:var(--kw-s-space-field)}
.kw-form label{display:flex;flex-direction:column;gap:4px;font-size:var(--kw-s-font-label);color:var(--kw-s-color-label-secondary)}
.kw-form input,.kw-form textarea,.kw-form select{width:100%;box-sizing:border-box;padding:8px 10px;font:inherit;color:var(--kw-s-color-label-primary);background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control)}
.kw-form textarea{min-height:88px;resize:vertical}
.kw-form-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:var(--kw-s-space-field)}
.kw-form-error{min-height:1em;margin:0;color:var(--kw-s-color-state-danger);font-size:var(--kw-s-font-label)}
.kw-link{color:var(--kw-s-color-label-primary);text-decoration:underline;text-underline-offset:2px}
.kw-stack{display:flex;flex-direction:column;gap:var(--kw-s-space-field)}
.kw-inline{display:flex;align-items:center;flex-wrap:wrap;gap:var(--kw-s-space-inline)}
@media (max-width:768px){
  #page{padding:var(--kw-s-space-inline)}
  .kw-page-head .kw-actions{margin-left:0;width:100%}
  .kw-grid{grid-template-columns:1fr}
}`;
}

function clientScript(): string {
  return `
const boot = window.__KAIWU_BOOT__ || { route: 'workbench.home', title: '工作台', routeIcons: {}, icons: {} };
const $ = function (sel) { return document.querySelector(sel); };
const iconSvg = function (name, size) {
  return '<svg class="kw-icon" data-size="' + (size || 'md') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><use href="#icon-' + name + '"></use></svg>';
};
const state = { tabs: [], activeId: null };

function tabIdFor(spec) { return 'local::' + spec; }
function routeIcon(spec) { return boot.routeIcons[spec.split('?')[0]] || 'home'; }
function upsertTab(spec, title) {
  const id = tabIdFor(spec);
  let tab = state.tabs.find(function (t) { return t.id === id; });
  if (!tab) { tab = { id: id, viewId: spec, title: title, iconId: routeIcon(spec) }; state.tabs.push(tab); }
  tab.title = title;
  tab.iconId = routeIcon(spec);
  state.activeId = id;
  return tab;
}

function renderTabs() {
  const el = $('#tabs');
  el.innerHTML = '';
  if (state.tabs.length === 0) { el.innerHTML = '<span class="kw-hint">没有打开的视图</span>'; return; }
  state.tabs.forEach(function (t) {
    const active = t.id === state.activeId;
    const tab = document.createElement('div');
    tab.className = 'kw-tab' + (active ? ' is-active' : '');
    tab.setAttribute('role', 'tab');
    tab.setAttribute('tabindex', active ? '0' : '-1');
    tab.setAttribute('aria-selected', String(active));
    tab.dataset.tab = t.id;
    const main = document.createElement('a');
    main.className = 'kw-tab-main';
    main.href = '#/' + t.viewId;
    main.innerHTML = iconSvg(t.iconId, 'sm') + '<span class="kw-tab-name"></span>';
    main.querySelector('.kw-tab-name').textContent = t.title;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'kw-btn kw-tab-close';
    close.setAttribute('aria-label', '关闭 ' + t.title);
    close.innerHTML = iconSvg(boot.icons.close || 'x', 'sm');
    close.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); closeTab(t.id); });
    tab.appendChild(main);
    tab.appendChild(close);
    tab.addEventListener('click', function (e) { if (e.target.closest('.kw-tab-close')) return; e.preventDefault(); activateTab(t.id); });
    el.appendChild(tab);
  });
}

function syncNav(route) {
  document.querySelectorAll('.kw-nav-row[data-route]').forEach(function (btn) {
    if (btn.dataset.route === route) { btn.classList.add('is-active'); btn.setAttribute('aria-current', 'page'); }
    else { btn.classList.remove('is-active'); btn.removeAttribute('aria-current'); }
  });
  document.querySelectorAll('.kw-nav-row[data-group]').forEach(function (group) {
    const hasActive = Boolean(group.parentElement && group.parentElement.querySelector('.kw-nav-row[data-route].is-active'));
    group.classList.toggle('is-active', hasActive);
  });
}

async function loadPage(routeSpec) {
  const parts = routeSpec.split('?');
  const base = parts[0] || 'workbench.home';
  const query = parts.slice(1).join('?');
  const res = await fetch('/api/page?route=' + encodeURIComponent(base) + (query ? '&' + query : ''));
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '页面加载失败');
  $('#page').innerHTML = data.html;
  document.title = 'Kaiwu · ' + data.title;
  syncNav(base);
  return data;
}

async function navigate(routeSpec, opts) {
  opts = opts || {};
  let data;
  try { data = await loadPage(routeSpec); }
  catch (err) { $('#page').innerHTML = '<div class="kw-empty"><p>' + String(err.message || err) + '</p></div>'; return; }
  upsertTab(routeSpec, data.title);
  renderTabs();
  if (opts.hash !== false) history.replaceState(null, '', '#/' + routeSpec);
  closeOverlay('route');
}

function activateTab(id) {
  const tab = state.tabs.find(function (t) { return t.id === id; });
  if (!tab) return;
  state.activeId = id;
  renderTabs();
  navigate(tab.viewId);
}

function closeTab(id) {
  const idx = state.tabs.findIndex(function (t) { return t.id === id; });
  if (idx < 0) return;
  state.tabs.splice(idx, 1);
  if (state.activeId === id) {
    const next = state.tabs[Math.min(idx, state.tabs.length - 1)];
    state.activeId = next ? next.id : null;
    if (next) { renderTabs(); navigate(next.viewId); return; }
    renderTabs();
    navigate('workbench.home');
    return;
  }
  renderTabs();
}

function closeAllTabs() {
  state.tabs = [];
  state.activeId = null;
  renderTabs();
  navigate('workbench.home');
}

let lastFocus = null;
async function openOverlay(kind, resourceId, trigger) {
  const res = await fetch('/api/overlay?kind=' + encodeURIComponent(kind) + '&resourceId=' + encodeURIComponent(resourceId));
  const data = await res.json();
  $('#overlay-title').textContent = data.title || '详情';
  $('#overlay-body').innerHTML = data.html || '';
  const el = $('#overlay');
  el.hidden = false;
  lastFocus = trigger || document.activeElement;
  $('#overlay-close').focus();
}

function closeOverlay(reason) {
  const el = $('#overlay');
  if (el.hidden) return;
  el.hidden = true;
  const target = lastFocus;
  lastFocus = null;
  if (reason !== 'route' && target && typeof target.focus === 'function') target.focus();
}

document.addEventListener('click', function (e) {
  const group = e.target.closest('.kw-nav-row[data-group]');
  if (group) {
    e.preventDefault();
    const open = group.getAttribute('aria-expanded') !== 'true';
    group.setAttribute('aria-expanded', String(open));
    const children = group.parentElement && group.parentElement.querySelector('.kw-nav-children');
    if (children) children.classList.toggle('is-open', open);
    const chevron = group.querySelector('.kw-nav-chevron');
    if (chevron) chevron.classList.toggle('is-closed', !open);
    return;
  }
  const nav = e.target.closest('.kw-nav-row[data-route]');
  if (nav && nav.dataset.route) { navigate(nav.dataset.route); if (narrow()) applyRail(false); return; }
  const trigger = e.target.closest('[data-overlay-kind]');
  if (trigger) { openOverlay(trigger.dataset.overlayKind, trigger.dataset.resourceId, trigger); }
});
document.addEventListener('submit', async function (e) {
  const form = e.target && e.target.closest ? e.target.closest('form[data-kw-post]') : null;
  if (!form) return;
  e.preventDefault();
  e.stopPropagation();
  const errorEl = form.querySelector('.kw-form-error');
  if (errorEl) errorEl.textContent = '';
  const body = new URLSearchParams();
  new FormData(form).forEach(function (value, key) { body.append(key, String(value)); });
  try {
    const res = await fetch(form.getAttribute('action'), {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body
    });
    const data = await res.json();
    if (!res.ok || data.error || data.ok === false) throw new Error(data.error || '操作失败');
    if (data.route) await navigate(data.route);
  } catch (err) {
    if (errorEl) errorEl.textContent = String(err.message || err);
  }
});
$('#overlay-close').addEventListener('click', function () { closeOverlay('button'); });
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') {
    if (!$('#overlay').hidden) { e.preventDefault(); closeOverlay('escape'); return; }
    if (narrow()) applyRail(false);
  }
});
window.addEventListener('hashchange', function () {
  const spec = location.hash.replace(/^#\\//, '');
  const active = state.tabs.find(function (t) { return t.id === state.activeId; });
  if (spec && spec !== (active || {}).viewId) navigate(spec, { hash: false });
});

const themeBtn = $('#theme-btn');
const themeUse = themeBtn ? themeBtn.querySelector('use') : null;
const themeLabel = $('#theme-label');
function applyTheme(dark) {
  document.documentElement.dataset.theme = dark ? 'cockpit-dark' : 'cockpit';
  if (themeUse) themeUse.setAttribute('href', '#icon-' + (dark ? (boot.icons.themeLight || 'sun') : (boot.icons.themeDark || 'moon')));
  if (themeLabel) themeLabel.textContent = dark ? '浅色' : '深色';
  if (themeBtn) {
    themeBtn.setAttribute('aria-pressed', String(dark));
    themeBtn.setAttribute('aria-label', dark ? '切换到浅色主题' : '切换到深色主题');
  }
}
let savedTheme = 'cockpit';
try { savedTheme = localStorage.getItem('kaiwu.theme') || 'cockpit'; } catch (err) {}
applyTheme(savedTheme === 'cockpit-dark');
if (themeBtn) themeBtn.addEventListener('click', function () {
  const dark = document.documentElement.dataset.theme !== 'cockpit-dark';
  applyTheme(dark);
  try { localStorage.setItem('kaiwu.theme', dark ? 'cockpit-dark' : 'cockpit'); } catch (err) {}
});

const rail = $('#rail');
const railSpace = $('#rail-space');
const railToggle = $('#rail-toggle');
const railClose = $('#rail-close');
const railToggleUse = railToggle ? railToggle.querySelector('use') : null;
const topbarLead = $('#topbar-lead');
function narrow() { return window.matchMedia('(max-width: 768px)').matches; }
function applyRail(open) {
  if (narrow()) {
    rail.dataset.collapsed = 'true';
    rail.dataset.open = String(!!open);
    railSpace.style.width = '0px';
    railToggle.setAttribute('aria-expanded', String(!!open));
    railToggle.setAttribute('aria-label', '打开导航');
    if (railToggleUse) railToggleUse.setAttribute('href', '#icon-' + (boot.icons.menu || 'menu'));
    if (topbarLead) { topbarLead.style.width = 'auto'; topbarLead.style.justifyContent = 'flex-start'; }
    return;
  }
  rail.dataset.open = 'false';
  rail.dataset.collapsed = open ? 'false' : 'true';
  railSpace.style.width = open ? 'var(--kw-c-rail-width)' : '0px';
  railToggle.setAttribute('aria-expanded', String(open));
  railToggle.setAttribute('aria-label', open ? '收起侧栏' : '展开侧栏');
  if (railToggleUse) railToggleUse.setAttribute('href', '#icon-' + (open ? (boot.icons.panelLeft || 'panel-left') : (boot.icons.panelLeftOpen || 'panel-left-open')));
  if (topbarLead) {
    topbarLead.style.width = open ? 'var(--kw-c-rail-width)' : 'auto';
    topbarLead.style.justifyContent = open ? 'flex-end' : 'flex-start';
  }
}
function toggleRail() {
  if (narrow()) applyRail(rail.dataset.open !== 'true');
  else applyRail(rail.dataset.collapsed === 'true');
}
if (railToggle) railToggle.addEventListener('click', toggleRail);
if (railClose) railClose.addEventListener('click', function () { applyRail(false); });
rail.addEventListener('mouseenter', function () { if (!narrow() && rail.dataset.collapsed === 'true') rail.dataset.open = 'true'; });
rail.addEventListener('mouseleave', function () { if (!narrow() && rail.dataset.collapsed === 'true') rail.dataset.open = 'false'; });
rail.addEventListener('focusin', function () { if (!narrow() && rail.dataset.collapsed === 'true') rail.dataset.open = 'true'; });
rail.addEventListener('focusout', function () { if (!narrow() && rail.dataset.collapsed === 'true') rail.dataset.open = 'false'; });
window.addEventListener('resize', function () { applyRail(!narrow()); });
applyRail(!narrow());

const closeAllBtn = $('#tab-close-all');
if (closeAllBtn) closeAllBtn.addEventListener('click', closeAllTabs);

const initialHash = location.hash && location.hash.indexOf('#/') === 0 ? location.hash.slice(2) : '';
const initialSpec = initialHash || boot.route;
if (initialSpec === boot.route) {
  upsertTab(initialSpec, boot.title);
  renderTabs();
} else {
  navigate(initialSpec, { hash: false });
}
`;
}

export interface RenderShellOptions {
  routeId?: string;
  /** 发布包资源根下的 platform/frontend 或开发态 ../frontend；缺省按开发态定位。 */
  frontendDir?: string;
}

/** 渲染唯一 Kaiwu 应用文档：标准五区 Shell 由 console 资产装配器产出，应用只提供模型与页面内容。 */
export function renderShellDocument(ctx: AppContext, options: RenderShellOptions = {}): string {
  const registry = appRegistry();
  const frontendDir = options.frontendDir ?? DEFAULT_FRONTEND_DIR;
  const requested = options.routeId;
  const routeId = requested && registry.routes.has(requested) ? requested : defaultRouteId();
  const page = renderRoute(ctx, routeId);
  const workspaceName = ctx.workspace?.name ?? '未打开工作区';
  const projectCount = (ctx.workspace?.members ?? []).filter((member) => member.kind === 'project').length;
  const summary = bottomStatus(ctx);
  const activeRouteDef = registry.routes.get(routeId);
  const activeIconId = activeRouteDef?.iconId ?? 'home';
  const routeIcons: Record<string, string> = {};
  for (const [id, route] of registry.routes) routeIcons[id] = resolveAppIconName(route.iconId ?? 'home', frontendDir);
  const boot = {
    route: routeId,
    title: page.title,
    routeIcons,
    icons: {
      menu: resolveAppIconName('menu', frontendDir),
      panelLeft: resolveAppIconName('panel-left', frontendDir),
      panelLeftOpen: resolveAppIconName('panel-left-open', frontendDir),
      themeDark: resolveAppIconName('moon', frontendDir),
      themeLight: resolveAppIconName('sun', frontendDir),
      close: resolveAppIconName('x', frontendDir),
    },
  };
  const navItems: ConsoleNavButton[] = railNavItems(ctx, 'rail').map((item) => ({
    id: item.id,
    routeId: item.routeId,
    label: item.labelKey,
    iconId: item.iconId,
    active: item.routeId === routeId,
  }));
  const navSections: ConsoleNavSection[] = navItems.length > 0 ? [{ id: 'workspace', label: '工作', items: navItems }] : [];
  const footerNavItems: ConsoleNavButton[] = railNavItems(ctx, 'rail-footer').map((item) => ({
    id: item.id,
    routeId: item.routeId,
    label: item.labelKey,
    iconId: item.iconId,
    active: item.routeId === routeId,
  }));
  const initialTabState = openTab({ tabs: [], activeId: null }, { viewId: routeId, title: page.title, contextKey: 'local', iconId: activeIconId });
  const tabs: ConsoleTabView[] = initialTabState.tabs.map((tab) => ({
    id: tab.id,
    viewId: tab.viewId,
    title: tab.title,
    ...(tab.iconId === undefined ? {} : { iconId: tab.iconId }),
    active: tab.id === initialTabState.activeId,
  }));
  const spriteIds = [
    ...SHELL_ICON_NAMES,
    ...navItems.map((item) => item.iconId),
    ...navItems.flatMap((item) => (item.children ?? []).map((child) => child.iconId)),
    ...footerNavItems.map((item) => item.iconId),
    ...summary.items.map((item) => item.iconId),
    ...registry.routes.values().map((route) => route.iconId ?? 'home'),
  ];
  const iconForShell = (iconId: string, iconOptions?: { size?: 'xs' | 'sm' | 'md' | 'lg'; className?: string }): string => renderIcon(iconId, { ...(iconOptions?.size === undefined ? {} : { size: iconOptions.size }), ...(iconOptions?.className === undefined ? {} : { className: iconOptions.className }), frontendDir });
  return renderConsoleShell({
    appTitle: '开物 Kaiwu',
    documentTitle: 'Kaiwu',
    workspaceName,
    projectCount,
    railTitle: '开物 · 本地',
    accountName: '本地用户',
    accountSubtitle: 'Local · 仅本机',
    accountInitial: '本',
    navSections,
    footerNavItems,
    pageTitle: page.title,
    pageHtml: page.html,
    tabs,
    statuses: summary.items.map((item) => ({ level: item.level, stale: item.stale, iconId: item.iconId, label: item.label, detail: item.detail })),
    stylesheets: ASSET_STYLESHEETS,
    spriteHtml: renderIconSprite(spriteIds, frontendDir),
    appCss: appCss(),
    boot,
    clientScript: clientScript(),
  }, iconForShell);
}