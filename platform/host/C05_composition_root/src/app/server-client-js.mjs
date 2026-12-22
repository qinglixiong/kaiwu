// C05 应用宿主 · 浏览器端壳交互脚本（由 server.mjs 拆分；作为 /assets/app.js 原样下发，勿在模板内引入构建依赖）
// 说明：本文件导出的是字符串模板，扫描器按源码文本统计其中客户端函数行数，拆分时保持浏览器运行时行为不变。
export const CLIENT_JS = `// 应用壳交互（原无头五区 console 壳等价增强）：侧栏收放/悬停浮层 + 手机抽屉 + 菜单 + 深浅色 + 同壳项目切换 + 确认提示
document.addEventListener('click', function (e) {
  var el = e.target.closest ? e.target.closest('[data-confirm]') : null;
  if (el && !window.confirm(el.getAttribute('data-confirm'))) { e.preventDefault(); e.stopPropagation(); }
});
document.addEventListener('change', function (e) {
  var el = e.target;
  if (el && el.matches && el.matches('[data-autosubmit]')) { el.form && el.form.submit(); }
});
(function () {
  var RAIL_KEY = 'hs.rail.collapsed';
  var THEME_KEY = 'hs.theme';
  function shellEl() { return document.querySelector('.hs-shell'); }
  function isMobile() { return window.innerWidth < 768; }
  function closeMenus(except) {
    document.querySelectorAll('.hs-menu-positioner').forEach(function (m) {
      if (m === except) return;
      m.hidden = true;
      var box = m.parentElement;
      var tr = box && box.querySelector('[data-menu-trigger]');
      if (tr) tr.setAttribute('aria-expanded', 'false');
    });
  }
  function setCollapsed(sh, collapsed) {
    sh = sh || shellEl(); if (!sh) return;
    var rail = sh.querySelector('.hs-body > #hs-rail, #hs-rail');
    var toggle = sh.querySelector('.hs-topbar-toggle');
    if (!rail || !toggle) return;
    rail.setAttribute('data-collapsed', collapsed ? 'true' : 'false');
    rail.setAttribute('data-open', 'false');
    if (collapsed) rail.setAttribute('aria-hidden', 'true'); else rail.removeAttribute('aria-hidden');
    sh.style.setProperty('--hs-c-shell-frame-rail-width', collapsed ? '0px' : '232px');
    toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    var label = collapsed ? '展开侧栏' : '收起侧栏';
    toggle.title = label; toggle.setAttribute('aria-label', label);
    try { localStorage.setItem(RAIL_KEY, collapsed ? '1' : '0'); } catch (err) { /* 降级：存储或初始化不可用时忽略，不阻塞主流程 */ }
  }
  function openDrawer(sh, open) {
    sh = sh || shellEl(); if (!sh) return;
    var d = sh.querySelector('.hs-drawer'); if (!d) return;
    d.setAttribute('data-open', open ? 'true' : 'false');
    if (open) {
      var panel = d.querySelector('.hs-drawer-panel');
      var rail = sh.querySelector('.hs-body > #hs-rail');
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
  function bindRail(sh) {
    sh = sh || shellEl(); if (!sh) return;
    var rail = sh.querySelector('.hs-body > #hs-rail');
    var toggle = sh.querySelector('.hs-topbar-toggle');
    if (!rail || !toggle || toggle.__railBound) return;
    toggle.__railBound = true;
    var timer = null;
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
      timer = setTimeout(function () { if (!toggle.matches(':hover')) close(); }, 220);
    });
    toggle.addEventListener('pointerleave', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { if (!rail.matches(':hover')) close(); }, 220);
    });
    rail.addEventListener('focusin', open);
    rail.addEventListener('focusout', function (ev) { if (!rail.contains(ev.relatedTarget)) close(); });
  }
  function applyTheme(theme) {
    var html = document.documentElement;
    html.setAttribute('data-theme', theme);
    html.style.colorScheme = theme === 'qoder-dark' ? 'dark' : 'light';
    try { localStorage.setItem(THEME_KEY, theme); } catch (err) { /* 降级：存储或初始化不可用时忽略，不阻塞主流程 */ }
  }
  function initShell() {
    var sh = shellEl(); if (!sh) return;
    applyLayout(sh);
    bindRail(sh);
    var collapsed = false;
    try { collapsed = localStorage.getItem(RAIL_KEY) === '1'; } catch (err) { /* 降级：存储或初始化不可用时忽略，不阻塞主流程 */ }
    if (!isMobile()) setCollapsed(sh, collapsed);
  }
  try {
    var savedTheme = localStorage.getItem(THEME_KEY);
    if (savedTheme === 'qoder-dark' || savedTheme === 'qoder') applyTheme(savedTheme);
  } catch (err) { /* 降级：存储或初始化不可用时忽略，不阻塞主流程 */ }
  document.addEventListener('click', function (e) {
    var trigger = e.target.closest ? e.target.closest('[data-menu-trigger]') : null;
    if (trigger) {
      e.preventDefault(); e.stopPropagation();
      var box = trigger.parentElement;
      var menu = box && box.querySelector('.hs-menu-positioner');
      if (!menu) return;
      var wasOpen = !menu.hidden;
      closeMenus(menu);
      menu.hidden = wasOpen;
      trigger.setAttribute('aria-expanded', wasOpen ? 'false' : 'true');
      return;
    }
    if (!(e.target.closest && e.target.closest('.hs-menu-positioner'))) closeMenus(null);
    var action = e.target.closest ? e.target.closest('[data-shell-action]') : null;
    if (!action) {
      var group = e.target.closest ? e.target.closest('[data-nav-group]') : null;
      if (group) {
        var children = group.parentElement && group.parentElement.querySelector('.hs-nav-children');
        if (children) {
          var opened = children.classList.toggle('is-open');
          group.setAttribute('aria-expanded', opened ? 'true' : 'false');
          var chev = group.querySelector('.hs-nav-chevron');
          if (chev) chev.classList.toggle('is-closed', !opened);
        }
      }
      return;
    }
    var sh = shellEl(); if (!sh) return;
    var act = action.getAttribute('data-shell-action');
    if (act === 'rail-toggle') {
      if (isMobile()) { openDrawer(sh, sh.querySelector('.hs-drawer').getAttribute('data-open') !== 'true'); }
      else { var rail = sh.querySelector('.hs-body > #hs-rail'); setCollapsed(sh, rail.getAttribute('data-collapsed') !== 'true'); }
    } else if (act === 'drawer-close') {
      openDrawer(sh, false);
    } else if (act === 'theme-toggle') {
      applyTheme(document.documentElement.getAttribute('data-theme') === 'qoder-dark' ? 'qoder' : 'qoder-dark');
    }
  });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeMenus(null); openDrawer(shellEl(), false); } });
  window.addEventListener('resize', function () { applyLayout(shellEl()); });
  document.addEventListener('DOMContentLoaded', initShell);
  if (document.readyState !== 'loading') initShell();

  function swap(url, push) {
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
  // ---- 页面套件增强：ManagedTable（搜索/排序/分页/列显隐/导出 CSV）+ 弹窗 + 行内动作表单 ----
  function tableSortValue(row, key) {
    var cell = row.querySelector('td[data-field="' + key + '"]');
    return cell ? cell.textContent.trim().toLowerCase() : '';
  }
  function buildTableApply(deps) {
    var wrap = deps.wrap, tbody = deps.tbody, allRows = deps.allRows, state = deps.state;
    var countEl = deps.countEl, nav = deps.nav, emptyState = deps.emptyState, id = deps.id;
    return function apply() {
      var q = state.query.trim().toLowerCase();
      state.filtered = allRows.filter(function (r) { return !q || ((r.getAttribute('data-search') || r.textContent || '').toLowerCase()).indexOf(q) >= 0; });
      if (state.sortKey) {
        state.filtered.sort(function (a, b) {
          var av = tableSortValue(a, state.sortKey), bv = tableSortValue(b, state.sortKey);
          var an = parseFloat(av.replace(/[^0-9.-]/g, '')), bn = parseFloat(bv.replace(/[^0-9.-]/g, ''));
          var cmp = (!isNaN(an) && !isNaN(bn) && /^[0-9.,\-\s]+$/.test(av) && /^[0-9.,\-\s]+$/.test(bv)) ? (an - bn) : av.localeCompare(bv, 'zh-CN');
          return cmp * state.sortDir;
        });
      }
      var total = state.filtered.length;
      var pages = Math.max(1, Math.ceil(total / state.size));
      if (state.page > pages) state.page = pages;
      var start = (state.page - 1) * state.size;
      var pageRows = state.filtered.slice(start, start + state.size);
      allRows.forEach(function (r) { r.style.display = 'none'; });
      pageRows.forEach(function (r) { r.style.display = ''; tbody.appendChild(r); });
      if (emptyState) emptyState.hidden = total > 0;
      var tbl = wrap.querySelector('[data-table-surface]'); if (tbl) tbl.style.display = total > 0 ? '' : 'none';
      var foot = wrap.querySelector('[data-table-footer]'); if (foot) foot.style.display = total > 0 ? '' : 'none';
      if (countEl) countEl.textContent = '共 ' + total + ' 条 · 第 ' + state.page + '/' + pages + ' 页';
      if (nav) {
        var html = '<button type="button" class="hs-pag-btn" data-page-prev="' + id + '"' + (state.page <= 1 ? ' disabled' : '') + '>上一页</button>';
        for (var p = 1; p <= pages; p++) html += '<button type="button" class="hs-pag-item" data-page-item="' + p + '" data-pag-for="' + id + '"' + (p === state.page ? ' data-selected="1" aria-current="page"' : '') + '>' + p + '</button>';
        html += '<button type="button" class="hs-pag-btn" data-page-next="' + id + '"' + (state.page >= pages ? ' disabled' : '') + '>下一页</button>';
        nav.innerHTML = html;
      }
      wrap.querySelectorAll('th[data-col-key]').forEach(function (th) {
        if (!th.querySelector('.table__sort')) return;
        th.removeAttribute('data-sort-dir');
        th.removeAttribute('aria-sort');
        var ind = th.querySelector('.table__sort-indicator');
        if (ind) ind.textContent = '↕';
        if (th.getAttribute('data-col-key') === state.sortKey) {
          var dir = state.sortDir > 0 ? 'asc' : 'desc';
          th.setAttribute('data-sort-dir', dir);
          th.setAttribute('aria-sort', dir === 'asc' ? 'ascending' : 'descending');
          if (ind) ind.textContent = dir === 'asc' ? '▲' : '▼';
        }
      });
    };
  }
  function bindTableEvents(deps) {
    var wrap = deps.wrap, state = deps.state, search = deps.search, id = deps.id, apply = deps.apply;
    if (search) search.addEventListener('input', function () { state.query = search.value; state.page = 1; apply(); });
    wrap.addEventListener('click', function (e) {
      var th = e.target.closest ? e.target.closest('th[data-col-key]') : null;
      if (th && th.querySelector('.table__sort')) { var k = th.getAttribute('data-col-key'); if (state.sortKey === k) state.sortDir = -state.sortDir; else { state.sortKey = k; state.sortDir = 1; } apply(); }
      var tr = e.target.closest ? e.target.closest('tr.table__row') : null;
      if (tr) { wrap.querySelectorAll('tr.table__row').forEach(function (r) { r.setAttribute('data-state', 'idle'); r.tabIndex = -1; }); tr.setAttribute('data-state', 'selected'); tr.tabIndex = 0; }
    });
    wrap.addEventListener('change', function (e) {
      var cb = e.target.closest ? e.target.closest('[data-col-toggle]') : null;
      if (!cb) return;
      var key = cb.getAttribute('data-col-toggle');
      wrap.querySelectorAll('th[data-col-key="' + key + '"], td[data-field="' + key + '"]').forEach(function (el) { el.style.display = cb.checked ? '' : 'none'; });
    });
    var psBtn = wrap.querySelector('[data-page-size-trigger]');
    if (psBtn) psBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      var box = psBtn.parentElement;
      var old = box.querySelector('.hs-page-size-menu'); if (old) { old.remove(); return; }
      var menu = document.createElement('div'); menu.className = 'hs-select-content hs-page-size-menu';
      [10, 20, 50, 100].forEach(function (n) {
        var item = document.createElement('button'); item.type = 'button'; item.className = 'hs-select-item' + (n === state.size ? ' is-selected' : ''); item.textContent = n + ' 条/页';
        item.addEventListener('click', function () { state.size = n; state.page = 1; var lab = wrap.querySelector('[data-page-size-label]'); if (lab) lab.textContent = n + ' 条/页'; menu.remove(); apply(); });
        menu.appendChild(item);
      });
      box.appendChild(menu);
    });
    var exp = wrap.querySelector('[data-export-trigger]');
    if (exp) exp.addEventListener('click', function () {
      var cols = Array.prototype.slice.call(wrap.querySelectorAll('th[data-col-key]')).filter(function (th) { return th.style.display !== 'none'; });
      var keys = cols.map(function (th) { return th.getAttribute('data-col-key'); });
      var lines = [cols.map(function (th) { return '"' + (th.textContent || '').replace(/[\u25b2\u25bc\u2195]/g, '').replace(/"/g, '""') + '"'; }).join(',')];
      state.filtered.forEach(function (r) {
        lines.push(keys.map(function (k) { var c = r.querySelector('td[data-field="' + k + '"]'); return '"' + (c ? c.textContent.trim().replace(/"/g, '""') : '') + '"'; }).join(','));
      });
      var blob = new Blob(['\\ufeff' + lines.join('\\r\\n')], { type: 'text/csv;charset=utf-8' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = wrap.getAttribute('data-export') || 'export.csv'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    });
  }
  function initManagedTable(wrap) {
    if (wrap.__tblInit) return;
    wrap.__tblInit = true;
    var id = wrap.getAttribute('data-table-id');
    var tbody = wrap.querySelector('.table__body');
    var allRows = Array.prototype.slice.call(tbody.querySelectorAll('tr.table__row'));
    var state = { page: 1, size: Number(wrap.getAttribute('data-page-size')) || 20, query: '', sortKey: '', sortDir: 1, filtered: allRows.slice() };
    var defaultSort = wrap.getAttribute('data-default-sort');
    if (defaultSort) { var sp = defaultSort.split(':'); state.sortKey = sp[0]; state.sortDir = sp[1] === 'desc' ? -1 : 1; }
    var search = wrap.querySelector('[data-table-search]');
    var countEl = wrap.querySelector('[data-table-count]');
    var nav = wrap.querySelector('[data-pag]');
    var emptyState = wrap.querySelector('[data-empty-state]');
    var apply = buildTableApply({ wrap: wrap, tbody: tbody, allRows: allRows, state: state, countEl: countEl, nav: nav, emptyState: emptyState, id: id });
    wrap.__applyTable = apply;
    wrap.__gotoPage = function (p) { state.page = p; apply(); };
    bindTableEvents({ wrap: wrap, state: state, search: search, id: id, apply: apply });
    apply();
  }
  function initPopoverTriggers(root) {
    (root || document).querySelectorAll('[data-popover-trigger]').forEach(function (t) {
      if (t.__popInit) return; t.__popInit = true;
      t.addEventListener('click', function (e) {
        e.stopPropagation();
        var box = t.parentElement; var pop = box.querySelector('[data-popover]'); if (!pop) return;
        var open = pop.hidden; document.querySelectorAll('[data-popover]').forEach(function (p) { p.hidden = true; }); pop.hidden = !open; t.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    });
  }
  function initTables(root) {
    (root || document).querySelectorAll('[data-managed-table]').forEach(initManagedTable);
    initPopoverTriggers(root);
  }
  function initDialogs(root) {
    (root || document).querySelectorAll('[data-dialog-open]').forEach(function (b) {
      if (b.__dlgInit) return; b.__dlgInit = true;
      b.addEventListener('click', function (e) {
        e.preventDefault();
        var d = document.querySelector('[data-dialog="' + b.getAttribute('data-dialog-open') + '"]'); if (!d) return;
        d.hidden = false; var f = d.querySelector('input:not([type=hidden]),textarea,select'); if (f) setTimeout(function () { f.focus(); }, 30);
      });
    });
    (root || document).querySelectorAll('[data-dialog-close]').forEach(function (b) {
      if (b.__dlgInit) return; b.__dlgInit = true;
      b.addEventListener('click', function () { var d = b.closest('[data-dialog]'); if (d) d.hidden = true; });
    });
    (root || document).querySelectorAll('[data-action="archive"]').forEach(function (b) {
      if (b.__arcInit) return; b.__arcInit = true;
      b.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        var f = document.querySelector('form[data-inline-form="archive:' + b.getAttribute('data-id') + '"]'); if (f) f.submit();
      });
    });
  }
  function initPage(root) {
    initTables(root); initDialogs(root);
    (root || document).querySelectorAll('[data-project-select]').forEach(function (s) {
      if (s.__psInit) return; s.__psInit = true;
      s.addEventListener('change', function () {
        var base = s.getAttribute('data-route') || location.pathname;
        location.href = base + (s.value ? '?project=' + encodeURIComponent(s.value) : '');
      });
    });
  }
  document.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-page-prev],[data-page-next],[data-page-item]') : null;
    if (!btn) { if (!(e.target.closest && e.target.closest('[data-page-size-trigger]'))) document.querySelectorAll('.hs-page-size-menu').forEach(function (m) { m.remove(); }); return; }
    var tid = btn.getAttribute('data-page-prev') || btn.getAttribute('data-page-next') || btn.getAttribute('data-pag-for');
    var wrap = document.querySelector('[data-managed-table][data-table-id="' + tid + '"]'); if (!wrap || !wrap.__applyTable) return;
    var st = wrap.__state || null;
    // page state 保存在闭包里，通过合成控件调用：读当前页文本
    var cur = wrap.querySelector('[data-table-count]'); var m = cur && cur.textContent.match(/第 (\\d+)\\/(\\d+)/); var page = m ? Number(m[1]) : 1; var pages = m ? Number(m[2]) : 1;
    if (btn.hasAttribute('data-page-prev')) page = Math.max(1, page - 1);
    else if (btn.hasAttribute('data-page-next')) page = Math.min(pages, page + 1);
    else page = Number(btn.getAttribute('data-page-item')) || 1;
    if (wrap.__gotoPage) wrap.__gotoPage(page);
  });
  try { window.__kaiwuInitPage = initPage;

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
      a.appendChild(tabSvg(t.icon || pIcon)); var sp = document.createElement('span'); sp.className = 'hs-tab-name'; sp.textContent = t.title; a.appendChild(sp); d.appendChild(a);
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


  function initDetailTabs(){
    var tabs = Array.prototype.slice.call(document.querySelectorAll('[data-detail-tab]')); if(!tabs.length) return;
    tabs.forEach(function(btn){
      if(btn.__bound) return; btn.__bound = true;
      btn.addEventListener('click', function(){
        var key = btn.getAttribute('data-detail-tab');
        tabs.forEach(function(b){ var on = b === btn; b.setAttribute('data-selected', on ? '1' : '0'); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
        document.querySelectorAll('[data-detail-panel]').forEach(function(panel){ panel.hidden = panel.getAttribute('data-detail-panel') !== key; });
      });
    });
  }
  function initComponentSearch(){
    var input = document.querySelector('[data-cc-search]'); if(!input || input.__bound) return; input.__bound = true;
    function apply(){
      var kw = (input.value || '').trim().toLowerCase();
      var cards = Array.prototype.slice.call(document.querySelectorAll('.hs-cc-card[data-search]'));
      cards.forEach(function(card){
        var on = !kw || (card.getAttribute('data-search') || '').indexOf(kw) >= 0;
        card.hidden = !on;
      });
      document.querySelectorAll('.hs-cc-group').forEach(function(grp){
        var any = Array.prototype.some.call(grp.querySelectorAll('.hs-cc-card[data-search]'), function(c){ return !c.hidden; });
        grp.hidden = !any;
      });
      var empty = document.querySelector('[data-cc-empty]'); if(empty) empty.hidden = cards.some(function(c){ return !c.hidden; });
      var rec = document.querySelector('[aria-labelledby="hs-cc-group-recipes"]'); if(rec && kw) rec.hidden = true; else if(rec) rec.hidden = false;
    }
    input.addEventListener('input', apply);
    var clear = document.querySelector('[data-cc-clear]'); if(clear) clear.addEventListener('click', function(){ input.value = ''; apply(); input.focus(); });
    apply();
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
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function(){ initTabs(); initHelpAnchors(); initComponentSearch(); initDetailTabs(); initPage(); });
  else { initTabs(); initHelpAnchors(); initComponentSearch(); initDetailTabs(); initPage(); }
 document.addEventListener('DOMContentLoaded', function () { initPage(document); }); if (document.readyState !== 'loading') initPage(document); } catch (err) { /* 降级：存储或初始化不可用时忽略，不阻塞主流程 */ }
})();
`;
