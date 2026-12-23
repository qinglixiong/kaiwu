// C05 应用宿主 · 浏览器端壳交互脚本（由 server.mjs 拆分；作为 /assets/app.js 原样下发，勿在模板内引入构建依赖）
// 壳框架客户端行为（选择器/存储键/CSS 变量/行为常量）单一事实源已收拢到 A10 console 壳适配器：
//   platform/design-system/A10_design_system/shells/console/src/client-adapter.mjs
// 本文件只负责加载 A10 壳脚本并注入宿主壳自身能力（页签条、帮助锚点）；旧无头页面套件（表格/弹窗/详情页签/
// 组件搜索/项目切换/行内归档等）已由 A08 标准组件水合层（hydrateStandard）接管，此处不再保留重复处理器。
import { buildConsoleShellClientScript } from '../../../../design-system/A10_design_system/shells/console/src/client-adapter.mjs';
import { buildRetieheShellClientScript } from '../../../../design-system/A10_design_system/shells/retiehe/src/client-adapter.mjs';
import { buildCooladminShellClientScript } from '../../../../design-system/A10_design_system/shells/cooladmin/src/client-adapter.mjs';

const consoleShellClientScript = buildConsoleShellClientScript();
const retieheShellClientScript = buildRetieheShellClientScript();
const cooladminShellClientScript = buildCooladminShellClientScript();

/*
 * 设置中心（宿主级共享组件）浏览器行为：三壳同一份脚本，钩子全部是中性 data-settings-* / data-theme-mode。
 * 菜单「设置」→ 打开模态框；遮罩/关闭/Esc → 关闭并归还焦点；Tab 在框内圈闭；
 * 左侧分类列表（role=tab）切换右侧面板（role=tabpanel，方向键/Home/End 可切换并移焦）；深浅色三态写本机 localStorage（hs.theme）。
 */
