/** 统一应用骨架渲染（第二层）：唯一 Shell 文档，五区结构与模块内容全部由注册表装配。
 *  外观与几何只消费 `platform/frontend` 的驾驶舱资产栈（cockpit-tokens → cockpit-theme → base-primitives → svg-icons → console/shell.css）；
 *  本文件不定义第二套壳样式，只保留页面内容区（模块 HTML）的排版类。 */
import { esc } from './html.ts';
import { appRegistry, bottomStatus, defaultRouteId, railNavItems, renderRoute } from './registry.ts';
import type { AppContext } from './types.ts';

const ICONS: Record<string, string> = { home: '▦', plus: '＋', layers: '▤', folder: '▣', box: '◫' };
const LEVEL_GLYPH: Record<string, string> = { normal: '●', attention: '◐', warning: '▲', critical: '✖' };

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

function renderNavButtons(ctx: AppContext, placement: 'rail' | 'rail-footer', activeRoute: string): string {
  return railNavItems(ctx, placement).map((item) => {
    const active = item.routeId === activeRoute;
    const current = active ? ' aria-current="page"' : '';
    return `<button class="kw-btn kw-nav-row is-md${active ? ' is-active' : ''}" type="button" data-nav="${esc(item.id)}" data-route="${esc(item.routeId)}"${current}><span class="label"><span class="kw-shell-icon" data-size="sm" aria-hidden="true">${ICONS[item.iconId] ?? '•'}</span><span class="kw-nav-label">${esc(item.labelKey)}</span></span></button>`;
  }).join('');
}

function renderBottom(ctx: AppContext): string {
  const summary = bottomStatus(ctx);
  return summary.items.map((item) => `<span class="kw-status-item" data-level="${item.level}" data-stale="${item.stale}" title="${esc(item.detail)}" aria-label="${esc(`${item.label}：${item.detail}`)}"><span class="kw-status-glyph" aria-hidden="true">${LEVEL_GLYPH[item.level] ?? '●'}</span>${esc(item.label)}</span>`).join(`<span class="kw-status-sep" aria-hidden="true"></span>`);
}

