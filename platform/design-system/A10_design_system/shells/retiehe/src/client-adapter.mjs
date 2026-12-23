// A10 retiehe 壳客户端行为适配器（Shell Client Adapter）：壳框架交互单一事实源。
// 选择器 / 存储键 / 行为常量集中于此；C05 宿主只负责加载与注入（server-client-js.mjs）。
// 浏览器脚本由 buildRetieheShellClientScript() 生成，无构建依赖、可原样下发；.rt-shell 缺失时不做任何事，不干扰其它壳页面。
import { buildShellPartialNavigationScript } from '../../shared/partial-navigation.mjs';

export const RETIEHE_SHELL_CONSTANTS = Object.freeze({
  shell: 'retiehe',
  selectors: Object.freeze({
    shell: '.rt-shell',
    themeToggle: '[data-shell-action="theme-toggle"]',
  }),
  storageKeys: Object.freeze({ theme: 'hs.theme' }),
  themes: Object.freeze({ dark: 'dark', light: 'light' }),
  compactBreakpoint: 650,
});

export function buildRetieheShellClientScript() {
  const C = RETIEHE_SHELL_CONSTANTS;
  const script = `(function () {
  var SHELL = ${JSON.stringify(C.selectors.shell)};
  var THEME_KEY = ${JSON.stringify(C.storageKeys.theme)};
  var THEME_DARK = ${JSON.stringify(C.themes.dark)};
  var THEME_LIGHT = ${JSON.stringify(C.themes.light)};
  function shellEl() { return document.querySelector(SHELL); }
  function applyTheme(theme, persist) {
    var html = document.documentElement;
    html.setAttribute('data-theme', theme);
    html.style.colorScheme = theme === THEME_DARK ? 'dark' : 'light';
    if (persist !== false) { try { localStorage.setItem(THEME_KEY, theme); } catch (err) { /* 存储不可用时忽略，不阻塞主流程 */ } }
  }
  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function applyMotion() {
    document.documentElement.dataset.motion = prefersReducedMotion() ? 'reduce' : 'full';
  }
  function init() {
    var sh = shellEl(); if (!sh) return;
    var saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (err) { saved = null; }
    var hasSaved = saved === THEME_DARK || saved === THEME_LIGHT;
    var systemTheme = function () {
      return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? THEME_DARK : THEME_LIGHT;
    };
    if (hasSaved) applyTheme(saved); else applyTheme(systemTheme(), false);
    var themeMedia = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    if (themeMedia && !hasSaved) themeMedia.addEventListener('change', function () { applyTheme(systemTheme(), false); });
    var motionMedia = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    if (motionMedia) motionMedia.addEventListener('change', applyMotion);
    applyMotion();
    sh.addEventListener('click', function (e) {
      var action = e.target.closest ? e.target.closest('[data-shell-action]') : null;
      if (!action) return;
      if (action.getAttribute('data-shell-action') === 'theme-toggle') {
        applyTheme(document.documentElement.getAttribute('data-theme') === THEME_DARK ? THEME_LIGHT : THEME_DARK);
      }
    });
  }
  window.__kaiwuShellHooks = window.__kaiwuShellHooks || {};
  window.__kaiwuShellHooks.retiehe = {
    /* 原版 renderMobileSeg：窄屏点模块/页面后进入界面分段 l3，交由局部导航协议继续局部更新。 */
    rewriteUrl: function (href, anchor) {
      if (!(window.innerWidth <= ${C.compactBreakpoint}) || !anchor || !anchor.closest || !anchor.closest('.rt-mod-item')) return href;
      try {
        var u = new URL(href, window.location.href);
        u.searchParams.set('rt-seg', 'l3');
        return u.pathname + u.search + u.hash;
      } catch (err) { return href; }
    },
    onNavigate: function (data, current) {
      var seg = current && current.searchParams ? (current.searchParams.get('rt-seg') || 'l1') : 'l1';
      var map = { l1: 'fn', l2: 'mod', l3: 'view' };
      var activeTab = map[seg] || 'fn';
      document.querySelectorAll('.rt-tab[data-rt-tab]').forEach(function (el) {
        var on = el.getAttribute('data-rt-tab') === activeTab;
        el.classList.toggle('is-active', on);
        if (on) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
      });
    }
  };
  if (document.readyState !== 'loading' || shellEl()) init(); else document.addEventListener('DOMContentLoaded', init);
})();`;
  return script + '\n' + buildShellPartialNavigationScript({
    shell: C.shell,
    root: C.selectors.shell,
    mainSelector: '#rt-main',
    overlaySelector: '.rt-overlay',
    navSelector: '.rt-nav',
    moduleSelector: '.rt-fn-item',
    scrollSelectors: ['#rt-main', '.rt-body'],
    focusSelector: '#rt-main',
    updateSeg: true,
    segParam: 'rt-seg',
  });
}
