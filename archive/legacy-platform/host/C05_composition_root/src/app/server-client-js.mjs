// C05 应用宿主 · 浏览器端壳交互脚本（由 server.mjs 拆分；作为 /assets/app.js 原样下发，勿在模板内引入构建依赖）
// 壳框架客户端行为（选择器/存储键/CSS 变量/行为常量）单一事实源已收拢到 A10 console 壳适配器：
//   platform/design-system/A10_design_system/shells/console/src/client-adapter.mjs
// 本文件只负责加载 A10 壳脚本并注入宿主壳自身能力（页签条、帮助锚点）；旧无头页面套件（表格/弹窗/详情页签/
// 组件搜索/项目切换/行内归档等）已由 A08 标准组件水合层（hydrateStandard）接管，此处不再保留重复处理器。
import { CONSOLE_SHELL_CONSTANTS, buildConsoleShellClientScript } from '../../../../design-system/A10_design_system/shells/console/src/client-adapter.mjs';
import { RETIEHE_SHELL_CONSTANTS, buildRetieheShellClientScript } from '../../../../design-system/A10_design_system/shells/retiehe/src/client-adapter.mjs';
import { COOLADMIN_SHELL_CONSTANTS, buildCooladminShellClientScript } from '../../../../design-system/A10_design_system/shells/cooladmin/src/client-adapter.mjs';
import { buildShellBootScript } from '../../../../design-system/A10_design_system/shells/shared/partial-navigation.mjs';

const consoleShellClientScript = buildConsoleShellClientScript();
const retieheShellClientScript = buildRetieheShellClientScript();
const cooladminShellClientScript = buildCooladminShellClientScript();

/* 首帧前置启动脚本：在任何 CSS/正文绘制前恢复主题、密度、动效偏好与 console 左栏宽度，消除切页 FOUC/CLS。 */
export const BOOT_JS = buildShellBootScript({
  themeKey: CONSOLE_SHELL_CONSTANTS.storageKeys.theme,
  densityKey: CONSOLE_SHELL_CONSTANTS.storageKeys.density,
  railKey: CONSOLE_SHELL_CONSTANTS.storageKeys.rail,
  railVar: CONSOLE_SHELL_CONSTANTS.cssVars.railBootstrapWidth,
  railExpanded: CONSOLE_SHELL_CONSTANTS.railWidthExpanded,
  railCollapsed: CONSOLE_SHELL_CONSTANTS.railWidthCollapsed,
  mobileBreakpoint: CONSOLE_SHELL_CONSTANTS.mobileBreakpoint,
});

/*
 * 设置中心（宿主级共享组件）浏览器行为：三壳同一份脚本，钩子全部是中性 data-settings-* / data-theme-mode。
 * 菜单「设置」→ 标准 Dialog 由 A08 统一浮层引擎打开（门户/滚动锁/背景 inert/焦点陷阱/Esc/遮罩点击均归引擎）；
 * 左侧分类列表（role=tab）切换右侧面板（role=tabpanel，方向键/Home/End 可切换并移焦）；深浅色三态写本机 localStorage（hs.theme）。
 */
