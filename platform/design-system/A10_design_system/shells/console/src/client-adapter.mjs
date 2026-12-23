// A10 console 壳客户端行为适配器（Shell Client Adapter）——壳框架交互的单一事实源。
// 选择器 / 存储键 / CSS 变量 / 行为常量集中于此；C05 宿主只负责加载与注入（server-client-js.mjs）。
// 浏览器脚本由 buildConsoleShellClientScript() 生成，保持无构建依赖、可原样下发。
import { buildShellPartialNavigationScript } from '../../shared/partial-navigation.mjs';
export const CONSOLE_SHELL_CONSTANTS = Object.freeze({
  shell: 'console',
  selectors: Object.freeze({
    shell: '.hs-shell',
    railQuery: '.hs-body > #hs-rail, #hs-rail',
    railScoped: '.hs-body > #hs-rail',
    railId: '#hs-rail',
    drawer: '.hs-drawer',
    drawerPanel: '.hs-drawer-panel',
    railToggle: '.hs-topbar-toggle',
    menuPositioner: '.hs-menu-positioner',
    menuTrigger: '[data-menu-trigger]',
    navChildren: '.hs-nav-children',
    navChevron: '.hs-nav-chevron',
    navGroup: '[data-nav-group]',
    navGroupContainer: '.hs-nav-group',
  }),
  storageKeys: Object.freeze({ rail: 'hs.rail.collapsed', theme: 'hs.theme', density: 'hs.density', groups: 'hs.nav.groups' }),
  cssVars: Object.freeze({ railWidth: '--hs-c-shell-frame-rail-width', railBootstrapWidth: '--kaiwu-rail-width' }),
  railWidthExpanded: '232px',
  railWidthCollapsed: '0px',
  mobileBreakpoint: 768,
  railHoverDelayMs: 220,
  themes: Object.freeze({ dark: 'dark', light: 'light' }),
});

export function buildConsoleShellClientScript() {
  const C = CONSOLE_SHELL_CONSTANTS;
  return `(function () {\n` + consoleShellDomScript(C) + consoleShellGroupScript(C) + consoleShellRailScript(C) + consoleShellEventsScript(C) + `\n})();` + `\n` + buildShellPartialNavigationScript({
    shell: C.shell,
    root: C.selectors.shell,
    mainSelector: '#hs-main .hs-canvas',
    navSelector: '.hs-nav',
    groupContainerSelector: C.selectors.navGroupContainer,
    groupButtonSelector: C.selectors.navGroup,
    scrollSelectors: ['#hs-main', '.hs-dash-page-scroll-body'],
    focusSelector: '#hs-main',
    tabs: true,
  });
}

