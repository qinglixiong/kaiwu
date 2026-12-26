/** 统一应用骨架渲染（第二层）：唯一 Shell 文档，五区结构与模块内容全部由注册表装配。 */
import { esc } from './html.ts';
import { appRegistry, bottomStatus, defaultRouteId, railNavItems, renderRoute } from './registry.ts';
import type { AppContext } from './types.ts';

const ICONS: Record<string, string> = { home: '▦', plus: '＋', layers: '▤', folder: '▣', box: '◫' };
const LEVEL_GLYPH: Record<string, string> = { normal: '●', attention: '◐', warning: '▲', critical: '✖' };

function renderNavButtons(ctx: AppContext, placement: 'rail' | 'rail-footer', activeRoute: string): string {
  return railNavItems(ctx, placement).map((item) => {
    const current = item.routeId === activeRoute ? ' aria-current="page"' : '';
    return `<button class="kw-nav-item" type="button" data-nav="${esc(item.id)}" data-route="${esc(item.routeId)}"${current}><span class="kw-ico" aria-hidden="true">${ICONS[item.iconId] ?? '•'}</span>${esc(item.labelKey)}</button>`;
  }).join('');
}

function renderBottom(ctx: AppContext): string {
  const summary = bottomStatus(ctx);
  return summary.items.map((item) => `<span class="kw-status" data-level="${item.level}" data-stale="${item.stale}" title="${esc(item.detail)}" aria-label="${esc(`${item.label}：${item.detail}`)}"><span class="kw-status-glyph" aria-hidden="true">${LEVEL_GLYPH[item.level] ?? '●'}</span>${esc(item.label)}</span>`).join('');
}