const settingsCenterClientScript = `(function () {
  var THEME_KEY = 'hs.theme';
  var DENSITY_KEY = 'hs.density';
  function dialogEl() { return document.getElementById('settings-dialog'); }
  function isOpen() { var d = dialogEl(); return !!(d && !d.hidden && d.getAttribute('data-state') !== 'closed'); }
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
  function openSettingsForTab(targetTab) {
    var dialog = dialogEl(); if (!dialog) return;
    if (isOpen()) { if (targetTab) selectTab(targetTab); return; }
    if (targetTab && dialog.querySelector('[data-settings-tab="' + targetTab + '"]')) selectTab(targetTab);
    var trigger = document.querySelector('[data-settings-action="open"]');
    var api = window.__kaiwuOverlay;
    if (api && api.openById) {
      api.openById('settings-dialog', trigger, { kind: 'modal', opener: trigger });
      var active = dialog.querySelector('[data-settings-tab][aria-selected="true"]');
      if (active) revealTab(active);
    } else if (trigger) {
      trigger.click();
    }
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
    var tab = e.target.closest ? e.target.closest('[data-settings-tab]') : null;
    if (tab) { selectTab(tab.getAttribute('data-settings-tab')); return; }
    var tm = e.target.closest ? e.target.closest('[data-theme-mode]') : null;
    if (tm) { applyThemeMode(tm.getAttribute('data-theme-mode')); return; }
    var dm = e.target.closest ? e.target.closest('[data-density-mode]') : null;
    if (dm) { applyDensityMode(dm.getAttribute('data-density-mode')); return; }
  });
  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key === ',') { e.preventDefault(); openSettingsForTab(null); return; }
    if (!isOpen()) return;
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
    }
  });
  document.addEventListener('overlay:opened', function (e) {
    if (e.target !== dialogEl()) return;
    var active = dialogEl() && dialogEl().querySelector('[data-settings-tab][aria-selected="true"]');
    if (active) revealTab(active);
  });
  document.addEventListener('overlay:closed', function (e) {
    if (e.target !== dialogEl()) return;
    clearSettingsParam();
  });
  syncThemeModes();
  syncDensityModes();
  function bootRequested() {
    try {
      var requested = new URLSearchParams(window.location.search).get('settings');
      if (!requested) return;
      openSettingsForTab(requested === '1' ? 'account' : requested);
    } catch (err) { /* URL 解析不可用时忽略，不阻塞主流程 */ }
  }
  if (document.readyState === 'complete') setTimeout(bootRequested, 0);
  else window.addEventListener('load', function () { setTimeout(bootRequested, 0); });
})();`;

