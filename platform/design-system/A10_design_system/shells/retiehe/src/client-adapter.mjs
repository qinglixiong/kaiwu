// A10 retiehe 壳客户端行为适配器（Shell Client Adapter）：壳框架交互单一事实源。
// 选择器 / 存储键 / 行为常量集中于此；C05 宿主只负责加载与注入（server-client-js.mjs）。
// 浏览器脚本由 buildRetieheShellClientScript() 生成，无构建依赖、可原样下发；.rt-shell 缺失时不做任何事，不干扰其它壳页面。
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
  return `(function () {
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
  function closeOpenDetails() {
    document.querySelectorAll('details[open]').forEach(function (d) { d.removeAttribute('open'); });
  }
  function isCompact() { return window.innerWidth <= ${C.compactBreakpoint}; }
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
    /* 原版 renderMobileSeg：窄屏点模块/页面后进入界面分段（l3），避免落到功能列 */
    document.addEventListener('click', function (e) {
      if (!isCompact() || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var mod = e.target.closest ? e.target.closest('.rt-mod-item') : null;
      if (!mod) return;
      var href = mod.getAttribute('href');
      if (!href) return;
      e.preventDefault();
      try {
        var u = new URL(href, window.location.href);
        u.searchParams.set('rt-seg', 'l3');
        window.location.href = u.pathname + u.search + u.hash;
      } catch (err) { window.location.href = href; }
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeOpenDetails(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();`;
}