const settingsCenterClientScript = `(function () {
  var THEME_KEY = 'hs.theme';
  var DENSITY_KEY = 'hs.density';
  var lastTrigger = null;
  var prevBodyOverflow = '';
  function layerEl() { return document.querySelector('[data-settings-layer]'); }
  function dialogEl() { return document.querySelector('[data-settings-dialog]'); }
  function isOpen() { var l = layerEl(); return !!(l && !l.hidden); }
  function focusables(root) {
    var sel = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
    return Array.prototype.slice.call(root.querySelectorAll(sel)).filter(function (el) { return el.offsetWidth > 0 || el.offsetHeight > 0 || el === document.activeElement; });
  }
  function closePopovers() {
    document.querySelectorAll('details[open]').forEach(function (d) { d.removeAttribute('open'); });
  }
  function lockScroll() {
    if (!document.body) return;
    prevBodyOverflow = document.body.style.overflow || '';
    document.body.style.overflow = 'hidden';
  }
  function unlockScroll() {
    if (!document.body) return;
    document.body.style.overflow = prevBodyOverflow || '';
  }
  function clearSettingsParam() {
    try {
      var u = new URL(window.location.href);
      if (!u.searchParams.has('settings')) return;
      u.searchParams.delete('settings');
      var next = u.pathname + (u.searchParams.toString() ? '?' + u.searchParams.toString() : '') + u.hash;
      window.history.replaceState(null, '', next);
    } catch (err) { /* 历史 API 不可用时忽略，不阻塞主流程 */ }
  }
  function revealTab(tab) {
    if (!tab || !tab.scrollIntoView) return;
    var nav = tab.parentElement;
    if (!nav) return;
    if (nav.scrollWidth > nav.clientWidth + 1) {
      try { tab.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (err) { tab.scrollIntoView(); }
    }
  }
  function openSettings(trigger, targetTab) {
    var layer = layerEl(), dialog = dialogEl(); if (!layer || !dialog || !layer.hidden) return;
    lastTrigger = trigger || lastTrigger;
    closePopovers();
    layer.hidden = false;
    layer.setAttribute('data-open', 'true');
    lockScroll();
    if (targetTab && dialog.querySelector('[data-settings-tab="' + targetTab + '"]')) selectTab(targetTab);
    else {
      var active = dialog.querySelector('[data-settings-tab][aria-selected="true"]');
      if (active) revealTab(active);
    }
    try { dialog.focus(); } catch (err) { /* 焦点不可用时忽略，不阻塞主流程 */ }
  }
  function closeSettings() {
    var layer = layerEl(); if (!layer || layer.hidden) return;
    layer.hidden = true; layer.removeAttribute('data-open');
    unlockScroll();
    clearSettingsParam();
    var back = lastTrigger; lastTrigger = null;
    if (back && back.focus) { try { back.focus(); } catch (err) { /* 焦点不可用时忽略，不阻塞主流程 */ } }
  }
  function selectTab(id) {
    var dialog = dialogEl(); if (!dialog) return;
    var activeTab = null;
    dialog.querySelectorAll('[data-settings-tab]').forEach(function (t) {
      var on = t.getAttribute('data-settings-tab') === id;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.setAttribute('tabindex', on ? '0' : '-1');
      t.classList.toggle('is-active', on);
      if (on) activeTab = t;
    });
    dialog.querySelectorAll('[data-settings-panel]').forEach(function (p) {
      p.hidden = p.getAttribute('data-settings-panel') !== id;
    });
    if (activeTab) revealTab(activeTab);
  }
  function themeMode() {
    var saved = null; try { saved = localStorage.getItem(THEME_KEY); } catch (err) { saved = null; }
    return saved === 'dark' || saved === 'light' ? saved : 'system';
  }
  function syncThemeModes() {
    var mode = themeMode();
    document.querySelectorAll('[data-theme-mode]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-theme-mode') === mode ? 'true' : 'false'); });
  }
  function applyThemeMode(mode) {
    var html = document.documentElement;
    var dark = mode === 'dark' || (mode === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    html.setAttribute('data-theme', dark ? 'dark' : 'light');
    html.style.colorScheme = dark ? 'dark' : 'light';
    try { localStorage.setItem(THEME_KEY, mode === 'system' ? 'system' : mode); } catch (err) { /* 存储不可用时忽略，不阻塞主流程 */ }
    syncThemeModes();
  }
  function densityMode() {
    var saved = null; try { saved = localStorage.getItem(DENSITY_KEY); } catch (err) { saved = null; }
    return saved === 'compact' ? 'compact' : 'comfortable';
  }
  function syncDensityModes() {
    var mode = densityMode();
    document.documentElement.setAttribute('data-density', mode);
    document.querySelectorAll('[data-density-mode]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-density-mode') === mode ? 'true' : 'false'); });
  }
  function applyDensityMode(mode) {
    var next = mode === 'compact' ? 'compact' : 'comfortable';
    try { localStorage.setItem(DENSITY_KEY, next); } catch (err) { /* 存储不可用时忽略，不阻塞主流程 */ }
    syncDensityModes();
  }
  document.addEventListener('click', function (e) {
    var act = e.target.closest ? e.target.closest('[data-settings-action]') : null;
    if (act) {
      var name = act.getAttribute('data-settings-action');
      if (name === 'open') openSettings(act); else if (name === 'close' || name === 'backdrop') closeSettings();
      return;
    }
    var tab = e.target.closest ? e.target.closest('[data-settings-tab]') : null;
    if (tab) { selectTab(tab.getAttribute('data-settings-tab')); return; }
    var tm = e.target.closest ? e.target.closest('[data-theme-mode]') : null;
    if (tm) { applyThemeMode(tm.getAttribute('data-theme-mode')); return; }
    var dm = e.target.closest ? e.target.closest('[data-density-mode]') : null;
    if (dm) { applyDensityMode(dm.getAttribute('data-density-mode')); return; }
  });
  document.addEventListener('keydown', function (e) {
    if (!isOpen()) {
      if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        var trigger = document.querySelector('[data-settings-action="open"]');
        if (layerEl()) { e.preventDefault(); openSettings(trigger); }
      }
      return;
    }
    if (e.key === 'Escape') { closeSettings(); return; }
    var dialog = dialogEl();
    var tab = dialog && e.target && e.target.closest ? e.target.closest('[data-settings-tab]') : null;
    if (tab && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End')) {
      var tabs = Array.prototype.slice.call(dialog.querySelectorAll('[data-settings-tab]'));
      var idx = tabs.indexOf(tab);
      if (idx >= 0 && tabs.length) {
        var forward = e.key === 'ArrowDown' || e.key === 'ArrowRight';
        var next = e.key === 'Home' ? 0 : (e.key === 'End' ? tabs.length - 1 : (idx + (forward ? 1 : -1) + tabs.length) % tabs.length);
        e.preventDefault(); selectTab(tabs[next].getAttribute('data-settings-tab')); tabs[next].focus();
      }
      return;
    }
    if (e.key !== 'Tab') return;
    var f = dialog ? focusables(dialog) : [];
    if (!f.length) { e.preventDefault(); return; }
    var first = f[0], last = f[f.length - 1], cur = document.activeElement;
    if (e.shiftKey && (cur === first || cur === dialog)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
  });
  syncThemeModes();
  syncDensityModes();
  try {
    var requested = new URLSearchParams(window.location.search).get('settings');
    if (requested && layerEl()) openSettings(null, requested === '1' ? 'account' : requested);
  } catch (err) { /* URL 解析不可用时忽略，不阻塞主流程 */ }
})();`;

