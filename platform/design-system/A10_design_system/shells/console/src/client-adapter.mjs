// A10 console 壳客户端行为适配器（Shell Client Adapter）——壳框架交互的单一事实源。
// 选择器 / 存储键 / CSS 变量 / 行为常量集中于此；C05 宿主只负责加载与注入（server-client-js.mjs）。
// 浏览器脚本由 buildConsoleShellClientScript() 生成，保持无构建依赖、可原样下发。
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
  }),
  storageKeys: Object.freeze({ rail: 'hs.rail.collapsed', theme: 'hs.theme' }),
  cssVars: Object.freeze({ railWidth: '--hs-c-shell-frame-rail-width' }),
  railWidthExpanded: '232px',
  railWidthCollapsed: '0px',
  mobileBreakpoint: 768,
  railHoverDelayMs: 220,
  themes: Object.freeze({ dark: 'dark', light: 'light' }),
});

export function buildConsoleShellClientScript() {
  const C = CONSOLE_SHELL_CONSTANTS;
  return `(function () {\n` + consoleShellDomScript(C) + consoleShellRailScript(C) + consoleShellEventsScript(C) + consoleShellSwapScript(C) + `\n})();`;
}

function consoleShellDomScript(C) {
  return `  var RAIL_KEY = ${JSON.stringify(C.storageKeys.rail)};
  var THEME_KEY = ${JSON.stringify(C.storageKeys.theme)};
  function shellEl() { return document.querySelector(${JSON.stringify(C.selectors.shell)}); }
  function isMobile() { return window.innerWidth < ${C.mobileBreakpoint}; }
  function closeMenus(except) {
    document.querySelectorAll(${JSON.stringify(C.selectors.menuPositioner)}).forEach(function (m) {
      if (m === except) return;
      m.hidden = true;
      var box = m.parentElement;
      var tr = box && box.querySelector(${JSON.stringify(C.selectors.menuTrigger)});
      if (tr) tr.setAttribute('aria-expanded', 'false');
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
  function openDrawer(sh, open) {
    sh = sh || shellEl(); if (!sh) return;
    var d = sh.querySelector(${JSON.stringify(C.selectors.drawer)}); if (!d) return;
    d.setAttribute('data-open', open ? 'true' : 'false');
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
    var trigger = e.target.closest ? e.target.closest(${JSON.stringify(C.selectors.menuTrigger)}) : null;
    if (trigger) {
      e.preventDefault(); e.stopPropagation();
      var box = trigger.parentElement;
      var menu = box && box.querySelector(${JSON.stringify(C.selectors.menuPositioner)});
      if (!menu) return;
      var wasOpen = !menu.hidden;
      closeMenus(menu);
      menu.hidden = wasOpen;
      trigger.setAttribute('aria-expanded', wasOpen ? 'false' : 'true');
      return;
    }
    if (!(e.target.closest && e.target.closest(${JSON.stringify(C.selectors.menuPositioner)}))) closeMenus(null);
    // 设置中心：菜单内的「设置」点击后先收起账号菜单（弹层与分类切换由宿主 settings-center 脚本接管）
    if (e.target.closest && e.target.closest('[data-settings-action]')) closeMenus(null);
    var action = e.target.closest ? e.target.closest('[data-shell-action]') : null;
    if (!action) {
      var group = e.target.closest ? e.target.closest('[data-nav-group]') : null;
      if (group) {
        var children = group.parentElement && group.parentElement.querySelector(${JSON.stringify(C.selectors.navChildren)});
        if (children) {
          var opened = children.classList.toggle('is-open');
          group.setAttribute('aria-expanded', opened ? 'true' : 'false');
          var chev = group.querySelector(${JSON.stringify(C.selectors.navChevron)});
          if (chev) chev.classList.toggle('is-closed', !opened);
        }
      }
      return;
    }
    var sh = shellEl(); if (!sh) return;
    var act = action.getAttribute('data-shell-action');
    if (act === 'rail-toggle') {
      if (isMobile()) { openDrawer(sh, sh.querySelector(${JSON.stringify(C.selectors.drawer)}).getAttribute('data-open') !== 'true'); }
      else { var rail = sh.querySelector(${JSON.stringify(C.selectors.railScoped)}); setCollapsed(sh, rail.getAttribute('data-collapsed') !== 'true'); }
    } else if (act === 'drawer-close') {
      openDrawer(sh, false);
    } else if (act === 'theme-toggle') {
      applyTheme(document.documentElement.getAttribute('data-theme') === ${JSON.stringify(C.themes.dark)} ? ${JSON.stringify(C.themes.light)} : ${JSON.stringify(C.themes.dark)});
    }
  });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeMenus(null); openDrawer(shellEl(), false); } });
  window.addEventListener('resize', function () { applyLayout(shellEl()); });
  document.addEventListener('DOMContentLoaded', initShell);
  if (document.readyState !== 'loading') initShell();


`;
}

function consoleShellSwapScript(C) {
  return `  function swap(url, push) {
    fetch(url, { credentials: 'same-origin', headers: { 'X-Kaiwu-Shell': 'switch' } }).then(function (r) {
      if (!r.ok) throw new Error('status ' + r.status);
      return r.text();
    }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      var next = doc.getElementById('app');
      var cur = document.getElementById('app');
      if (!next || !cur) { location.href = url; return; }
      var keepCollapsed = null;
      try { keepCollapsed = localStorage.getItem(RAIL_KEY); } catch (err) { /* 降级：存储或初始化不可用时忽略，不阻塞主流程 */ }
      cur.innerHTML = next.innerHTML;
      document.title = doc.title;
      if (doc.documentElement.getAttribute('data-brand')) document.documentElement.setAttribute('data-brand', doc.documentElement.getAttribute('data-brand'));
      if (doc.documentElement.getAttribute('data-theme')) document.documentElement.setAttribute('data-theme', doc.documentElement.getAttribute('data-theme'));
      if (doc.documentElement.getAttribute('data-shell')) document.documentElement.setAttribute('data-shell', doc.documentElement.getAttribute('data-shell'));
      if (push) history.pushState({ kaiwuShell: 1 }, '', url);
      initShell();
      try { if (window.__kaiwuInitPage) window.__kaiwuInitPage(document); } catch (err) { /* 降级：存储或初始化不可用时忽略，不阻塞主流程 */ }
      if (keepCollapsed !== null && !isMobile()) setCollapsed(shellEl(), keepCollapsed === '1');
      window.scrollTo(0, 0);
    }).catch(function () { location.href = url; });
  }
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest ? e.target.closest('a.app-project-chip[data-runtime="host"]') : null;
    if (!a || !a.href) return;
    if (a.getAttribute('aria-current') === 'page') { e.preventDefault(); closeMenus(null); return; }
    e.preventDefault();
    closeMenus(null);
    swap(a.href, true);
  });
  window.addEventListener('popstate', function () { swap(location.href, false); });
`;
}
