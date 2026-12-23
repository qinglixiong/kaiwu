// A10 cooladmin 壳客户端行为适配器（Shell Client Adapter）：壳框架交互单一事实源。
// 选择器 / 存储键 / 行为常量集中于此；C05 宿主只负责加载与注入（server-client-js.mjs）。
// 浏览器脚本由 buildCooladminShellClientScript() 生成，无构建依赖、可原样下发；.ca-layout 缺失时不做任何事，不干扰其它壳页面。
import { buildShellPartialNavigationScript } from '../../shared/partial-navigation.mjs';

export const COOLADMIN_SHELL_CONSTANTS = Object.freeze({
  shell: 'cooladmin',
  selectors: Object.freeze({
    shell: '.ca-layout',
    slider: '.ca-layout__left',
    themeToggle: '[data-shell-action="theme-toggle"]',
    railToggle: '[data-shell-action="rail-toggle"]',
  }),
  storageKeys: Object.freeze({ theme: 'hs.theme', fold: 'ca.fold' }),
  themes: Object.freeze({ dark: 'dark', light: 'light' }),
  breakpoint: 768,
});

export function buildCooladminShellClientScript() {
  const C = COOLADMIN_SHELL_CONSTANTS;
  const script = `(function () {
  var SHELL = ${JSON.stringify(C.selectors.shell)};
  var SLIDER = ${JSON.stringify(C.selectors.slider)};
  var RAIL_TOGGLE = ${JSON.stringify(C.selectors.railToggle)};
  var THEME_KEY = ${JSON.stringify(C.storageKeys.theme)};
  var FOLD_KEY = ${JSON.stringify(C.storageKeys.fold)};
  var THEME_DARK = ${JSON.stringify(C.themes.dark)};
  var THEME_LIGHT = ${JSON.stringify(C.themes.light)};
  function shellEl() { return document.querySelector(SHELL); }
  function isMobile() { return window.innerWidth <= ${C.breakpoint}; }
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
  function setFold(sh, folded, persist) {
    sh = sh || shellEl(); if (!sh) return;
    sh.setAttribute('data-fold', folded ? 'true' : 'false');
    var toggle = sh.querySelector(RAIL_TOGGLE);
    if (toggle) {
      var label = folded ? '展开侧栏' : '折叠侧栏';
      toggle.title = label; toggle.setAttribute('aria-label', label);
      toggle.setAttribute('aria-expanded', folded ? 'false' : 'true');
    }
    if (persist !== false && !isMobile()) { try { localStorage.setItem(FOLD_KEY, folded ? '1' : '0'); } catch (err) { /* 存储不可用时忽略，不阻塞主流程 */ } }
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
    var folded = false;
    try { folded = localStorage.getItem(FOLD_KEY) === '1'; } catch (err) { folded = false; }
    setFold(sh, isMobile() ? true : folded, false);
    sh.addEventListener('click', function (e) {
      var action = e.target.closest ? e.target.closest('[data-shell-action]') : null;
      if (!action) return;
      var act = action.getAttribute('data-shell-action');
      if (act === 'theme-toggle') {
        applyTheme(document.documentElement.getAttribute('data-theme') === THEME_DARK ? THEME_LIGHT : THEME_DARK);
      } else if (act === 'rail-toggle') {
        setFold(sh, sh.getAttribute('data-fold') !== 'true');
      }
    });
    document.addEventListener('click', function (e) {
      if (!isMobile() || sh.getAttribute('data-fold') === 'true') return;
      if (e.target.closest && (e.target.closest(SLIDER) || e.target.closest(RAIL_TOGGLE))) return;
      setFold(sh, true, false);
    });
  }
  if (document.readyState !== 'loading' || shellEl()) init(); else document.addEventListener('DOMContentLoaded', init);
})();`;
  return script + '\n' + buildShellPartialNavigationScript(cooladminPartialOptions(C));
}

function cooladminPartialOptions(C) {
  return {
    shell: C.shell,
    root: C.selectors.shell,
    mainSelector: '#ca-main',
    overlaySelector: '.ca-overlay',
    navSelector: '.ca-slider__container',
    pageTitleSelectors: ['.ca-topbar__crumb'],
    processTabSelector: '.ca-process__item',
    scrollSelectors: ['#ca-main'],
    focusSelector: '#ca-main',
  };
}