function appCss(): string {
  return `
html,body{height:100%}
.kw-shell-icon{display:inline-flex;align-items:center;justify-content:center}
.kw-right[hidden]{display:none}
.kw-nav-row.is-active{background:var(--kw-s-color-bg-selected);color:var(--kw-s-color-label-primary);font-weight:var(--kw-s-weight-emphasis)}
.kw-status-item[data-level="normal"] .kw-status-glyph{color:var(--kw-s-color-state-success)}
.kw-status-item[data-level="attention"] .kw-status-glyph{color:var(--kw-s-color-state-info)}
.kw-status-item[data-level="warning"] .kw-status-glyph{color:var(--kw-s-color-state-warning)}
.kw-status-item[data-level="critical"] .kw-status-glyph{color:var(--kw-s-color-state-danger)}
.kw-status-item[data-stale="true"]{font-style:italic;opacity:.9}
#page{padding:var(--kw-s-space-page);display:flex;flex-direction:column;gap:var(--kw-s-space-section)}
.kw-page-head{display:flex;align-items:center;flex-wrap:wrap;gap:var(--kw-s-space-field)}
.kw-page-head h1{margin:0;font-size:var(--kw-s-font-page-title);line-height:var(--kw-s-leading-title);font-weight:var(--kw-s-weight-heading)}
.kw-sub{color:var(--kw-s-color-label-secondary);font-size:var(--kw-s-font-label)}
.kw-actions{margin-left:auto;display:flex;align-items:center;gap:var(--kw-s-space-inline);flex-wrap:wrap}
.kw-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:var(--kw-s-space-card-gap)}
.kw-section-title{margin:0;font-size:var(--kw-s-font-emphasis);font-weight:var(--kw-s-weight-heading);color:var(--kw-s-color-label-primary)}
.kw-muted{color:var(--kw-s-color-label-secondary);font-size:var(--kw-s-font-label)}
.kw-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:var(--kw-s-space-stack)}
.kw-list li{display:flex;align-items:center;flex-wrap:wrap;gap:var(--kw-s-space-inline);padding:var(--kw-s-space-field) var(--kw-s-space-card);background:var(--kw-s-color-surface-raised);border:var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1);border-radius:var(--kw-s-radius-control)}
.kw-list li strong{white-space:nowrap}
.kw-meta{margin-left:auto;color:var(--kw-s-color-label-secondary);font-size:var(--kw-s-font-label);white-space:nowrap}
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
const boot = window.__KAIWU_BOOT__ || { route: 'workbench.home', title: '工作台' };
const $ = function (sel) { return document.querySelector(sel); };
const state = {
  tabs: [{ id: 'local::' + boot.route, viewId: boot.route, title: boot.title }],
  activeId: 'local::' + boot.route,
  overlayTrigger: null
};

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
    const name = document.createElement('span');
    name.className = 'kw-tab-name';
    name.textContent = t.title;
    main.appendChild(name);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'kw-btn kw-tab-close';
    close.setAttribute('aria-label', '关闭 ' + t.title);
    close.textContent = '×';
    close.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); closeTab(t.id); });
    tab.appendChild(main);
    tab.appendChild(close);
    tab.addEventListener('click', function (e) { if (e.target.closest('.kw-tab-close')) return; e.preventDefault(); activateTab(t.id); });
    el.appendChild(tab);
  });
}

function syncNav(route) {
  document.querySelectorAll('.kw-nav-row').forEach(function (btn) {
    if (btn.dataset.route === route) { btn.classList.add('is-active'); btn.setAttribute('aria-current', 'page'); }
    else { btn.classList.remove('is-active'); btn.removeAttribute('aria-current'); }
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
  const id = 'local::' + routeSpec;
  let tab = state.tabs.find(function (t) { return t.id === id; });
  if (!tab) { tab = { id: id, viewId: routeSpec, title: data.title }; state.tabs.push(tab); }
  tab.title = data.title;
  state.activeId = id;
  renderTabs();
  if (opts.hash !== false) history.replaceState(null, '', '#/' + routeSpec);
  closeOverlay('route');
}

function activateTab(id) {
  const tab = state.tabs.find(function (t) { return t.id === id; });
  if (!tab) return;
  state.activeId = id;
  renderTabs();
  navigate(tab.viewId, { hash: false });
}

function closeTab(id) {
  const idx = state.tabs.findIndex(function (t) { return t.id === id; });
  if (idx < 0) return;
  state.tabs.splice(idx, 1);
  if (state.activeId === id) {
    const next = state.tabs[Math.min(idx, state.tabs.length - 1)];
    state.activeId = next ? next.id : null;
    if (next) { renderTabs(); navigate(next.viewId, { hash: false }); return; }
    renderTabs();
    navigate('workbench.home', { hash: false });
    return;
  }
  renderTabs();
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
  const nav = e.target.closest('.kw-nav-row');
  if (nav) { navigate(nav.dataset.route); if (narrow()) applyRail(false); return; }
  const trigger = e.target.closest('[data-overlay-kind]');
  if (trigger) { openOverlay(trigger.dataset.overlayKind, trigger.dataset.resourceId, trigger); }
});
document.addEventListener('submit', async function (e) {
  const form = e.target && e.target.closest ? e.target.closest('form[data-kw-post]') : null;
  if (!form) return;
  e.preventDefault();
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
  const base = spec.split('?')[0];
  if (spec && spec !== (state.tabs.find(function (t) { return t.id === state.activeId; }) || {}).viewId) navigate(spec, { hash: false });
});

const themeBtn = $('#theme-btn');
function applyTheme(dark) {
  document.documentElement.dataset.theme = dark ? 'cockpit-dark' : 'cockpit';
  themeBtn.textContent = dark ? '浅色' : '深色';
  themeBtn.setAttribute('aria-pressed', String(dark));
}
let savedTheme = 'cockpit';
try { savedTheme = localStorage.getItem('kaiwu.theme') || 'cockpit'; } catch (err) {}
applyTheme(savedTheme === 'cockpit-dark');
themeBtn.addEventListener('click', function () {
  const dark = document.documentElement.dataset.theme !== 'cockpit-dark';
  applyTheme(dark);
  try { localStorage.setItem('kaiwu.theme', dark ? 'cockpit-dark' : 'cockpit'); } catch (err) {}
});

const rail = $('#rail');
const railSpace = $('#rail-space');
const railToggle = $('#rail-toggle');
const railClose = $('#rail-close');
function narrow() { return window.matchMedia('(max-width: 768px)').matches; }
function applyRail(open) {
  if (narrow()) {
    rail.dataset.collapsed = 'true';
    rail.dataset.open = String(!!open);
    railSpace.style.width = '0px';
    railToggle.setAttribute('aria-expanded', String(!!open));
    return;
  }
  rail.dataset.open = 'false';
  rail.dataset.collapsed = open ? 'false' : 'true';
  railSpace.style.width = open ? 'var(--kw-c-rail-width)' : '0px';
  railToggle.setAttribute('aria-expanded', String(open));
}
function toggleRail() {
  if (narrow()) applyRail(rail.dataset.open !== 'true');
  else applyRail(rail.dataset.collapsed === 'true');
}
railToggle.addEventListener('click', toggleRail);
railClose.addEventListener('click', function () { applyRail(false); });
rail.addEventListener('mouseenter', function () { if (!narrow() && rail.dataset.collapsed === 'true') rail.dataset.open = 'true'; });
rail.addEventListener('mouseleave', function () { if (!narrow() && rail.dataset.collapsed === 'true') rail.dataset.open = 'false'; });
rail.addEventListener('focusin', function () { if (!narrow() && rail.dataset.collapsed === 'true') rail.dataset.open = 'true'; });
rail.addEventListener('focusout', function () { if (!narrow() && rail.dataset.collapsed === 'true') rail.dataset.open = 'false'; });
window.addEventListener('resize', function () { applyRail(!narrow()); });
applyRail(!narrow());

renderTabs();
`;
}