function consoleShellDomScript(C) {
  return `  var RAIL_KEY = ${JSON.stringify(C.storageKeys.rail)};
  var THEME_KEY = ${JSON.stringify(C.storageKeys.theme)};
  function shellEl() { return document.querySelector(${JSON.stringify(C.selectors.shell)}); }
  function isMobile() { return window.innerWidth < ${C.mobileBreakpoint}; }
  function closeMenus(except) {
    var api = window.__kaiwuOverlay;
    if (!api || !api.listLayers) return;
    api.listLayers().forEach(function (item) {
      if (item.kind !== 'floating' || item.panel === except) return;
      if (item.panel && item.panel.classList && item.panel.classList.contains('menu')) api.closeLayer(item.panel, 'replaced');
    });
  }
  function setCollapsed(sh, collapsed) {
    sh = sh || shellEl(); if (!sh) return;
    var rail = sh.querySelector(${JSON.stringify(C.selectors.railQuery)});
    var toggle = sh.querySelector(${JSON.stringify(C.selectors.railToggle)});
    if (!rail || !toggle) return;
    rail.setAttribute('data-collapsed', collapsed ? 'true' : 'false');
    rail.setAttribute('data-open', 'false');
    if (collapsed) rail.setAttribute('aria-hidden', 'true'); else rail.removeAttribute('aria-hidden');
    sh.style.setProperty(${JSON.stringify(C.cssVars.railWidth)}, collapsed ? ${JSON.stringify(C.railWidthCollapsed)} : ${JSON.stringify(C.railWidthExpanded)});
    toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    var label = collapsed ? '展开侧栏' : '收起侧栏';
    toggle.title = label; toggle.setAttribute('aria-label', label);
    try { localStorage.setItem(RAIL_KEY, collapsed ? '1' : '0'); } catch (err) { /* 降级：存储或初始化不可用时忽略，不阻塞主流程 */ }
  }
  function openDrawer(sh, open, trigger) {
    sh = sh || shellEl(); if (!sh) return;
    var d = sh.querySelector(${JSON.stringify(C.selectors.drawer)}); if (!d) return;
    var api = window.__kaiwuOverlay;
    if (open) {
      var panel = d.querySelector(${JSON.stringify(C.selectors.drawerPanel)});
      var rail = sh.querySelector(${JSON.stringify(C.selectors.railScoped)});
      if (panel && rail && !panel.firstChild) {
        var clone = rail.cloneNode(true);
        clone.classList.add('is-drawer');
        clone.removeAttribute('id');
        clone.setAttribute('data-collapsed', 'false');
        clone.removeAttribute('data-open');
        clone.removeAttribute('aria-hidden');
        panel.appendChild(clone);
      }
      d.setAttribute('data-open', 'true');
      if (api && api.openLayer) {
        api.openLayer(d, trigger || null, {
          kind: 'modal',
          opener: trigger || null,
          onClose: function () { d.setAttribute('data-open', 'false'); }
        });
      } else {
        d.hidden = false;
      }
    } else {
      if (api && api.isOpen && api.isOpen(d) && api.closeLayer) api.closeLayer(d, 'api');
      d.setAttribute('data-open', 'false');
      d.hidden = true;
    }
  }
  function applyLayout(sh) {
    sh = sh || shellEl(); if (!sh) return;
    var mobile = isMobile();
    sh.setAttribute('data-mobile', mobile ? 'true' : 'false');
    if (!mobile) openDrawer(sh, false);
  }
  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function applyMotion() {
    document.documentElement.dataset.motion = prefersReducedMotion() ? 'reduce' : 'full';
  }

`;
}

function consoleShellGroupScript(C) {
  return `  var GROUP_KEY = ${JSON.stringify(C.storageKeys.groups)};
  function readGroupState() {
    try { var raw = localStorage.getItem(GROUP_KEY); var parsed = raw ? JSON.parse(raw) : {}; return parsed && typeof parsed === 'object' ? parsed : {}; } catch (err) { return {}; }
  }
  function writeGroupState(state) { try { localStorage.setItem(GROUP_KEY, JSON.stringify(state)); } catch (err) { /* 降级：存储不可用时忽略，不阻塞主流程 */ } }
  function setGroupOpen(btn, open) {
    if (!btn) return;
    var children = btn.parentElement && btn.parentElement.querySelector(${JSON.stringify(C.selectors.navChildren)});
    if (children) children.classList.toggle('is-open', !!open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    var chev = btn.querySelector(${JSON.stringify(C.selectors.navChevron)});
    if (chev) chev.classList.toggle('is-closed', !open);
  }
  function applyStoredGroups(sh) {
    sh = sh || shellEl(); if (!sh) return;
    var state = readGroupState();
    sh.querySelectorAll(${JSON.stringify(C.selectors.navGroup)} + '[data-nav-group-key]').forEach(function (btn) {
      var key = btn.getAttribute('data-nav-group-key');
      if (!Object.prototype.hasOwnProperty.call(state, key)) return;
      setGroupOpen(btn, state[key]);
    });
  }
`;
}

function consoleShellRailScript(C) {
  return `  function bindRail(sh) {
    sh = sh || shellEl(); if (!sh) return;
    var rail = sh.querySelector(${JSON.stringify(C.selectors.railScoped)});
    var toggle = sh.querySelector(${JSON.stringify(C.selectors.railToggle)});
    if (!rail || !toggle || toggle.__railBound) return;
    toggle.__railBound = true;
    var timer = null;
    var hoverDelay = prefersReducedMotion() ? 0 : ${C.railHoverDelayMs};
    function open() {
      if (rail.getAttribute('data-collapsed') !== 'true' || isMobile()) return;
      rail.setAttribute('data-open', 'true');
      rail.removeAttribute('aria-hidden');
    }
    function close() {
      if (rail.getAttribute('data-collapsed') !== 'true') return;
      rail.setAttribute('data-open', 'false');
      rail.setAttribute('aria-hidden', 'true');
    }
    toggle.addEventListener('pointerenter', function () { clearTimeout(timer); open(); });
    toggle.addEventListener('focus', open);
    rail.addEventListener('pointerenter', function () { clearTimeout(timer); open(); });
    rail.addEventListener('pointerleave', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { if (!toggle.matches(':hover')) close(); }, hoverDelay);
    });
    toggle.addEventListener('pointerleave', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { if (!rail.matches(':hover')) close(); }, hoverDelay);
    });
    rail.addEventListener('focusin', open);
    rail.addEventListener('focusout', function (ev) { if (!rail.contains(ev.relatedTarget)) close(); });
  }
  function applyTheme(theme, persist) {
    var html = document.documentElement;
    html.setAttribute('data-theme', theme);
    html.style.colorScheme = theme === ${JSON.stringify(C.themes.dark)} ? 'dark' : 'light';
    if (persist !== false) { try { localStorage.setItem(THEME_KEY, theme); } catch (err) { /* 降级：存储或初始化不可用时忽略，不阻塞主流程 */ } }
  }

`;
}