export const CLIENT_JS = `// 应用壳交互：壳框架行为由 A10 console/cooladmin/retiehe 适配器注入；本层保留宿主级能力（设置中心、页签条、帮助锚点），标准组件组合行为由 A08 水合层接管。
${consoleShellClientScript}
${retieheShellClientScript}
${cooladminShellClientScript}
${settingsCenterClientScript}
(function () {
  function initTabs(){
    var strip = document.querySelector('.hs-tabstrip'); if(!strip) return;
    var key = 'kaiwu_tabs_' + (strip.getAttribute('data-tab-store') || 'default');
    var pHref = strip.getAttribute('data-tab-pinned-href') || '/';
    var pTitle = strip.getAttribute('data-tab-pinned-title') || '首页';
    var pIcon = strip.getAttribute('data-tab-pinned-icon') || '#icon-home';
    var curHref = location.pathname + location.search;
    var curTab = strip.querySelector('.hs-tab.is-active');
    var curName = curTab && curTab.querySelector('.hs-tab-name') ? curTab.querySelector('.hs-tab-name').textContent : (document.title || '');
    var curUse = curTab && curTab.querySelector('use');
    var curIcon = curUse ? (curUse.getAttribute('href') || curUse.getAttribute('xlink:href') || pIcon) : pIcon;
    var list = []; try { list = JSON.parse(sessionStorage.getItem(key) || '[]'); } catch (e) { list = []; }
    if(!Array.isArray(list)) list = [];
    list = list.filter(function(t){ return t && t.href && t.href !== pHref; });
    if(curHref !== pHref){
      var found = list.find(function(t){ return t.href === curHref; });
      if(found){ found.title = curName; found.icon = curIcon; }
      else list.push({ href: curHref, title: curName, icon: curIcon });
    }
    list = list.slice(-7);
    try { sessionStorage.setItem(key, JSON.stringify(list)); } catch (e) { /* 降级：会话/本地存储不可用时忽略，不阻塞主流程 */ }
    function tabSvg(href){
      var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'hs-shell-icon'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('data-size', 'sm'); svg.setAttribute('aria-hidden', 'true');
      var use = document.createElementNS('http://www.w3.org/2000/svg', 'use'); use.setAttribute('href', href); svg.appendChild(use); return svg;
    }
    function topTab(){
      var d = document.createElement('div'); d.className = 'hs-tab' + (curHref === pHref ? ' is-active' : ''); d.title = pTitle;
      var a = document.createElement('a'); a.className = 'hs-tab-main'; a.href = pHref; if(curHref === pHref) a.setAttribute('aria-current', 'page');
      a.appendChild(tabSvg(pIcon)); var sp = document.createElement('span'); sp.className = 'hs-tab-name'; sp.textContent = pTitle.replace(/（固定，不可关闭）/, ''); a.appendChild(sp); d.appendChild(a); return d;
    }
    function normalTab(t){
      var d = document.createElement('div'); d.className = 'hs-tab' + (t.href === curHref ? ' is-active' : ''); d.title = t.title;
      var a = document.createElement('a'); a.className = 'hs-tab-main'; a.href = t.href; if(t.href === curHref) a.setAttribute('aria-current', 'page');
      a.appendChild(tabSvg(t.icon || pIcon)); var sp = document.createElement('span'); sp.className = 'hs-tab-name'; sp.textContent = t.title; a.appendChild(sp);
      var x = document.createElement('button'); x.type = 'button'; x.className = 'hs-btn is-ghost is-sm is-icon-only hs-tab-close'; x.title = '关闭 ' + t.title; x.setAttribute('aria-label', '关闭 ' + t.title);
      x.appendChild(tabSvg('#icon-close'));
      x.addEventListener('click', function(ev){
        ev.preventDefault(); ev.stopPropagation();
        list = list.filter(function(o){ return o.href !== t.href; });
        try { sessionStorage.setItem(key, JSON.stringify(list)); } catch (e) { /* 降级：会话/本地存储不可用时忽略，不阻塞主流程 */ }
        if(t.href === curHref) location.href = list.length ? list[list.length - 1].href : pHref; else render();
      });
      d.appendChild(x); return d;
    }
    function render(){
      strip.innerHTML = ''; strip.appendChild(topTab());
      list.forEach(function(t){ strip.appendChild(normalTab(t)); });
    }
    render();
    var all = document.querySelector('[data-tab-close-all]');
    if(all && !all.__bound){ all.__bound = true; all.addEventListener('click', function(){ list = []; try { sessionStorage.setItem(key, '[]'); } catch (e) { /* 降级：会话/本地存储不可用时忽略，不阻塞主流程 */ } if(curHref !== pHref) location.href = pHref; else render(); }); }
  }

  function initHelpAnchors(){
    var links = Array.prototype.slice.call(document.querySelectorAll('a[data-help-anchor]'));
    if(!links.length) return;
    function mark(){
      var id = decodeURIComponent(location.hash.replace(/^#/, ''));
      if(!id) return;
      links.forEach(function(a){
        var on = a.getAttribute('data-help-anchor') === id;
        a.classList.toggle('is-active', on);
        if(on){ var el = document.getElementById(id); if(el) el.scrollIntoView({block:'start'}); }
      });
    }
    links.forEach(function(a){ a.addEventListener('click', function(){ setTimeout(mark, 30); }); });
    window.addEventListener('hashchange', mark);
    mark();
  }

  /* 浏览器水合（A08 hydrateStandard）：标准组件的组合行为交给水合层，缺失时静默跳过 */
  function initPage(root) {
    initTabs();
    initHelpAnchors();
    if (window.__standardHydrate) window.__standardHydrate(root || document);
  }
  window.__kaiwuInitPage = initPage;
  function bootPage() {
    try { initPage(document); } catch (err) { /* 降级：初始化不可用时忽略，不阻塞主流程 */ }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootPage); else bootPage();
})();
`;