function appCss(): string {
  return `
html,body{height:100%;margin:0}
body{background:var(--color-bg-canvas);color:var(--color-text-primary);font:var(--text-body)}
[data-theme="dark"]{--color-bg-canvas:var(--color-neutral-900);--color-bg-surface:var(--color-neutral-800);--color-bg-raised:var(--color-neutral-700);--color-bg-sunken:var(--color-neutral-900);--color-bg-hover:var(--color-neutral-700);--color-bg-selected:var(--color-blue-900);--color-bg-mask:rgba(0,0,0,.55);--color-text-primary:var(--color-neutral-0);--color-text-secondary:var(--color-neutral-300);--color-text-tertiary:var(--color-neutral-300);--color-border-hairline:var(--color-neutral-700);--color-border-light:var(--color-neutral-700);--color-border-focus:var(--color-blue-300);--color-brand-bg-soft:var(--color-blue-900);--color-brand-text:var(--color-blue-300);--color-warning-bg-soft:var(--color-amber-900);--color-warning-text:var(--color-amber-300);--color-danger-bg-soft:var(--color-red-900);--color-danger-text:var(--color-red-300);--color-success-bg-soft:var(--color-green-900);--color-success-text:var(--color-green-300)}
.topbar,.tabstrip,.rail,.bottom{font-size:12px}
.kw-brand{font-weight:700;color:var(--color-brand-text);white-space:nowrap}
.kw-ctx{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--color-text-secondary)}
.kw-ctx strong{color:var(--color-text-primary);font-weight:600}
.kw-tb{font:inherit;color:inherit;background:transparent;border:1px solid transparent;border-radius:var(--radius-control);cursor:pointer;padding:2px var(--space-8);white-space:nowrap}
.kw-tb:hover{background:var(--color-bg-hover)}
.kw-tb[aria-pressed="true"]{background:var(--color-bg-selected);color:var(--color-brand-text)}
.kw-nav-item{display:flex;align-items:center;gap:var(--space-8);width:100%;font:inherit;color:inherit;background:transparent;border:1px solid transparent;border-radius:var(--radius-control);cursor:pointer;padding:var(--space-6) var(--space-8);text-align:left}
.kw-nav-item:hover{background:var(--color-bg-hover)}
.kw-nav-item[aria-current="page"]{background:var(--color-brand-bg-soft);color:var(--color-brand-text);font-weight:600}
.kw-ico{width:16px;text-align:center}
.rail{display:flex;flex-direction:column}
.kw-nav-footer{margin-top:auto;padding-top:var(--space-8);border-top:1px solid var(--color-border-hairline)}
.kw-tabs{display:flex;gap:var(--sh-gutter);overflow-x:auto;flex:1;min-width:0}
.kw-tab{display:inline-flex;align-items:center;gap:var(--space-6);padding:2px var(--space-8);white-space:nowrap;border:1px solid var(--color-border-hairline);border-radius:var(--radius-control);cursor:pointer}
.kw-tab[aria-selected="true"]{background:var(--color-bg-selected);color:var(--color-brand-text);border-color:var(--color-border-focus)}
.kw-tab-close{font:inherit;background:transparent;border:0;cursor:pointer;color:inherit;padding:0 2px}
.kw-note{font-size:11px;color:var(--color-text-tertiary)}
.content{background:var(--color-bg-canvas)}
.kw-page-head{display:flex;align-items:center;gap:var(--space-12);margin-bottom:var(--space-12)}
.kw-page-head h1{margin:0;font:var(--text-heading)}
.kw-sub{color:var(--color-text-secondary);font-size:12px}
.kw-actions{margin-left:auto;display:flex;gap:var(--space-8)}
.kw-btn{font:var(--text-control);font-size:13px;padding:4px var(--space-12);border-radius:var(--radius-control);border:1px solid var(--color-border-hairline);background:var(--color-bg-surface);color:var(--color-text-primary);cursor:pointer;text-decoration:none;display:inline-block}
.kw-btn.primary,.kw-btn--primary{background:var(--color-brand-bg);border-color:var(--color-brand-bg);color:var(--color-brand-text-on)}
.kw-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:var(--space-12)}
.kw-card{background:var(--color-bg-surface);border:1px solid var(--color-border-hairline);border-radius:var(--radius-surface);padding:var(--space-12)}
.kw-card h2{margin:0 0 var(--space-6);font:var(--text-title);font-size:14px}
.kw-muted{color:var(--color-text-secondary);font-size:12px}
.kw-section-title{margin:var(--space-16) 0 var(--space-8);font:var(--text-title);font-size:13px}
.kw-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:var(--space-6)}
.kw-list li{display:flex;align-items:center;flex-wrap:wrap;gap:var(--space-8);padding:var(--space-8);background:var(--color-bg-surface);border:1px solid var(--color-border-hairline);border-radius:var(--radius-control)}
.kw-list li strong{white-space:nowrap}
.kw-meta{margin-left:auto;color:var(--color-text-secondary);font-size:12px;white-space:nowrap}
.kw-badge{font-size:11px;padding:0 var(--space-6);border-radius:var(--radius-pill);background:var(--color-bg-sunken);color:var(--color-text-secondary);border:1px solid var(--color-border-hairline);white-space:nowrap}
.kw-badge--ok{background:var(--color-success-bg-soft);color:var(--color-success-text)}
.kw-badge--warn{background:var(--color-warning-bg-soft);color:var(--color-warning-text)}
.kw-badge--danger{background:var(--color-danger-bg-soft);color:var(--color-danger-text)}
.kw-empty{padding:var(--space-24);text-align:center;color:var(--color-text-secondary);border:1px dashed var(--color-border-hairline);border-radius:var(--radius-surface)}
.kw-notice{margin-top:var(--space-12);padding:var(--space-8) var(--space-12);border:1px solid var(--color-border-hairline);border-radius:var(--radius-control);background:var(--color-bg-surface);color:var(--color-text-secondary);font-size:12px}
.kw-code{margin:var(--space-6) 0;padding:var(--space-8);background:var(--color-bg-sunken);border-radius:var(--radius-control);font:var(--text-code);overflow:auto}
.kw-table{width:100%;border-collapse:collapse;background:var(--color-bg-surface);border:1px solid var(--color-border-hairline);font-size:12px}
.kw-table th,.kw-table td{text-align:left;padding:var(--space-6) var(--space-8);border-bottom:1px solid var(--color-border-hairline);vertical-align:top}
.kw-table th{color:var(--color-text-secondary);font-weight:600;white-space:nowrap}
.kw-dl{display:grid;grid-template-columns:max-content 1fr;gap:var(--space-6) var(--space-12);margin:0;font-size:12px}
.kw-dl dt{color:var(--color-text-secondary)}
.kw-dl dd{margin:0;word-break:break-all}
.kw-status{display:inline-flex;align-items:center;gap:var(--space-4);padding:0 var(--space-6);height:22px;white-space:nowrap}
.kw-status[data-level="normal"] .kw-status-glyph{color:var(--color-success-text)}
.kw-status[data-level="attention"] .kw-status-glyph{color:var(--color-info-text)}
.kw-status[data-level="warning"] .kw-status-glyph{color:var(--color-warning-text)}
.kw-status[data-level="critical"] .kw-status-glyph{color:var(--color-danger-text)}
.kw-status[data-stale="true"]{font-style:italic;opacity:.9}
.right-overlay[hidden]{display:none}
.right-overlay{padding:var(--space-12);display:flex;flex-direction:column;gap:var(--space-8);box-shadow:0 8px 24px rgba(0,0,0,.12)}
.kw-overlay-head{display:flex;align-items:center;gap:var(--space-8)}
.kw-overlay-head h2{margin:0;font:var(--text-title);font-size:14px}
.kw-overlay-head .kw-btn{margin-left:auto}
.kw-rail-backdrop{position:fixed;inset:0;background:var(--color-bg-mask);z-index:25;display:none}
.kw-rail-backdrop.is-open{display:block}
@media (min-width:769px){.only-narrow{display:none}}
@media (max-width:768px){
  .topbar{overflow-x:auto}.kw-ctx{display:none}.kw-note{display:none}
  .kw-page-head{flex-wrap:wrap}.kw-actions{margin-left:0;width:100%;flex-wrap:wrap}
  .kw-grid{grid-template-columns:1fr}.content{overflow-x:hidden}
  .bottom{overflow-x:auto;white-space:nowrap}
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
  if (state.tabs.length === 0) { el.textContent = '没有打开的视图'; return; }
  state.tabs.forEach(function (t) {
    const tab = document.createElement('div');
    tab.className = 'kw-tab';
    tab.setAttribute('role', 'tab');
    tab.setAttribute('tabindex', t.id === state.activeId ? '0' : '-1');
    tab.setAttribute('aria-selected', String(t.id === state.activeId));
    tab.dataset.tab = t.id;
    const label = document.createElement('span');
    label.textContent = t.title;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'kw-tab-close';
    close.setAttribute('aria-label', '关闭 ' + t.title);
    close.textContent = '×';
    close.addEventListener('click', function (e) { e.stopPropagation(); closeTab(t.id); });
    tab.appendChild(label);
    tab.appendChild(close);
    tab.addEventListener('click', function () { activateTab(t.id); });
    el.appendChild(tab);
  });
}

function syncNav(route) {
  document.querySelectorAll('.kw-nav-item').forEach(function (btn) {
    if (btn.dataset.route === route) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
}

async function loadPage(route) {
  const res = await fetch('/api/page?route=' + encodeURIComponent(route));
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || '页面加载失败');
  $('#page').innerHTML = data.html;
  document.title = 'Kaiwu · ' + data.title;
  syncNav(route);
  return data;
}

async function navigate(route, opts) {
  opts = opts || {};
  let data;
  try { data = await loadPage(route); }
  catch (err) { $('#page').innerHTML = '<div class="kw-empty"><p>' + String(err.message || err) + '</p></div>'; return; }
  const id = 'local::' + route;
  let tab = state.tabs.find(function (t) { return t.id === id; });
  if (!tab) { tab = { id: id, viewId: route, title: data.title }; state.tabs.push(tab); }
  tab.title = data.title;
  state.activeId = id;
  renderTabs();
  if (opts.hash !== false) history.replaceState(null, '', '#/' + route);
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
  el.setAttribute('aria-modal', 'false');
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
  const nav = e.target.closest('.kw-nav-item');
  if (nav) { navigate(nav.dataset.route); return; }
  const trigger = e.target.closest('[data-overlay-kind]');
  if (trigger) { openOverlay(trigger.dataset.overlayKind, trigger.dataset.resourceId, trigger); }
});
$('#overlay-close').addEventListener('click', function () { closeOverlay('button'); });
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && !$('#overlay').hidden) { e.preventDefault(); closeOverlay('escape'); }
});
window.addEventListener('hashchange', function () {
  const route = location.hash.replace(/^#\\//, '');
  if (route && route !== (state.tabs.find(function (t) { return t.id === state.activeId; }) || {}).viewId) navigate(route, { hash: false });
});

const themeBtn = $('#theme-btn');
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeBtn.textContent = theme === 'dark' ? '浅色' : '深色';
  themeBtn.setAttribute('aria-pressed', String(theme === 'dark'));
}
let savedTheme = 'light';
try { savedTheme = localStorage.getItem('kaiwu.theme') || 'light'; } catch (err) {}
applyTheme(savedTheme);
themeBtn.addEventListener('click', function () {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  try { localStorage.setItem('kaiwu.theme', next); } catch (err) {}
});

const shell = $('#shell');
const railBackdrop = $('#rail-backdrop');
const railToggle = $('#rail-toggle');
function setRail(mode) {
  shell.dataset.rail = mode;
  const narrow = window.matchMedia('(max-width: 768px)').matches;
  railBackdrop.classList.toggle('is-open', narrow && mode === 'expanded');
  railToggle.setAttribute('aria-expanded', String(mode === 'expanded'));
}
railToggle.addEventListener('click', function () { setRail(shell.dataset.rail === 'expanded' ? 'collapsed' : 'expanded'); });
railBackdrop.addEventListener('click', function () { setRail('collapsed'); });
window.addEventListener('resize', function () { setRail(shell.dataset.rail); });
if (window.matchMedia('(max-width: 768px)').matches) setRail('collapsed');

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

  return `<!doctype html>
<html lang="zh-CN" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kaiwu · ${esc(page.title)}</title>
<link rel="stylesheet" href="/assets/tokens.css">
<link rel="stylesheet" href="/assets/look.css">
<style>${appCss()}</style>
</head>
<body>
<a class="hs-skip" href="#main-content">跳到主内容</a>
<div class="shell hs-shell" id="shell" data-rail="expanded">
  <header class="topbar" role="banner">
    <button class="kw-tb only-narrow" id="rail-toggle" type="button" aria-label="切换主导航" aria-expanded="true">☰</button>
    <span class="kw-brand">开物 Kaiwu</span>
    <span class="kw-ctx">工作区 <strong>${esc(workspaceName)}</strong> · ${projectCount} 个项目</span>
    <button class="kw-tb" type="button" id="theme-btn" aria-pressed="false">深色</button>
    <span class="kw-tb" title="Local 模式无需登录">本地用户</span>
  </header>
  <div class="tabstrip" role="tablist" aria-label="打开的视图">
    <div class="kw-tabs" id="tabs"></div>
    <span class="kw-note">Local</span>
  </div>
  <nav class="rail" id="rail" aria-label="主导航">
    <div id="nav-main">${renderNavButtons(ctx, 'rail', routeId)}</div>
    <div class="kw-nav-footer" id="nav-footer">${renderNavButtons(ctx, 'rail-footer', routeId)}</div>
  </nav>
  <main class="content" id="main-content" tabindex="-1" role="main">
    <div id="page">${page.html}</div>
  </main>
  <footer class="bottom" id="bottom" role="contentinfo" aria-label="全局状态">${renderBottom(ctx)}</footer>
  <aside class="right-overlay" id="overlay" role="dialog" aria-modal="false" aria-labelledby="overlay-title" hidden>
    <div class="kw-overlay-head">
      <h2 id="overlay-title">详情</h2>
      <button class="kw-btn" type="button" id="overlay-close">关闭</button>
    </div>
    <div id="overlay-body"></div>
  </aside>
</div>
<div class="kw-rail-backdrop" id="rail-backdrop"></div>
<script>window.__KAIWU_BOOT__ = ${boot};</script>
<script type="module">${clientScript()}</script>
</body>
</html>`;
}
