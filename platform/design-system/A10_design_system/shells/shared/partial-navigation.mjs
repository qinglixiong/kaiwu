// A10 外壳共同运行时 · 壳内局部导航协议（Shell Partial Navigation）
// 为什么需要：所有壳默认仍是 SSR 多页，同壳链接若走浏览器整页导航，壳、滚动、标签与页面状态会被整体重建。
// 约定：本模块不硬编码任何壳选择器/存储键/令牌；由各壳客户端适配器传入配置，保持「壳行为只由壳适配器定义」。
// 协议：GET + 请求头 X-Kaiwu-Partial: 1 → 200 application/json：
//   { protocol:'kaiwu-shell-navigation@1', url, title, pageTitle, pageIcon, shell, brand, fallback,
//     navigation:{moduleId?}, regions:{main, overlay?} }
// 失败/非同壳/非同源/片段回退：由客户端改走普通整页导航，不吞错、不破坏无 JS 可用性。

const PROTOCOL = 'kaiwu-shell-navigation@1';

/** 供 C05 组装壳客户端脚本：生成一个无构建依赖的 IIFE。 */
export function buildShellPartialNavigationScript(config = {}) {
  const cfg = {
    shell: config.shell || '',
    root: config.root || '',
    mainSelector: config.mainSelector || '',
    overlaySelector: config.overlaySelector || '',
    navSelector: config.navSelector || '',
    groupContainerSelector: config.groupContainerSelector || '',
    groupButtonSelector: config.groupButtonSelector || '[data-nav-group]',
    pageTitleSelectors: Array.isArray(config.pageTitleSelectors) ? config.pageTitleSelectors : [],
    processTabSelector: config.processTabSelector || '',
    moduleSelector: config.moduleSelector || '',
    scrollSelectors: Array.isArray(config.scrollSelectors) ? config.scrollSelectors : [],
    focusSelector: config.focusSelector || '',
    updateSeg: config.updateSeg === true,
    segParam: config.segParam || 'rt-seg',
    tabs: config.tabs === true,
    protocol: config.protocol || PROTOCOL,
  };
  return `(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var C = ${JSON.stringify(cfg)};
  function findRoot() { return C.root ? document.querySelector(C.root) : null; }
  if (!findRoot()) return;
  if (window.__kaiwuPartialNav && window.__kaiwuPartialNav.shell === C.shell) return;

  function normalizeUrl(raw) { try { return new URL(raw, location.href); } catch (err) { return null; } }
  function hook() { return (window.__kaiwuShellHooks && window.__kaiwuShellHooks[C.shell]) || {}; }
  function isAppPath(u) {
    if (!u || u.origin !== location.origin) return false;
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    if (u.pathname.indexOf('/framework/') === 0) return false;
    if (u.pathname === '/assets' || u.pathname.indexOf('/assets/') === 0) return false;
    if (/^\\/(api|logout)(\\/|$)/.test(u.pathname)) return false;
    return true;
  }
  function linkUrl(a) {
    if (!a || !a.getAttribute) return null;
    if (a.hasAttribute('download') || a.getAttribute('data-no-partial') !== null) return null;
    if (a.target && a.target !== '_self') return null;
    var rel = a.getAttribute('rel') || '';
    if (/(^|\\s)external(\\s|$)/.test(rel)) return null;
    var u = normalizeUrl(a.getAttribute('href'));
    if (!u || !isAppPath(u)) return null;
    if (u.pathname === location.pathname && u.search === location.search && u.hash) return null;
    return u;
  }
  function rewriteUrl(u, a) {
    var h = hook();
    if (h.rewriteUrl) {
      try {
        var out = h.rewriteUrl(u.href, a);
        var next = normalizeUrl(out);
        if (next) return next;
      } catch (err) { /* 降级：壳侧改写失败时按原链接走 */ }
    }
    return u;
  }
  function mainEl() { return document.querySelector(C.mainSelector); }
  function overlayEl() { return C.overlaySelector ? document.querySelector(C.overlaySelector) : null; }
  function collectScroll() {
    var out = [];
    (C.scrollSelectors || []).forEach(function (sel) {
      var list = document.querySelectorAll(sel);
      for (var i = 0; i < list.length; i++) out.push({ sel: sel, idx: i, top: list[i].scrollTop, left: list[i].scrollLeft });
    });
    return out;
  }
  function saveScroll() {
    try {
      var st = Object.assign({}, history.state || {});
      st.__kaiwuScroll = collectScroll();
      history.replaceState(st, '');
    } catch (err) { /* 降级：history 不可用时忽略滚动记录 */ }
  }
  function scrollTop() {
    (C.scrollSelectors || []).forEach(function (sel) {
      var list = document.querySelectorAll(sel);
      for (var i = 0; i < list.length; i++) { list[i].scrollTop = 0; list[i].scrollLeft = 0; }
    });
  }
  function restoreScroll(state) {
    var saved = state && state.__kaiwuScroll;
    if (!saved || !saved.length) { scrollTop(); return; }
    saved.forEach(function (s) {
      var el = document.querySelectorAll(s.sel)[s.idx];
      if (el) { el.scrollTop = s.top; el.scrollLeft = s.left; }
    });
  }
  function isSameRoute(u, current) {
    if (!u || !current || u.origin !== current.origin || u.pathname !== current.pathname) return false;
    if (u.search) return u.search === current.search;
    return true;
  }
  function updateNav(current) {
    if (C.navSelector) {
      var nav = document.querySelector(C.navSelector);
      if (nav) {
        var links = nav.querySelectorAll('a[href]');
        for (var i = 0; i < links.length; i++) {
          var active = isSameRoute(normalizeUrl(links[i].getAttribute('href')), current);
          links[i].classList.toggle('is-active', active);
          if (active) links[i].setAttribute('aria-current', 'page'); else links[i].removeAttribute('aria-current');
        }
        if (C.groupContainerSelector) {
          var groups = nav.querySelectorAll(C.groupContainerSelector);
          for (var g = 0; g < groups.length; g++) {
            var btn = groups[g].querySelector(C.groupButtonSelector);
            if (!btn) continue;
            var glinks = groups[g].querySelectorAll('a[href]');
            var hit = false;
            for (var j = 0; j < glinks.length; j++) {
              var gu = normalizeUrl(glinks[j].getAttribute('href'));
              if (gu && gu.origin === current.origin && gu.pathname === current.pathname) { hit = true; break; }
            }
            btn.classList.toggle('is-active', hit);
          }
        }
      }
    }
    if (C.moduleSelector && C.__lastModuleId) {
      document.querySelectorAll(C.moduleSelector).forEach(function (el) {
        var key = el.getAttribute('data-rt-fn') || el.getAttribute('data-module') || el.getAttribute('data-shell-module');
        var on = key === C.__lastModuleId;
        el.classList.toggle('is-active', on);
        if (on) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
      });
    }
  }
  function updateMeta(data, current) {
    if (C.pageTitleSelectors && data.pageTitle) {
      C.pageTitleSelectors.forEach(function (sel) {
        document.querySelectorAll(sel).forEach(function (el) { el.textContent = data.pageTitle; });
      });
    }
    if (C.processTabSelector) {
      document.querySelectorAll(C.processTabSelector).forEach(function (el) {
        el.setAttribute('href', current.pathname + current.search);
        el.setAttribute('aria-current', 'page');
        if (data.pageTitle) el.textContent = data.pageTitle;
      });
    }
    var h = hook();
    if (h.onNavigate) { try { h.onNavigate(data, current); } catch (err) { /* 壳侧增强失败不阻断导航 */ } }
  }
  function announce(data, current, pushed) {
    var detail = { url: current.pathname + current.search, href: current.href, title: data.pageTitle || '', documentTitle: data.title || document.title, icon: data.pageIcon || '', shell: data.shell || C.shell, pop: !pushed };
    try { window.dispatchEvent(new CustomEvent('kaiwu:navigate', { detail: detail })); } catch (err) { /* 自定义事件不可用时忽略 */ }
  }
  function focusMain() {
    var el = C.focusSelector ? document.querySelector(C.focusSelector) : mainEl();
    if (!el || !el.focus) return;
    try { el.focus({ preventScroll: true }); } catch (err) { try { el.focus(); } catch (e2) { /* 焦点增强失败不阻断 */ } }
  }
  var seq = 0;
  function navigate(rawUrl, options) {
    options = options || {};
    var target = normalizeUrl(rawUrl);
    if (!target || !isAppPath(target)) { location.href = rawUrl; return; }
    var main = mainEl();
    if (!main) { location.href = target.href; return; }
    var push = options.push !== false;
    var restore = options.restore === true;
    var seqNo = ++seq;
    if (!restore) saveScroll();
    try { document.dispatchEvent(new CustomEvent('kaiwu:navigation-start', { detail: { shell: C.shell, url: target.pathname + target.search } })); } catch (err) { /* 忽略 */ }
    var reqUrl = target.pathname + target.search;
    fetch(reqUrl, {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'follow',
      headers: { 'X-Kaiwu-Partial': '1', 'Accept': 'application/json' }
    }).then(function (res) {
      var ct = res.headers.get('content-type') || '';
      if (!res.ok || ct.indexOf('application/json') === -1) {
        var err = new Error('partial-fallback');
        err.fallbackUrl = res.url || target.href;
        throw err;
      }
      return res.json();
    }).then(function (data) {
      if (seqNo !== seq) return;
      if (!data || data.protocol !== C.protocol || data.fallback) {
        var err = new Error('partial-fallback');
        err.fallbackUrl = target.href;
        throw err;
      }
      var root = findRoot();
      var currentShell = root && root.getAttribute('data-shell');
      if (data.shell && data.shell !== C.shell) {
        var err2 = new Error('shell-mismatch');
        err2.fallbackUrl = target.href;
        throw err2;
      }
      if (currentShell && data.shell && currentShell !== data.shell) {
        var err3 = new Error('shell-mismatch');
        err3.fallbackUrl = target.href;
        throw err3;
      }
      var currentProject = root && root.getAttribute('data-project');
      if (currentProject && data.projectId && currentProject !== data.projectId) {
        var err4 = new Error('project-mismatch');
        err4.fallbackUrl = target.href;
        throw err4;
      }
      var finalUrl = normalizeUrl(data.url || reqUrl) || target;
      var finalHref = finalUrl.pathname + finalUrl.search + (target.hash || '');
      main.innerHTML = (data.regions && data.regions.main) || '';
      if (C.overlaySelector) {
        var ov = overlayEl();
        if (ov) ov.innerHTML = (data.regions && data.regions.overlay) || '';
      }
      if (data.title) document.title = data.title;
      if (data.brand) document.documentElement.setAttribute('data-brand', data.brand);
      if (C.updateSeg) {
        var seg = target.searchParams.get(C.segParam);
        if (seg) root.setAttribute('data-seg', seg);
      }
      C.__lastModuleId = data.navigation && data.navigation.moduleId ? String(data.navigation.moduleId) : '';
      updateNav(finalUrl);
      updateMeta(data, finalUrl);
      if (push) {
        history.pushState({ kaiwuNav: 1, kaiwuScroll: [] }, '', finalHref);
      } else if (!restore) {
        history.replaceState(Object.assign({}, history.state || {}, { kaiwuNav: 1 }), '', finalHref);
      }
      try { if (typeof window.__kaiwuInitPage === 'function') window.__kaiwuInitPage(main); } catch (err) { /* 水合失败不阻断已替换内容 */ }
      if (restore) restoreScroll(history.state); else scrollTop();
      if (target.hash) {
        var anchor = document.getElementById(decodeURIComponent(target.hash.slice(1)));
        if (anchor && anchor.scrollIntoView) anchor.scrollIntoView();
      }
      if (!restore) focusMain();
      announce(data, finalUrl, push);
      // 同步页签/导航后立即清理用于定位的临时值；下一次导航会重新设置。
      C.__lastModuleId = '';
    }).catch(function (err) {
      if (seqNo !== seq) return;
      var fallback = (err && err.fallbackUrl) || target.href;
      location.href = fallback;
    });
  }
  window.__kaiwuPartialNav = { shell: C.shell, navigate: navigate };
  window.__kaiwuPartialNavigate = function (url, push) { navigate(url, { push: push !== false }); };
  try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch (err) { /* 忽略 */ }
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || !findRoot() || !findRoot().contains(a)) return;
    var u = linkUrl(a);
    if (!u) return;
    u = rewriteUrl(u, a);
    e.preventDefault();
    navigate(u.href, { push: true });
  });
  window.addEventListener('popstate', function () {
    if (!findRoot()) return;
    navigate(location.href, { push: false, restore: true });
  });
})();`;
}