function consoleShellEventsScript(C) {
  return `  function initShell() {
    var sh = shellEl(); if (!sh) return;
    applyLayout(sh);
    bindRail(sh);
    applyMotion();
    var collapsed = false;
    try { collapsed = localStorage.getItem(RAIL_KEY) === '1'; } catch (err) { /* 降级：存储或初始化不可用时忽略，不阻塞主流程 */ }
    if (!isMobile()) setCollapsed(sh, collapsed);
    applyStoredGroups(sh);
  }
  var savedTheme = null;
  try { savedTheme = localStorage.getItem(THEME_KEY); } catch (err) { savedTheme = null; }
  var hasSavedTheme = savedTheme === ${JSON.stringify(C.themes.dark)} || savedTheme === ${JSON.stringify(C.themes.light)};
  var systemTheme = function () { return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? ${JSON.stringify(C.themes.dark)} : ${JSON.stringify(C.themes.light)}; };
  if (hasSavedTheme) applyTheme(savedTheme);
  else applyTheme(systemTheme(), false);
  var themeMedia = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  if (themeMedia && !hasSavedTheme) {
    themeMedia.addEventListener('change', function () { applyTheme(systemTheme(), false); });
  }
  var motionMedia = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  if (motionMedia) motionMedia.addEventListener('change', applyMotion);
  document.addEventListener('click', function (e) {
    // 菜单开合、外部点击/Esc 关闭、门户定位与焦点归还统一由 A08 浮层引擎接管；此处只保留壳自身行为。
    // 设置中心：菜单内的「设置」点击后收起账号菜单（标准 Dialog 由 A08 浮层引擎打开）
    if (e.target.closest && e.target.closest('[data-settings-action]')) closeMenus(null);
    var action = e.target.closest ? e.target.closest('[data-shell-action]') : null;
    if (!action) {
      var group = e.target.closest ? e.target.closest('[data-nav-group]') : null;
      if (group) {
        var children = group.parentElement && group.parentElement.querySelector(${JSON.stringify(C.selectors.navChildren)});
        if (children) {
          var opened = children.classList.toggle('is-open');
          setGroupOpen(group, opened);
          var groupKey = group.getAttribute('data-nav-group-key');
          if (groupKey) {
            var groupState = readGroupState();
            groupState[groupKey] = opened;
            writeGroupState(groupState);
          }
        }
      }
      return;
    }
    var sh = shellEl(); if (!sh) return;
    var act = action.getAttribute('data-shell-action');
    if (act === 'rail-toggle') {
      if (isMobile()) { openDrawer(sh, sh.querySelector(${JSON.stringify(C.selectors.drawer)}).getAttribute('data-open') !== 'true', action); }
      else { var rail = sh.querySelector(${JSON.stringify(C.selectors.railScoped)}); setCollapsed(sh, rail.getAttribute('data-collapsed') !== 'true'); }
    } else if (act === 'drawer-close') {
      openDrawer(sh, false);
    } else if (act === 'theme-toggle') {
      applyTheme(document.documentElement.getAttribute('data-theme') === ${JSON.stringify(C.themes.dark)} ? ${JSON.stringify(C.themes.light)} : ${JSON.stringify(C.themes.dark)});
    }
  });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape') { openDrawer(shellEl(), false); } });
  window.addEventListener('resize', function () { applyLayout(shellEl()); });
  document.addEventListener('kaiwu:navigation-start', function () { closeMenus(null); openDrawer(shellEl(), false); });
  if (document.readyState !== 'loading' || shellEl()) initShell();
  else document.addEventListener('DOMContentLoaded', initShell);


`;
}