export interface RenderShellOptions {
  routeId?: string;
}

/** 渲染唯一 Kaiwu 应用文档：五区 Shell + 当前路由页面 + Bottom 状态；页面内不重复全局壳。 */
export function renderShellDocument(ctx: AppContext, options: RenderShellOptions = {}): string {
  const registry = appRegistry();
  const requested = options.routeId;
  const routeId = requested && registry.routes.has(requested) ? requested : defaultRouteId();
  const page = renderRoute(ctx, routeId);
  const workspaceName = ctx.workspace?.name ?? '未打开工作区';
  const projectCount = (ctx.workspace?.members ?? []).filter((member) => member.kind === 'project').length;
  const boot = JSON.stringify({ route: routeId, title: page.title }).replace(/</g, '\\u003c');
  const stylesheets = ASSET_STYLESHEETS.map((href) => `<link rel="stylesheet" href="${href}">`).join('\n');

  return `<!doctype html>
<html lang="zh-CN" data-theme="cockpit">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kaiwu · ${esc(page.title)}</title>
${stylesheets}
<style>${appCss()}</style>
</head>
<body>
<a class="kw-sr-only" href="#main-content">跳到主内容</a>
<div class="kw-shell" id="shell">
  <div class="kw-topbar-band kw-panel">
    <div class="kw-row kw-topbar" role="banner">
      <div class="kw-topbar-window-controls"></div>
      <div class="kw-topbar-lead">
        <button type="button" class="kw-btn is-md is-ghost is-icon-only kw-topbar-toggle" id="rail-toggle" aria-label="切换主导航" aria-expanded="true">☰</button>
      </div>
      <div class="kw-top-center">
        <span class="kw-status">
          <span class="kw-status-item is-strong">开物 Kaiwu</span>
          <span class="kw-status-sep" aria-hidden="true"></span>
          <span class="kw-status-item">工作区 <span class="kw-status-value">${esc(workspaceName)}</span></span>
          <span class="kw-status-sep" aria-hidden="true"></span>
          <span class="kw-status-item">项目 <span class="kw-status-value">${projectCount}</span></span>
        </span>
      </div>
      <div class="kw-topbar-actions">
        <button class="kw-btn is-md is-ghost" type="button" id="theme-btn" aria-pressed="false">深色</button>
        <span class="kw-account-avatar is-initial" title="本地用户">本</span>
      </div>
    </div>
  </div>

  <div class="kw-body">
    <div class="kw-rail-space" id="rail-space" style="width:var(--kw-c-rail-width)"></div>
    <nav class="kw-rail kw-panel" id="rail" data-collapsed="false" aria-label="主导航">
      <div class="kw-rail-head kw-row">
        <span class="kw-project-mark" aria-hidden="true">▦</span>
        <span class="kw-rail-title">开物 · 本地</span>
        <button type="button" class="kw-btn is-sm is-ghost is-icon-only kw-rail-close" id="rail-close" aria-label="隐藏侧栏">×</button>
      </div>
      <div class="kw-rail-scroll">
        <div class="kw-nav" id="nav-main">${renderNavButtons(ctx, 'rail', routeId)}</div>
      </div>
      <div class="kw-rail-foot">
        <div class="kw-account-bar kw-row" id="nav-footer">${renderNavButtons(ctx, 'rail-footer', routeId)}</div>
      </div>
    </nav>

    <div class="kw-main-col">
      <div class="kw-tabs kw-panel">
        <div class="kw-tabbar kw-row">
          <div class="kw-tabstrip" id="tabs" role="tablist" aria-label="打开的视图"></div>
        </div>
      </div>
      <main class="kw-center kw-panel" id="main-content" tabindex="-1" role="main">
        <div id="page">${page.html}</div>
      </main>
    </div>
  </div>

  <div class="kw-bottom-wrap kw-panel">
    <div class="kw-row">
      <span class="kw-status" id="bottom" role="contentinfo" aria-label="全局状态">${renderBottom(ctx)}</span>
    </div>
  </div>

  <div class="kw-right" id="overlay" hidden>
    <aside class="kw-right-panel" role="dialog" aria-modal="false" aria-labelledby="overlay-title">
      <div class="kw-right-head">
        <h2 class="kw-right-title" id="overlay-title">详情</h2>
        <button class="kw-btn is-sm is-ghost is-icon-only" type="button" id="overlay-close" aria-label="关闭">×</button>
      </div>
      <div class="kw-right-body" id="overlay-body"></div>
    </aside>
  </div>
</div>
<script>window.__KAIWU_BOOT__ = ${boot};</script>
<script type="module">${clientScript()}</script>
</body>
</html>`;
}