// C05 应用宿主 · 统一 HTTP 运行时（唯一进程、同源页面 + /api；项目按目录发现、按剖面挂载）
// 零框架、零构建：Node 原生 http + A01 VNode + A08 字符串宿主 + A10 设计令牌 CSS + F04/D09 会话权限。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createJsonFileStore } from '#e04';
import { renderVNodeToString, escapeHtml } from '#a08';
import { h } from '#a01';
import { discoverProjects, applyMount, SECTIONS } from './discover.mjs';
import { createAuth, SESSION_COOKIE, parseCookies } from './auth.mjs';
import { icon, SECTION_LABEL } from './shell.mjs';
import { renderShellWithPort, normalizePageModel, buildNoticePageModel, ShellContractError } from './shell-port.mjs';
import { wrapStandaloneResponse } from './switcher.mjs';
import { resolveRequestId, createLogger } from '#h01';
import { ActionError, toActionError, toActionErrorBody } from './action-errors.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

export class HostError extends Error {
  constructor(status, message, code) {
    super(message);
    this.name = 'HostError';
    this.status = status;
    if (code) this.code = code;
  }
}

function httpError(status, message, code) {
  return new HostError(status, message, code);
}

export function resolveProfile(config, projects, profileName, { onlyExisting = false } = {}) {
  if (!profileName || profileName === 'dev') {
    return { profileName: 'dev', title: config.apps?.dev?.title ?? '开发入口', projects: projects.map((p) => ({ ...p, sections: SECTIONS })) };
  }
  const profile = config.apps?.[profileName];
  if (!profile) throw new Error(`未知装配剖面：${profileName}（可用：dev、${Object.keys(config.apps ?? {}).filter((k) => k !== 'dev').join('、')}）`);
  let mount = profile.mount ?? [];
  if (onlyExisting) mount = mount.filter((m) => projects.some((p) => p.id === m.project));
  const mounted = applyMount(projects, mount);
  if (!mounted.length) throw new Error(`剖面 ${profileName} 没有可挂载的项目`);
  return { profileName, title: profile.title ?? profileName, projects: mounted };
}

function buildIconSprite(platformDir) {
  const dir = path.join(platformDir, 'design-system/A10_design_system/icons/svg');
  if (!fs.existsSync(dir)) return '';
  const parts = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.svg')).sort()) {
    const raw = fs.readFileSync(path.join(dir, file), 'utf8');
    const inner = raw.replace(/^[\s\S]*?<svg[^>]*>/i, '').replace(/<\/svg>\s*$/i, '').trim();
    const id = file.replace(/\.svg$/, '');
    parts.push(`<symbol id="icon-${id}" viewBox="0 0 24 24">${inner}</symbol>`);
  }
  // 原壳顶栏主题动作图标（lucide sun）；原图标集未纳入时在此补齐
  if (!parts.some((p) => p.includes('id="icon-sun"'))) {
    parts.push('<symbol id="icon-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2"></path><path d="M12 20v2"></path><path d="m4.93 4.93 1.41 1.41"></path><path d="m17.66 17.66 1.41 1.41"></path><path d="M2 12h2"></path><path d="M20 12h2"></path><path d="m6.34 17.66-1.41 1.41"></path><path d="m19.07 4.93-1.41 1.41"></path></symbol>');
  }
  return parts.join('');
}

function readCss(platformDir, projects) {
  const a10 = path.join(platformDir, 'design-system/A10_design_system');
  const files = [
    path.join(a10, 'tokens/generated/tokens.css'),
    path.join(a10, 'tokens/generated/themes.css'),
  ];
  // 标准组件外观（A10 components/<name>/default/look.css）：统一宿主直接消费声明式组件的类名，不再只靠旧 hs-* 桥接样式
  const compRoot = path.join(a10, 'components');
  if (fs.existsSync(compRoot)) {
    for (const name of fs.readdirSync(compRoot).sort()) {
      const look = path.join(compRoot, name, 'default/look.css');
      if (fs.existsSync(look)) files.push(look);
    }
  }
  files.push(
    path.join(here, 'assets/app.css'),
    path.join(here, 'assets/headless-console.css'),
    path.join(here, 'assets/shell-bridge.css'),
  );
  let css = '';
  for (const f of files) {
    if (fs.existsSync(f)) css += `\n/* ${path.basename(f)} */\n${fs.readFileSync(f, 'utf8')}\n`;
  }
  css += `\n/* 主题：驾驶舱绿灰（A10 themes/cockpit） */\n:root{color-scheme:light}\n`;
  for (const p of projects) {
    if (p.styleFile && fs.existsSync(p.styleFile)) css += `\n/* project:${p.id} */\n${fs.readFileSync(p.styleFile, 'utf8')}\n`;
  }
  return css;
}