export const CLIENT_JS = `// 应用壳交互：壳框架行为由 A10 console/cooladmin/retiehe 适配器注入；本层保留宿主级能力（设置中心、页签条、帮助锚点），标准组件组合行为由 A08 水合层接管。
${consoleShellClientScript}
${retieheShellClientScript}
${cooladminShellClientScript}
${settingsCenterClientScript}
(function () {
  var strip = null, storeKey = '', pHref = '', pTitle = '', pIcon = '#icon-home', tabList = [], curHref = '';
  function normHref(h) {
    try { var u = new URL(h, window.location.href); return u.pathname + u.search; } catch (err) { return String(h || ''); }
  }
  function currentHref() { return normHref(window.location.href); }
  function persist() { try { sessionStorage.setItem(storeKey, JSON.stringify(tabList)); } catch (err) { /* 降级：存储不可用时忽略 */ } }
  function tabSvg(href) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'hs-shell-icon'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('data-size', 'sm'); svg.setAttribute('aria-hidden', 'true');
    var use = document.createElementNS('http://www.w3.org/2000/svg', 'use'); use.setAttribute('href', href || pIcon); svg.appendChild(use); return svg;
  }
  function go(href) {
    var target = normHref(href);
    if (typeof window.__kaiwuPartialNavigate === 'function') window.__kaiwuPartialNavigate(target, true);
    else window.location.href = target;
  }
  function findTabEl(href) {
    if (!strip) return null;
    var tabs = strip.querySelectorAll('.hs-tab');
    for (var i = 0; i < tabs.length; i++) {
      var a = tabs[i].querySelector('.hs-tab-main');
      if (a && normHref(a.getAttribute('href')) === href) return tabs[i];
    }
    return null;
  }
  function setActiveDom(href) {
    if (!strip) return null;
    var active = null;
    var tabs = strip.querySelectorAll('.hs-tab');
    for (var i = 0; i < tabs.length; i++) {
      var a = tabs[i].querySelector('.hs-tab-main');
      var on = !!(a && normHref(a.getAttribute('href')) === href);
      tabs[i].classList.toggle('is-active', on);
      if (a) { if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
      if (on) active = tabs[i];
    }
    if (active && active.scrollIntoView && strip.parentElement && strip.scrollWidth > strip.clientWidth + 1) {
      try { active.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (err) { /* 滚动增强失败忽略 */ }
    }
    return active;
  }
  function topTabEl() {
    var d = document.createElement('div'); d.className = 'hs-tab'; d.title = pTitle; d.setAttribute('data-tab-pinned', '1');
    var a = document.createElement('a'); a.className = 'hs-tab-main'; a.href = pHref;
    a.appendChild(tabSvg(pIcon)); var sp = document.createElement('span'); sp.className = 'hs-tab-name'; sp.textContent = pTitle.replace(/（固定，不可关闭）/, ''); a.appendChild(sp); d.appendChild(a); return d;
  }
  function normalTabEl(t) {
    var d = document.createElement('div'); d.className = 'hs-tab'; d.title = t.title; d.setAttribute('data-tab-href', t.href);
    var a = document.createElement('a'); a.className = 'hs-tab-main'; a.href = t.href;
    a.appendChild(tabSvg(t.icon || pIcon)); var sp = document.createElement('span'); sp.className = 'hs-tab-name'; sp.textContent = t.title; a.appendChild(sp); d.appendChild(a);
    var x = document.createElement('button'); x.type = 'button'; x.className = 'hs-btn is-ghost is-sm is-icon-only hs-tab-close'; x.title = '关闭 ' + t.title; x.setAttribute('aria-label', '关闭 ' + t.title);
    x.appendChild(tabSvg('#icon-close'));
    x.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); closeTab(t.href); });
    d.appendChild(x); return d;
  }
  function closeTab(href) {
    tabList = tabList.filter(function (o) { return o.href !== href; });
    persist();
    var el = findTabEl(href);
    if (el && href !== pHref) el.remove();
    if (href === curHref) go(tabList.length ? tabList[tabList.length - 1].href : pHref);
    else setActiveDom(curHref);
  }
  function renderInitial() {
    strip.innerHTML = ''; strip.appendChild(topTabEl());
    tabList.forEach(function (t) { strip.appendChild(normalTabEl(t)); });
    setActiveDom(curHref);
  }
  function syncTabs(detail) {
    if (!strip) initTabs();
    if (!strip) return;
    detail = detail || {};
    var href = normHref(detail.url || currentHref());
    var title = detail.title || document.title || '';
    var icon = detail.icon || pIcon;
    curHref = href;
    if (href !== pHref) {
      var found = tabList.find(function (t) { return t.href === href; });
      if (found) { found.title = title || found.title; found.icon = icon || found.icon; }
      else tabList.push({ href: href, title: title || href, icon: icon || pIcon });
      if (tabList.length > 7) tabList = tabList.slice(-7);
    }
    persist();
    var existing = findTabEl(href);
    if (!existing) {
      if (href === pHref) existing = topTabEl(); else existing = normalTabEl({ href: href, title: title || href, icon: icon || pIcon });
      strip.appendChild(existing);
    } else {
      var nameEl = existing.querySelector('.hs-tab-name'); if (nameEl && title) nameEl.textContent = title;
      var useEl = existing.querySelector('use'); if (useEl && icon) useEl.setAttribute('href', icon);
    }
    var keep = {};
    keep[pHref] = true; tabList.forEach(function (t) { keep[t.href] = true; });
    Array.prototype.slice.call(strip.querySelectorAll('.hs-tab')).forEach(function (el) {
      var a = el.querySelector('.hs-tab-main'); var h = a ? normHref(a.getAttribute('href')) : '';
      if (h && !keep[h]) el.remove();
    });
    setActiveDom(href);
  }
  function initTabs() {
    if (strip && strip.__kaiwuTabsReady) return;
    strip = document.querySelector('.hs-tabstrip'); if (!strip) return;
    storeKey = 'kaiwu_tabs_' + (strip.getAttribute('data-tab-store') || 'default');
    pHref = normHref(strip.getAttribute('data-tab-pinned-href') || '/');
    pTitle = strip.getAttribute('data-tab-pinned-title') || '首页';
    pIcon = strip.getAttribute('data-tab-pinned-icon') || '#icon-home';
    curHref = currentHref();
    var curTab = strip.querySelector('.hs-tab.is-active');
    var curName = curTab && curTab.querySelector('.hs-tab-name') ? curTab.querySelector('.hs-tab-name').textContent : (document.title || '');
    var curUse = curTab && curTab.querySelector('use');
    var curIcon = curUse ? (curUse.getAttribute('href') || curUse.getAttribute('xlink:href') || pIcon) : pIcon;
    try { tabList = JSON.parse(sessionStorage.getItem(storeKey) || '[]'); } catch (err) { tabList = []; }
    if (!Array.isArray(tabList)) tabList = [];
    tabList = tabList.filter(function (t) { return t && t.href; }).map(function (t) { return { href: normHref(t.href), title: t.title || t.href, icon: t.icon || pIcon }; }).filter(function (t) { return t.href !== pHref; });
    if (curHref !== pHref) {
      var found = tabList.find(function (t) { return t.href === curHref; });
      if (found) { found.title = curName || found.title; found.icon = curIcon || found.icon; }
      else tabList.push({ href: curHref, title: curName || document.title || curHref, icon: curIcon });
    }
    tabList = tabList.slice(-7);
    persist();
    renderInitial();
    strip.__kaiwuTabsReady = true;
    var all = document.querySelector('[data-tab-close-all]');
    if (all && !all.__bound) {
      all.__bound = true; all.addEventListener('click', function () {
        tabList = []; persist();
        Array.prototype.slice.call(strip.querySelectorAll('.hs-tab')).forEach(function (el) { if (el.getAttribute('data-tab-pinned') !== '1') el.remove(); });
        if (curHref !== pHref) go(pHref); else setActiveDom(curHref);
      });
    }
  }
  window.__kaiwuTabsSync = syncTabs;
  window.addEventListener('kaiwu:navigate', function (ev) { syncTabs(ev && ev.detail ? ev.detail : null); });

  function markHelpAnchors() {
    var id = decodeURIComponent(location.hash.replace(/^#/, ''));
    var links = Array.prototype.slice.call(document.querySelectorAll('a[data-help-anchor]'));
    if (!links.length) return;
    links.forEach(function (a) {
      var on = !!id && a.getAttribute('data-help-anchor') === id;
      a.classList.toggle('is-active', on);
      if (on) { var el = document.getElementById(id); if (el) el.scrollIntoView({ block: 'start' }); }
    });
  }
  function initHelpAnchors(root) {
    root = root || document;
    var links = Array.prototype.slice.call(root.querySelectorAll('a[data-help-anchor]'));
    if (links.length) links.forEach(function (a) { if (!a.__anchorBound) { a.__anchorBound = true; a.addEventListener('click', function () { setTimeout(markHelpAnchors, 30); }); } });
    if (!window.__kaiwuHelpHashBound) { window.__kaiwuHelpHashBound = true; window.addEventListener('hashchange', markHelpAnchors); }
    markHelpAnchors();
  }

  /* 浏览器水合（A08 hydrateStandard）：标准组件组合行为交给水合层；局部导航只处理新内容区。 */
  function initPage(root) {
    initTabs();
    initHelpAnchors(root || document);
    if (window.__standardHydrate) window.__standardHydrate(root || document);
  }
  window.__kaiwuInitPage = initPage;
  function bootPage() {
    try { initPage(document); } catch (err) { /* 降级：初始化不可用时忽略，不阻塞主流程 */ }
  }
  if (document.readyState === 'loading' && !document.querySelector('.hs-tabstrip, .rt-shell, .ca-layout')) document.addEventListener('DOMContentLoaded', bootPage);
  else bootPage();
})();
`;