/** 生成壳首帧前置启动脚本：在任何 CSS/正文绘制前恢复主题、动效偏好与 console 左栏宽度。 */
export function buildShellBootScript({ themeKey, densityKey, railKey, railVar, railExpanded, railCollapsed, mobileBreakpoint }) {
  return `(function () {
  if (typeof document === 'undefined') return;
  var doc = document.documentElement;
  var themeKey = ${JSON.stringify(themeKey || 'hs.theme')};
  var densityKey = ${JSON.stringify(densityKey || '')};
  var railKey = ${JSON.stringify(railKey || '')};
  var railVar = ${JSON.stringify(railVar || '')};
  var railExpanded = ${JSON.stringify(railExpanded || '232px')};
  var railCollapsed = ${JSON.stringify(railCollapsed || '0px')};
  var mobileBreakpoint = ${Number(mobileBreakpoint) || 768};
  function get(key) { try { return key ? window.localStorage.getItem(key) : null; } catch (err) { return null; } }
  var theme = get(themeKey);
  var dark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  if (theme !== 'dark' && theme !== 'light') theme = dark ? 'dark' : 'light';
  doc.setAttribute('data-theme', theme);
  doc.style.colorScheme = theme === 'dark' ? 'dark' : 'light';
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  doc.dataset.motion = reduce ? 'reduce' : 'full';
  if (densityKey) doc.setAttribute('data-density', get(densityKey) === 'compact' ? 'compact' : 'comfortable');
  if (railKey && railVar) {
    var collapsed = get(railKey) === '1' && window.innerWidth >= mobileBreakpoint;
    doc.style.setProperty(railVar, collapsed ? railCollapsed : railExpanded);
  }
})();`;
}