const CLIENT_JS = `// 应用壳交互（原无头五区 console 壳等价增强）：侧栏收放/悬停浮层 + 手机抽屉 + 菜单 + 深浅色 + 同壳项目切换 + 确认提示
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
  function initTables(root) {
    (root || document).querySelectorAll('[data-managed-table]').forEach(function (wrap) {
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
      function sortValue(row, key) {
        var cell = row.querySelector('td[data-field="' + key + '"]');
        return cell ? cell.textContent.trim().toLowerCase() : '';
      }
      function apply() {
        var q = state.query.trim().toLowerCase();
        state.filtered = allRows.filter(function (r) { return !q || ((r.getAttribute('data-search') || r.textContent || '').toLowerCase()).indexOf(q) >= 0; });
        if (state.sortKey) {
          state.filtered.sort(function (a, b) {
            var av = sortValue(a, state.sortKey), bv = sortValue(b, state.sortKey);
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
      }
      wrap.__applyTable = apply;
      wrap.__gotoPage = function (p) { state.page = p; apply(); };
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
      apply();
    });
    (root || document).querySelectorAll('[data-popover-trigger]').forEach(function (t) {
      if (t.__popInit) return; t.__popInit = true;
      t.addEventListener('click', function (e) {
        e.stopPropagation();
        var box = t.parentElement; var pop = box.querySelector('[data-popover]'); if (!pop) return;
        var open = pop.hidden; document.querySelectorAll('[data-popover]').forEach(function (p) { p.hidden = true; }); pop.hidden = !open; t.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    });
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

function loginHtml({ csrf, next, error, config, projects }) {
  const brand = config.design?.theme ?? 'cockpit';
  const appTitle = config.name ?? '开物';
  const demo = projects.length ? projects.map((p) => p.title).join(' / ') : '开物';
  const body = h('div', { class: 'app-login-wrap' }, [
    h('div', { class: 'app-login-card' }, [
      h('div', { class: 'app-login-brand' }, [
        h('div', { class: 'app-login-logo' }, icon('layers')),
        h('div', {}, [h('h1', {}, appTitle), h('p', {}, `分层底座 · 统一装配（${demo}）`)]),
      ]),
      error ? h('div', { class: 'hs-alert is-danger' }, [h('div', { class: 'hs-alert-title' }, '登录失败'), h('div', { class: 'hs-alert-desc' }, error)]) : null,
      h('form', { method: 'post', action: '/login', class: 'app-form' }, [
        h('input', { type: 'hidden', name: '_csrf', value: csrf }),
        h('input', { type: 'hidden', name: '_next', value: next || '/' }),
        h('label', { class: 'app-field' }, [h('span', { class: 'app-field-label' }, '账号'), h('input', { class: 'app-input', name: 'username', autocomplete: 'username', required: true, autofocus: true, placeholder: 'admin' })]),
        h('label', { class: 'app-field' }, [h('span', { class: 'app-field-label' }, '密码'), h('input', { class: 'app-input', type: 'password', name: 'password', autocomplete: 'current-password', required: true, placeholder: '••••••••' })]),
        h('button', { type: 'submit', class: 'hs-btn is-primary is-lg app-login-submit' }, '登录'),
      ]),
      h('p', { class: 'app-login-hint' }, '首次启动的管理员初始密码见终端输出；首次登录后须先修改密码。'),
    ]),
  ]);
  return `<!doctype html><html lang="zh-CN" data-brand="${escapeHtml(brand)}" data-theme="qoder" data-tokens="qoder" data-density="comfortable" data-texture="glass" style="color-scheme: light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>登录 · ${escapeHtml(appTitle)}</title><link rel="stylesheet" href="/assets/app.css"></head><body class="app-login-body">${renderVNodeToString(body)}<svg class="app-sprite" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">${spriteTagCache}</svg></body></html>`;
}

let spriteTagCache = '';

function accountPasswordHtml({ csrf, next, error, config, forced }) {
  const brand = config.design?.theme ?? 'cockpit';
  const appTitle = config.name ?? '开物';
  const body = h('div', { class: 'app-login-wrap' }, [
    h('div', { class: 'app-login-card' }, [
      h('div', { class: 'app-login-brand' }, [
        h('div', { class: 'app-login-logo' }, icon('layers')),
        h('div', {}, [h('h1', {}, appTitle), h('p', {}, forced ? '首次登录须修改初始密码' : '修改本人密码')]),
      ]),
      error ? h('div', { class: 'hs-alert is-danger' }, [h('div', { class: 'hs-alert-title' }, '修改失败'), h('div', { class: 'hs-alert-desc' }, error)]) : null,
      h('form', { method: 'post', action: '/account/password', class: 'app-form' }, [
        h('input', { type: 'hidden', name: '_csrf', value: csrf }),
        h('input', { type: 'hidden', name: '_next', value: next || '/' }),
        h('label', { class: 'app-field' }, [h('span', { class: 'app-field-label' }, '当前密码'), h('input', { class: 'app-input', type: 'password', name: 'current', autocomplete: 'current-password', required: true, autofocus: true })]),
        h('label', { class: 'app-field' }, [h('span', { class: 'app-field-label' }, '新密码（至少 6 位）'), h('input', { class: 'app-input', type: 'password', name: 'next', autocomplete: 'new-password', required: true, minlength: 6 })]),
        h('label', { class: 'app-field' }, [h('span', { class: 'app-field-label' }, '确认新密码'), h('input', { class: 'app-input', type: 'password', name: 'confirm', autocomplete: 'new-password', required: true, minlength: 6 })]),
        h('button', { type: 'submit', class: 'hs-btn is-primary is-lg app-login-submit' }, '保存并继续'),
      ]),
    ]),
  ]);
  return `<!doctype html><html lang="zh-CN" data-brand="${escapeHtml(brand)}" data-theme="qoder" data-tokens="qoder" data-density="comfortable" data-texture="glass" style="color-scheme: light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>修改密码 · ${escapeHtml(appTitle)}</title><link rel="stylesheet" href="/assets/app.css"></head><body class="app-login-body">${renderVNodeToString(body)}<svg class="app-sprite" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">${spriteTagCache}</svg></body></html>`;
}

function documentHtml({ title, config, body, sprite, project = null }) {
  const brand = project?.appearance ?? config.design?.theme ?? 'standard';
  const shellKind = project?.shell ?? config.design?.shell ?? 'console';
  const appTitle = config.name ?? '开物';
  const shellLook = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../design-system/A10_design_system/shells', shellKind, 'look.css');
  const shellCssLink = shellKind !== 'console' && fs.existsSync(shellLook)
    ? `<link rel="stylesheet" href="/framework/a10/shells/${escapeHtml(shellKind)}/look.css">`
    : '';
  return `<!doctype html><html lang="zh-CN" data-brand="${escapeHtml(brand)}" data-shell="${escapeHtml(shellKind)}" data-theme="qoder" data-tokens="qoder" data-density="comfortable" data-texture="glass" style="color-scheme: light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} · ${escapeHtml(appTitle)}</title>${shellCssLink}<link rel="stylesheet" href="/assets/app.css"></head><body><svg class="app-sprite" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">${sprite}</svg><div id="app">${renderVNodeToString(body)}</div><script src="/assets/app.js" defer></script></body></html>`;
}

function redirect(res, location, status = 303) {
  res.writeHead(status, { Location: location });
  res.end();
}
function send(res, status, contentType, body, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'SAMEORIGIN',
    'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'self'; form-action 'self'",
    ...extraHeaders,
  });
  res.end(body);
}

function readBody(req, limit = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(httpError(413, '请求体过大')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function parseForm(req, raw) {
  const ct = String(req.headers['content-type'] ?? '');
  if (ct.includes('application/json')) {
    try { return JSON.parse(raw || '{}'); } catch { throw httpError(400, 'JSON 格式错误'); }
  }
  const out = {};
  for (const [k, v] of new URLSearchParams(raw)) {
    if (k in out) { out[k] = [].concat(out[k], v); } else out[k] = v;
  }
  return out;
}

function withFlash(url, key, message) {
  const u = new URL(url, 'http://local');
  u.searchParams.set(key, message);
  if (key === 'flash') u.searchParams.delete('error');
  if (key === 'error') u.searchParams.delete('flash');
  return `${u.pathname}${u.search}`;
}

function safeNext(value) {
  const s = String(value ?? '/');
  return s.startsWith('/') && !s.startsWith('//') ? s : '/';
}

export async function createAppHost({ rootDir, config, profileName = 'dev', dataDir, projectDataRoot, host = '0.0.0.0', port, onlyExisting = false, quiet = false, initialAdminPassword, requireInitialPasswordChange, now } = {}) {
  const platformDir = path.join(rootDir, 'platform');
  const projectsRoot = path.join(rootDir, 'projects');
  const globalDataDir = dataDir || process.env.KAIWU_DATA_DIR || path.join(rootDir, '.local', 'app-data');
  const discovery = discoverProjects(projectsRoot);
  if (discovery.errors.length && !quiet) for (const e of discovery.errors) console.error(`[项目发现] ${e}`);
  const profile = resolveProfile(config, discovery.projects, profileName, { onlyExisting });
  const mounted = profile.projects;
  const mountedById = new Map(mounted.map((p) => [p.id, p]));
  const auth = createAuth({ dataDir: globalDataDir, initialPassword: initialAdminPassword, mustChangeOnInit: requireInitialPasswordChange, now });
  if (auth.initialAdminPassword && !quiet) {
    console.log(`[初始化] 管理员账号 admin 的初始随机密码：${auth.initialAdminPassword}（仅本次输出；首次登录后须修改密码）`);
  }
  const logger = createLogger({ name: 'kaiwu-host', level: quiet ? 'error' : 'info' });
  const stores = new Map();
  const servers = new Map();
  const viewCache = new Map();

  for (const project of mounted) {
    const serverPath = project.serverFile;
    let mod = {};
    if (serverPath) {
      try {
        mod = (await import(pathToFileURL(serverPath).href)).default ?? {};
      } catch (e) {
        throw new Error(`项目 ${project.id} 的 server.mjs 加载失败：${e.message}`);
      }
    }
    servers.set(project.id, mod);
    const storeDir = projectDataRoot ? path.join(projectDataRoot, project.id) : project.dataDir;
    stores.set(project.id, createJsonFileStore({ dir: storeDir, seed: mod.seed ?? {} }));
  }

  const sprite = buildIconSprite(platformDir);
  spriteTagCache = `<svg class="app-sprite" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">${sprite}</svg>`;
  const css = readCss(platformDir, mounted);

  async function loadView(page) {
    if (viewCache.has(page.viewFile)) return viewCache.get(page.viewFile);
    const mod = await import(pathToFileURL(page.viewFile).href);
    const fn = mod.default ?? mod.view;
    if (typeof fn !== 'function') throw new Error(`页面未导出默认视图函数：${page.viewFile}`);
    viewCache.set(page.viewFile, fn);
    return fn;
  }

  function baseCtx({ session, project, page, query = {}, extra = [], pathname, requestId = '', ip = '' }) {
    const db = stores.get(project.id);
    const section = page?.section ?? 'business';
    const ctx = {
      project,
      projects: mounted,
      page,
      module: page ? project.modules.find((m) => m.id === page.moduleId) : null,
      section,
      user: session.user,
      role: session.role,
      session,
      db,
      query,
      extra,
      path: pathname,
      requestId,
      ip,
      auth,
      config,
      profile: profile.profileName,
      can: (act, sec = section) => auth.can(session, sec, act),
      require: (act, sec = section) => {
        if (!auth.can(session, sec, act)) throw httpError(403, '无权执行该操作');
      },
      // 统一审计出口：字段口径由宿主固定（actor/role/project/action/result/ip/requestId），项目只传动作与描述。
      audit: (action, detail, extraAudit = {}) => {
        auth.audit({
          actor: session.user.username,
          role: session.role?.id ?? session.user.role ?? '',
          project: project.id,
          action: `${project.id}.${action}`,
          detail: String(detail ?? ''),
          result: 'ok',
          ip,
          requestId,
          ...extraAudit,
        });
      },
      flash: { message: query.flash ?? '', error: query.error ?? '' },
    };
    return ctx;
  }

  /** 动作访问策略（默认拒绝）：必须显式声明 require:[动作,分区] 或 self:true（仅认证即可）。 */
  function assertActionGuard(def, actionName, session) {
    if (def.self === true) return;
    if (Array.isArray(def.require) && def.require.length === 2) {
      const [act, sec] = def.require;
      if (typeof act === 'string' && typeof sec === 'string' && auth.can(session, sec, act)) return;
      throw httpError(403, '无权执行该操作', 'FORBIDDEN');
    }
    throw httpError(403, `动作未声明访问策略：${actionName}`, 'FORBIDDEN');
  }

  function resolveAction(project, actionName) {
    const server = servers.get(project.id);
    const raw = server.actions?.[actionName];
    if (typeof raw === 'function') return { run: raw };
    if (raw && typeof raw === 'object' && typeof raw.run === 'function') return raw;
    return null;
  }

  function auditFailure({ session, project, actionName, aerr, ip, requestId }) {
    auth.audit({
      actor: session?.user?.username ?? 'system',
      role: session?.role?.id ?? '',
      project: project?.id ?? '',
      action: `${project?.id ?? ''}.${actionName || 'unknown'}`,
      detail: aerr.message,
      result: aerr.status === 403 || aerr.status === 401 ? 'denied' : 'fail',
      code: aerr.code,
      ip,
      requestId,
    });
  }

  function visibleMounted(session) {
    return mounted.map((p) => {
      const modules = p.modules
        .filter((m) => auth.can(session, m.section, 'view'))
        .map((m) => ({ ...m, pages: m.pages.filter((pg) => !pg.hidden) }))
        .filter((m) => m.pages.length > 0);
      return { ...p, modules, pages: modules.flatMap((m) => m.pages) };
    });
  }

  async function renderPage({ res, session, project, page, query, extra, pathname, flashOverride, status = 200 }) {
    const view = await loadView(page);
    const ctx = baseCtx({ session, project, page, query, extra, pathname });
    if (flashOverride) ctx.flash = flashOverride;
    let content;
    try {
      content = await view(ctx);
    } catch (e) {
      if (e instanceof HostError) {
        const noticeModel = buildNoticePageModel({ page, title: '无权访问', content: h('div', { class: 'app-card' }, e.message) });
        const noticeBody = renderShellWithPort({ platformDir, mounted: visibleMounted(session), currentProject: project, currentPage: page, title: '无权访问', session, profileName: profile.profileName, flash: { error: e.message }, pageModel: noticeModel });
        send(res, e.status, 'text/html; charset=utf-8', documentHtml({ title: '无权访问', config, project, body: noticeBody, sprite }));
        return;
      }
      if (e instanceof ShellContractError) { send(res, 500, 'text/plain; charset=utf-8', `壳契约错误：${e.message}`); return; }
      throw e;
    }
    let pageModel;
    try { pageModel = normalizePageModel(page, content); } catch (e) {
      if (e instanceof ShellContractError) { send(res, 500, 'text/plain; charset=utf-8', `页面模型错误：${e.message}`); return; }
      throw e;
    }
    const shellMounted = visibleMounted(session);
    const currentProject = shellMounted.find((p) => p.id === project.id) ?? project;
    const shellTitle = pageModel.title || page.title;
    let body;
    try {
      body = renderShellWithPort({
        platformDir,
        mounted: shellMounted,
        currentProject,
        currentPage: page,
        title: shellTitle,
        session,
        profileName: profile.profileName,
        flash: ctx.flash,
        query,
        pageModel,
      });
    } catch (e) {
      if (e instanceof ShellContractError) { send(res, 500, 'text/plain; charset=utf-8', `壳契约错误：${e.message}`); return; }
      throw e;
    }
    send(res, status, 'text/html; charset=utf-8', documentHtml({ title: shellTitle, config, body, sprite, project }));
  }

  async function handleAction({ req, res, session, project, page, input, query, pathname, extra, requestId, ip }) {
    const actionName = String(input._action ?? '');
    const def = resolveAction(project, actionName);
    if (!def) {
      const aerr = toActionError(httpError(404, `项目 ${project.id} 未登记动作：${actionName}`));
      auditFailure({ session, project, actionName, aerr, ip, requestId });
      throw new ActionError(aerr.code, aerr.message);
    }
    const ctx = baseCtx({ session, project, page, query, extra, pathname, requestId, ip });
    let result;
    try {
      assertActionGuard(def, actionName, session);
      result = await def.run({ ctx, input, query });
    } catch (e) {
      const aerr = toActionError(e);
      auditFailure({ session, project, actionName, aerr, ip, requestId });
      if (String(req.headers.accept ?? '').includes('application/json')) {
        send(res, aerr.status, 'application/json; charset=utf-8', JSON.stringify(toActionErrorBody(aerr, { requestId })));
        return;
      }
      redirect(res, withFlash(input._next || pathname, 'error', aerr.message));
      return;
    }
    if (result && result.redirect) {
      redirect(res, result.redirect);
      return;
    }
    const message = result?.message ?? '已保存';
    if (result?.ok === false) {
      redirect(res, withFlash(input._next || pathname, 'error', result.error ?? '操作失败'));
      return;
    }
    redirect(res, withFlash(input._next || pathname, 'flash', message));
  }

  async function handleApi({ req, res, session, project, actionName, input, query, requestId, ip }) {
    const def = resolveAction(project, actionName);
    if (!def) {
      const aerr = { code: 'NOT_FOUND', status: 404, message: `未登记动作：${actionName}` };
      auditFailure({ session, project, actionName, aerr, ip, requestId });
      send(res, 404, 'application/json; charset=utf-8', JSON.stringify(toActionErrorBody(aerr, { requestId })));
      return;
    }
    if (req.method === 'POST') {
      const token = req.headers['x-csrf-token'] ?? input._csrf;
      if (!token || token !== session.csrf) {
        const aerr = { code: 'FORBIDDEN', status: 403, message: 'CSRF 校验失败' };
        auditFailure({ session, project, actionName, aerr, ip, requestId });
        send(res, 403, 'application/json; charset=utf-8', JSON.stringify(toActionErrorBody(aerr, { requestId })));
        return;
      }
    }
    const ctx = baseCtx({ session, project, page: { route: `/api/${project.id}`, section: 'business' }, query, pathname: '', requestId, ip });
    ctx.section = typeof input.section === 'string' ? input.section : 'business';
    try {
      assertActionGuard(def, actionName, session);
      const data = await def.run({ ctx, input, query });
      send(res, 200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, data }));
    } catch (e) {
      const aerr = toActionError(e);
      auditFailure({ session, project, actionName, aerr, ip, requestId });
      send(res, aerr.status, 'application/json; charset=utf-8', JSON.stringify(toActionErrorBody(aerr, { requestId })));
    }
  }

  const A10_DIR = path.join(platformDir, 'design-system/A10_design_system');
  const A10_MIME = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.png': 'image/png' };

  const server = http.createServer(async (req, res) => {
    const requestId = resolveRequestId(req.headers['x-request-id']);
    res.setHeader('x-request-id', requestId);
    const ip = req.socket.remoteAddress ?? '';
    let currentSession = null;
    try {
      const url = new URL(req.url, 'http://localhost');
      const rawPathname = url.pathname;
      const pathname = rawPathname.length > 1 ? rawPathname.replace(/\/+$/, '') : rawPathname;
      const query = Object.fromEntries(url.searchParams.entries());

      if (req.method === 'GET' && pathname === '/assets/app.css') { send(res, 200, 'text/css; charset=utf-8', css); return; }
      if (req.method === 'GET' && pathname === '/assets/app.js') { send(res, 200, 'text/javascript; charset=utf-8', CLIENT_JS); return; }
      if (req.method === 'GET' && pathname === '/assets/icons.svg') { send(res, 200, 'image/svg+xml; charset=utf-8', `<svg xmlns="http://www.w3.org/2000/svg">${sprite}</svg>`); return; }

      // 设计系统静态资源（A10）：供消费外观套的独立项目按 /framework/a10/<相对路径> 取用
      if (req.method === 'GET' && pathname.startsWith('/framework/a10/')) {
        const rel = pathname.slice('/framework/a10/'.length);
        const abs = path.resolve(A10_DIR, rel);
        if (rel.includes('..') || !(abs === A10_DIR || abs.startsWith(A10_DIR + path.sep))) { send(res, 400, 'text/plain; charset=utf-8', 'bad path'); return; }
        try {
          const buf = fs.readFileSync(abs);
          send(res, 200, A10_MIME[path.extname(abs)] || 'application/octet-stream', buf, { 'Cache-Control': 'no-cache' });
        } catch { send(res, 404, 'text/plain; charset=utf-8', 'asset not found'); }
        return;
      }
      // 标准声明式组件源码（A01/A05/A08）：零构建浏览器 ESM 分发，独立项目经 /framework/a01/standard.mjs 消费同一份标准组件
      if (req.method === 'GET' && pathname.startsWith('/framework/')) {
        const FRAMEWORK_DIRS = {
          a01: path.join(platformDir, 'app-shell/A01_view/src'),
          a05: path.join(platformDir, 'client-runtime/A05_compute/src'),
          a08: path.join(platformDir, 'design-system/A08_rendering/src'),
        };
        const rest = pathname.slice('/framework/'.length);
        const slash = rest.indexOf('/');
        const layer = slash === -1 ? rest : rest.slice(0, slash);
        const dir = FRAMEWORK_DIRS[layer];
        if (!dir) { /* 非框架模块路径，继续走后续路由 */ }
        else {
          const rel = slash === -1 ? '' : rest.slice(slash + 1);
          const abs = path.resolve(dir, rel);
          if (!rel || rel.includes('..') || !(abs === dir || abs.startsWith(dir + path.sep))) { send(res, 400, 'text/plain; charset=utf-8', 'bad path'); return; }
          try {
            const buf = fs.readFileSync(abs);
            send(res, 200, A10_MIME[path.extname(abs)] || 'application/octet-stream', buf, { 'Cache-Control': 'no-cache' });
          } catch { send(res, 404, 'text/plain; charset=utf-8', 'asset not found'); }
          return;
        }
      }

      // 独立界面项目（runtime=standalone）：挂载在 /<项目id>/ 前缀下，自带登录与界面，宿主只做统一域名与前缀转发
      const standalone = mounted.find((p) => p.runtime === 'standalone' && (rawPathname === `/${p.id}` || rawPathname.startsWith(`/${p.id}/`)));
      if (standalone) {
        if (rawPathname === `/${standalone.id}`) { redirect(res, `/${standalone.id}/`); return; }
        const handler = servers.get(standalone.id)?.handler;
        if (typeof handler !== 'function') { send(res, 500, 'text/plain; charset=utf-8', `项目 ${standalone.id} 缺少 handler 导出`); return; }
        const stripped = rawPathname.slice(standalone.id.length + 1) || '/';
        const savedUrl = req.url;
        req.url = stripped + url.search;
        try {
          await wrapStandaloneResponse(req, res, handler, { project: standalone, pathname: stripped, query }, { mounted, currentId: standalone.id });
        } finally {
          req.url = savedUrl;
        }
        return;
      }

      const cookies = parseCookies(req.headers.cookie ?? '');
      const session = auth.resolve(cookies[SESSION_COOKIE]);
      currentSession = session;

      if (pathname === '/login' && req.method === 'GET') {
        if (session) { redirect(res, '/'); return; }
        let csrf = cookies.kaiwu_csrf;
        if (!csrf) {
          csrf = createNonce();
          res.setHeader('Set-Cookie', `kaiwu_csrf=${csrf}; Path=/; HttpOnly; SameSite=Lax`);
        }
        send(res, 200, 'text/html; charset=utf-8', loginHtml({ csrf, next: safeNext(url.searchParams.get('next')), error: url.searchParams.get('error') ?? '', config, projects: mounted }));
        return;
      }
      if (pathname === '/login' && req.method === 'POST') {
        const raw = await readBody(req);
        const form = parseForm(req, raw);
        if (!cookies.kaiwu_csrf || form._csrf !== cookies.kaiwu_csrf) { send(res, 403, 'text/html; charset=utf-8', 'CSRF 校验失败，请刷新登录页'); return; }
        const created = auth.login(form.username, form.password, ip, { requestId });
        if (!created) {
          const msg = auth.isLocked(form.username, ip) ? '登录失败次数过多，请 15 分钟后再试' : '账号或密码不正确，或账号已停用';
          redirect(res, `/login?error=${encodeURIComponent(msg)}&next=${encodeURIComponent(safeNext(form._next))}`);
          return;
        }
        res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${created.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 3600}`);
        const createdSession = auth.resolve(created.token);
        if (createdSession?.user?.mustChangePassword) {
          redirect(res, `/account/password?next=${encodeURIComponent(safeNext(form._next))}`);
          return;
        }
        redirect(res, safeNext(form._next));
        return;
      }
      if (pathname === '/logout' && req.method === 'POST') {
        const raw = await readBody(req);
        const form = parseForm(req, raw);
        if (session && form._csrf === session.csrf) {
          auth.logout(session.token, session.user.username, { role: session.role?.id ?? '', ip, requestId });
          res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
        }
        redirect(res, '/login');
        return;
      }
      if (pathname === '/healthz') { send(res, 200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, profile: profile.profileName, projects: mounted.map((p) => p.id), root: rootDir })); return; }
      if (!session) {
        if (pathname.startsWith('/api/')) { send(res, 401, 'application/json; charset=utf-8', JSON.stringify(toActionErrorBody({ code: 'UNAUTHORIZED', status: 401, message: '未登录' }, { requestId }))); return; }
        redirect(res, `/login?next=${encodeURIComponent(pathname + url.search)}`);
        return;
      }

      // 首次登录强制改密：除改密页/登出外，一律拦回改密页（API 返回 403 PASSWORD_CHANGE_REQUIRED）。
      if (session.user.mustChangePassword && pathname !== '/account/password' && pathname !== '/logout') {
        if (pathname.startsWith('/api/')) { send(res, 403, 'application/json; charset=utf-8', JSON.stringify(toActionErrorBody(new ActionError('PASSWORD_CHANGE_REQUIRED', '请先修改初始密码'), { requestId }))); return; }
        redirect(res, '/account/password');
        return;
      }

      if (pathname === '/account/password' && req.method === 'GET') {
        send(res, 200, 'text/html; charset=utf-8', accountPasswordHtml({ csrf: session.csrf, next: safeNext(url.searchParams.get('next')), error: url.searchParams.get('error') ?? '', config, forced: Boolean(session.user.mustChangePassword) }));
        return;
      }
      if (pathname === '/account/password' && req.method === 'POST') {
        const raw = await readBody(req);
        const form = parseForm(req, raw);
        if (!form._csrf || form._csrf !== session.csrf) { send(res, 403, 'text/html; charset=utf-8', 'CSRF 校验失败，请返回刷新页面重试'); return; }
        try {
          if (String(form.next ?? '') !== String(form.confirm ?? '')) throw new ActionError('VALIDATION_FAILED', '两次输入的新密码不一致');
          auth.changeOwnPassword(session, form.current, form.next);
          auth.audit({ actor: session.user.username, role: session.role?.id ?? '', action: 'auth.password.change', detail: '修改本人密码', result: 'ok', ip, requestId });
          redirect(res, safeNext(form._next || url.searchParams.get('next')));
        } catch (e) {
          const aerr = toActionError(e);
          auth.audit({ actor: session.user.username, role: session.role?.id ?? '', action: 'auth.password.change', detail: aerr.message, result: 'fail', code: aerr.code, ip, requestId });
          redirect(res, `/account/password?error=${encodeURIComponent(aerr.message)}&next=${encodeURIComponent(safeNext(form._next))}`);
        }
        return;
      }

      const segs = pathname.split('/').filter(Boolean);

      if (segs[0] === 'api') {
        const project = mountedById.get(segs[1]);
        if (!project) { send(res, 404, 'application/json; charset=utf-8', JSON.stringify(toActionErrorBody({ code: 'NOT_FOUND', status: 404, message: '项目未挂载或不存在' }, { requestId }))); return; }
        const actionName = segs.slice(2).join('/');
        const raw = req.method === 'POST' ? await readBody(req) : '';
        const input = req.method === 'POST' ? parseForm(req, raw) : {};
        await handleApi({ req, res, session, project, actionName, input, query, requestId, ip });
        return;
      }

      if (pathname === '/') {
        const first = mounted.find((p) => p.defaultPage);
        if (!first) {
          const homeModel = buildNoticePageModel({ id: 'home', title: '开物', content: h('div', { class: 'app-card' }, '还没有可显示的项目') });
          const homeBody = renderShellWithPort({ platformDir, mounted: visibleMounted(session), currentProject: null, currentPage: null, title: '开物', session, profileName: profile.profileName, flash: {}, pageModel: homeModel });
          send(res, 200, 'text/html; charset=utf-8', documentHtml({ title: '开物', config, body: homeBody, sprite })); return;
        }
        redirect(res, first.defaultPage.route, 302);
        return;
      }

      const project = mountedById.get(segs[0]);
      if (!project) { send(res, 404, 'text/html; charset=utf-8', `<!doctype html><meta charset="utf-8"><title>404</title><p>404 · 未找到 ${escapeHtml(pathname)}（<a href="/">返回首页</a>）</p>`); return; }
      if (segs.length === 1) { redirect(res, project.defaultPage ? project.defaultPage.route : `/${project.id}`, 302); return; }
      const section = segs[1];
      const moduleId = segs[2];
      const pageId = segs[3];
      if (!SECTIONS.includes(section)) { send(res, 404, 'text/html; charset=utf-8', '404 · 分区不存在'); return; }
      const mod = project.modules.find((m) => m.id === moduleId && m.section === section);
      if (!mod) { send(res, 404, 'text/html; charset=utf-8', '404 · 模块不存在'); return; }
      if (!pageId) { redirect(res, mod.pages.find((p) => !p.hidden)?.route ?? `/${project.id}`, 302); return; }
      const page = mod.pages.find((p) => p.id === pageId);
      if (!page) { send(res, 404, 'text/html; charset=utf-8', '404 · 页面不存在'); return; }
      if (!auth.can(session, page.section, 'view')) {
        const deniedModel = buildNoticePageModel({ page, title: '无权访问', content: h('div', { class: 'app-card' }, '当前角色无权访问该分区') });
        const deniedBody = renderShellWithPort({ platformDir, mounted: visibleMounted(session), currentProject: project, currentPage: page, title: '无权访问', session, profileName: profile.profileName, flash: { error: '当前角色无权访问该分区' }, pageModel: deniedModel });
        send(res, 403, 'text/html; charset=utf-8', documentHtml({ title: '无权访问', config, project, body: deniedBody, sprite }));
        return;
      }
      const extra = segs.slice(4);

      if (req.method === 'POST') {
        const raw = await readBody(req);
        const input = parseForm(req, raw);
        if (!input._csrf || input._csrf !== session.csrf) { send(res, 403, 'text/html; charset=utf-8', 'CSRF 校验失败，请返回刷新页面重试'); return; }
        await handleAction({ req, res, session, project, page, input, query, pathname, extra, requestId, ip });
        return;
      }
      if (req.method !== 'GET') { send(res, 405, 'text/plain; charset=utf-8', 'Method Not Allowed'); return; }
      await renderPage({ res, session, project, page, query, extra, pathname });
    } catch (e) {
      const aerr = toActionError(e);
      if (!quiet) logger.error('请求处理失败', {
        requestId,
        method: req.method,
        url: req.url,
        status: aerr.status,
        code: aerr.code,
        user: currentSession?.user?.username ?? '',
        role: currentSession?.role?.id ?? '',
        message: e?.message ?? String(e),
        stack: e?.stack ?? '',
      });
      if (!res.headersSent) {
        if (String(req.url).startsWith('/api/')) send(res, aerr.status, 'application/json; charset=utf-8', JSON.stringify(toActionErrorBody(aerr, { requestId })));
        else send(res, aerr.status, 'text/html; charset=utf-8', `<!doctype html><meta charset="utf-8"><title>${aerr.status}</title><div style="padding:32px;font-family:sans-serif"><h1>${aerr.status}</h1><p>${escapeHtml(aerr.message)}</p><p><a href="/">返回首页</a></p></div>`);
      }
    }
  });

  function listen() {
    return new Promise((resolve, reject) => {
      const p = port ?? config.dev?.port ?? 5180;
      server.once('error', reject);
      server.listen(p, host, () => {
        const addr = server.address();
        const actualPort = typeof addr === 'object' && addr ? addr.port : p;
        resolve({ port: actualPort, host });
      });
    });
  }

  function close() {
    return new Promise((resolve) => server.close(() => resolve()));
  }

  return { server, listen, close, auth, discovery, mounted, profile, stores, servers, config, initialAdminPassword: auth.initialAdminPassword };
}

function createNonce() {
  return `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}
