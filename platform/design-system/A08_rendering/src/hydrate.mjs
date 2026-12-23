// A08 渲染与平台绑定层 · 浏览器端标准组件水合（零依赖、零构建）
// 只操作 A01/A10 标准组件输出的结构与 ARIA 状态，不引入旧 hs-* 组件类或宿主私有弹窗实现。
// 适用：SSR / 静态 HTML 页面加载后，把 Dialog / Select / Tabs / Table 组合与表单交互接上。

const bound = new WeakSet();
const isEl = (v) => v && typeof v === 'object' && typeof v.addEventListener === 'function';

function setDialog(dialog, open) {
  if (!dialog) return;
  if (open) {
    dialog.hidden = false;
    dialog.setAttribute('data-state', 'open');
    dialog.__opener = document.activeElement;
    const focusable = dialog.querySelector('input:not([type="hidden"]), select, textarea, button:not(.dialog__close), a[href]');
    if (focusable) setTimeout(() => focusable.focus?.(), 0);
  } else {
    dialog.hidden = true;
    dialog.setAttribute('data-state', 'closed');
    const opener = dialog.__opener;
    if (opener && opener.isConnected) opener.focus?.();
  }
}

function bindDialogs(root) {
  if (!isEl(root)) return;
  const dialogs = root.querySelectorAll('.dialog[role="dialog"]');
  dialogs.forEach((dialog) => {
    if (bound.has(dialog)) return;
    bound.add(dialog);
    dialog.querySelectorAll('.dialog__close, [data-dialog-dismiss]').forEach((btn) => {
      btn.addEventListener('click', (ev) => { ev.preventDefault(); setDialog(dialog, false); });
    });
    const overlay = dialog.querySelector('.dialog__overlay');
    if (overlay) overlay.addEventListener('click', () => setDialog(dialog, false));
  });
  root.querySelectorAll('[aria-haspopup="dialog"][aria-controls]').forEach((trigger) => {
    if (bound.has(trigger)) return;
    bound.add(trigger);
    trigger.addEventListener('click', (ev) => {
      const id = trigger.getAttribute('aria-controls');
      const dialog = id && document.getElementById(id);
      if (!dialog) return;
      ev.preventDefault();
      setDialog(dialog, true);
    });
  });
}

let selectPortalBound = false;

function selectPortalOf(sel) {
  let portal = sel.__selectPortal;
  if (!portal || !document.body.contains(portal)) {
    portal = document.createElement('div');
    portal.className = 'select-portal';
    document.body.appendChild(portal);
    sel.__selectPortal = portal;
  }
  return portal;
}

function ensureSelectPortalListeners() {
  if (selectPortalBound || typeof window === 'undefined') return;
  selectPortalBound = true;
  const closeAll = () => document.querySelectorAll('.select[data-open="true"]').forEach(selectClose);
  window.addEventListener('resize', closeAll);
  window.addEventListener('scroll', (ev) => {
    const target = ev.target;
    if (target && target.closest && target.closest('.select__menu')) return;
    closeAll();
  }, true);
}

function placeSelectMenu(trigger, menu) {
  const rect = trigger.getBoundingClientRect();
  const win = typeof window !== 'undefined' ? window : null;
  const vw = win?.innerWidth || document.documentElement?.clientWidth || 1024;
  const vh = win?.innerHeight || document.documentElement?.clientHeight || 768;
  const gap = 4;
  const edge = 8;
  const triggerW = Math.max(0, rect.width || 0);
  const below = Math.max(0, vh - (rect.bottom || 0) - gap - edge);
  const above = Math.max(0, (rect.top || 0) - gap - edge);
  menu.style.minWidth = `${triggerW}px`;
  menu.style.maxHeight = `${Math.min(240, Math.max(80, below))}px`;
  menu.style.left = `${Math.max(edge, Math.min(rect.left || 0, vw - Math.max(triggerW, 120) - edge))}px`;
  menu.style.top = `${(rect.bottom || 0) + gap}px`;
  const menuRect = menu.getBoundingClientRect();
  const menuW = Math.max(triggerW, menuRect.width || 0);
  const menuH = menuRect.height || 0;
  const flipAbove = menuH > below && above > below;
  const space = flipAbove ? above : below;
  const maxH = Math.min(240, Math.max(80, space));
  menu.style.maxHeight = `${maxH}px`;
  menu.style.top = flipAbove ? `${Math.max(edge, (rect.top || 0) - gap - maxH)}px` : `${(rect.bottom || 0) + gap}px`;
  const finalW = Math.max(menuW, Math.min(vw - edge * 2, Math.max(triggerW, 120)));
  menu.style.left = `${Math.max(edge, Math.min(rect.left || 0, vw - finalW - edge))}px`;
}

function selectClose(sel) {
  if (!sel) return;
  const trigger = sel.querySelector('.select__field');
  const menu = sel.__selectMenu || sel.querySelector('.select__menu');
  sel.setAttribute('data-open', 'false');
  sel.setAttribute('data-state', sel.getAttribute('data-invalid') === 'true' ? 'invalid' : (trigger?.disabled ? 'disabled' : 'default'));
  if (trigger) trigger.setAttribute('aria-expanded', 'false');
  if (menu) {
    menu.hidden = true;
    menu.removeAttribute('data-portal');
    menu.style.minWidth = '';
    menu.style.maxHeight = '';
    menu.style.left = '';
    menu.style.top = '';
    const portal = sel.__selectPortal;
    if (portal && portal.contains(menu)) {
      const hidden = sel.querySelector('input[type="hidden"][data-select-value]');
      sel.insertBefore(menu, hidden || null);
      portal.parentNode?.removeChild(portal);
      sel.__selectPortal = null;
    }
  }
}

function selectOpen(sel) {
  const trigger = sel.querySelector('.select__field');
  const menu = sel.__selectMenu || sel.querySelector('.select__menu');
  if (!trigger || trigger.disabled || !menu) return;
  document.querySelectorAll('.select[data-open="true"]').forEach((other) => { if (other !== sel) selectClose(other); });
  ensureSelectPortalListeners();
  sel.setAttribute('data-open', 'true');
  sel.setAttribute('data-state', 'open');
  trigger.setAttribute('aria-expanded', 'true');
  menu.hidden = false;
  menu.setAttribute('data-portal', 'true');
  selectPortalOf(sel).appendChild(menu);
  placeSelectMenu(trigger, menu);
  const selected = menu.querySelector('[aria-selected="true"]') || menu.querySelector('[role="option"]:not([aria-disabled="true"])');
  if (selected) {
    selected.setAttribute('tabindex', '-1');
    setTimeout(() => selected.focus?.(), 0);
  }
}

function selectChoose(sel, option) {
  if (!option || option.getAttribute('aria-disabled') === 'true') return;
  const menu = sel.__selectMenu || sel.querySelector('.select__menu');
  const trigger = sel.querySelector('.select__field');
  const display = sel.querySelector('.select__value');
  const hidden = sel.querySelector('input[type="hidden"][data-select-value]');
  const value = option.getAttribute('data-value') ?? '';
  const label = option.textContent ?? '';
  menu?.querySelectorAll('[role="option"]').forEach((o) => o.setAttribute('aria-selected', o === option ? 'true' : 'false'));
  if (display) display.textContent = label;
  if (hidden) {
    hidden.value = value;
    hidden.dispatchEvent(new Event('change', { bubbles: true }));
  }
  trigger?.setAttribute('aria-activedescendant', '');
  selectClose(sel);
  trigger?.focus?.();
}

function bindSelects(root) {
  if (!isEl(root)) return;
  root.querySelectorAll('.select').forEach((sel) => {
    if (bound.has(sel)) return;
    bound.add(sel);
    const trigger = sel.querySelector('.select__field');
    const menu = sel.querySelector('.select__menu');
    if (!trigger || !menu) return;
    sel.__selectMenu = menu;
    sel.__selectPortal = null;
    trigger.addEventListener('click', (ev) => {
      ev.preventDefault();
      if (sel.getAttribute('data-open') === 'true') selectClose(sel); else selectOpen(sel);
    });
    trigger.addEventListener('keydown', (ev) => {
      const key = ev.key;
      const options = [...menu.querySelectorAll('[role="option"]:not([aria-disabled="true"])')];
      if (key === 'Escape') { ev.preventDefault(); selectClose(sel); return; }
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        ev.preventDefault();
        if (sel.getAttribute('data-open') !== 'true') { selectOpen(sel); return; }
        const active = document.activeElement && menu.contains(document.activeElement) ? document.activeElement : menu.querySelector('[aria-selected="true"]') || options[0];
        let idx = options.indexOf(active);
        if (idx < 0) idx = 0; else idx = (idx + (key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
        options[idx]?.focus?.();
        return;
      }
      if (key === 'Enter' || key === ' ') {
        ev.preventDefault();
        if (sel.getAttribute('data-open') === 'true') {
          const active = document.activeElement && menu.contains(document.activeElement) ? document.activeElement : menu.querySelector('[aria-selected="true"]');
          if (active) selectChoose(sel, active); else selectOpen(sel);
        } else selectOpen(sel);
      }
    });
    menu.querySelectorAll('[role="option"]').forEach((option) => {
      option.setAttribute('tabindex', '-1');
      option.addEventListener('click', (ev) => { ev.preventDefault(); selectChoose(sel, option); });
      option.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); selectChoose(sel, option); }
        if (ev.key === 'Escape') { ev.preventDefault(); selectClose(sel); trigger.focus?.(); }
      });
    });
  });
}

function activateTab(tab) {
  const list = tab.closest('.tabs');
  if (!list || tab.disabled) return;
  const tabs = [...list.querySelectorAll('.tabs__tab')];
  const container = list.parentElement || document;
  tabs.forEach((t) => {
    const on = t === tab;
    t.setAttribute('aria-selected', on ? 'true' : 'false');
    t.setAttribute('tabindex', on ? '0' : '-1');
    t.setAttribute('data-state', t.disabled ? 'disabled' : on ? 'selected' : 'default');
    const panelId = t.getAttribute('aria-controls');
    const panel = panelId && [...container.querySelectorAll('[role="tabpanel"]')].find((p) => p.id === panelId);
    if (panel) panel.hidden = !on;
  });
}

function bindTabs(root) {
  if (!isEl(root)) return;
  root.querySelectorAll('.tabs[role="tablist"]').forEach((list) => {
    if (bound.has(list)) return;
    bound.add(list);
    const tabs = [...list.querySelectorAll('.tabs__tab')];
    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', (ev) => { ev.preventDefault(); activateTab(tab); });
      tab.addEventListener('keydown', (ev) => {
        const enabled = tabs.filter((t) => !t.disabled);
        const current = enabled.indexOf(tab);
        let next = null;
        if (ev.key === 'ArrowRight') next = enabled[(current + 1 + enabled.length) % enabled.length];
        else if (ev.key === 'ArrowLeft') next = enabled[(current - 1 + enabled.length) % enabled.length];
        else if (ev.key === 'Home') next = enabled[0];
        else if (ev.key === 'End') next = enabled[enabled.length - 1];
        else if (ev.key === 'Enter' || ev.key === ' ') next = tab;
        if (next) {
          ev.preventDefault();
          activateTab(next);
          next.focus?.();
        }
      });
    });
  });
}

function sortRows(rows, key, dir, ordered) {
  const cellOf = (row, k) => [...row.querySelectorAll('td[data-field]')].find((td) => td.getAttribute('data-field') === k);
  const val = (row) => {
    const cell = cellOf(row, key);
    return cell ? cell.textContent.trim().toLowerCase() : '';
  };
  const sorted = [...rows].sort((a, b) => {
    const av = val(a); const bv = val(b);
    const an = parseFloat(av.replace(/[^0-9.-]/g, '')); const bn = parseFloat(bv.replace(/[^0-9.-]/g, ''));
    const numeric = !Number.isNaN(an) && !Number.isNaN(bn) && /^[0-9.,\-\s]+$/.test(av) && /^[0-9.,\-\s]+$/.test(bv);
    const cmp = numeric ? an - bn : av.localeCompare(bv, 'zh-CN');
    return cmp * dir;
  });
  return sorted;
}

/* 表头排序态同步：把 state.sortKey/sortDir 反映到 th 与排序按钮（自 bindTable 提取，控制函数体长度） */
function updateSortHeaders(wrap, state) {
  wrap.querySelectorAll('th[data-col-key]').forEach((th) => {
    const key = th.getAttribute('data-col-key');
    const sortBtn = th.querySelector('.table__sort');
    if (!sortBtn) return;
    const active = key === state.sortKey;
    th.removeAttribute('aria-sort');
    th.removeAttribute('data-sort-dir');
    sortBtn.setAttribute('data-sort-dir', active ? (state.sortDir > 0 ? 'asc' : 'desc') : 'none');
    const ind = sortBtn.querySelector('.table__sort-indicator');
    if (ind) ind.textContent = active ? (state.sortDir > 0 ? '▲' : '▼') : '↕';
    if (active) {
      th.setAttribute('data-sort-dir', state.sortDir > 0 ? 'asc' : 'desc');
      th.setAttribute('aria-sort', state.sortDir > 0 ? 'ascending' : 'descending');
    }
  });
}

/* 导出 CSV：可见列 + 当前筛选结果，逐行取值后下载 */
function downloadTableCsv(wrap, state) {
  const cols = [...wrap.querySelectorAll('th[data-col-key]')].filter((th) => th.style.display !== 'none');
  const keys = cols.map((th) => th.getAttribute('data-col-key'));
  const lines = [cols.map((th) => `"${(th.textContent || '').replace(/[▲▼↕]/g, '').replace(/"/g, '""')}"`).join(',')];
  state.filtered.forEach((r) => {
    lines.push(keys.map((k) => {
      const c = [...r.querySelectorAll('td[data-field]')].find((td) => td.getAttribute('data-field') === k);
      return `"${(c ? c.textContent.trim() : '').replace(/"/g, '""')}"`;
    }).join(','));
  });
  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = wrap.getAttribute('data-export') || 'export.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* 表格点击：排序切换 / 翻页 / 列菜单 / 导出 */
function handleTableClick(wrap, state, apply, ev) {
  const target = ev.target;
  if (!target?.closest) return;
  const sortBtn = target.closest('.table__sort');
  if (sortBtn) {
    ev.preventDefault();
    const th = sortBtn.closest('th[data-col-key]');
    const key = th?.getAttribute('data-col-key');
    if (!key) return;
    if (state.sortKey === key) state.sortDir = -state.sortDir;
    else { state.sortKey = key; state.sortDir = 1; }
    state.page = 1;
    apply();
    return;
  }
  if (target.closest('[data-page-prev]')) { state.page = Math.max(1, state.page - 1); apply(); return; }
  if (target.closest('[data-page-next]')) { state.page += 1; apply(); return; }
  const menuBtn = target.closest('[data-col-menu-trigger]');
  if (menuBtn) {
    ev.preventDefault();
    const panel = wrap.querySelector('[data-col-menu]');
    if (panel) panel.hidden = !panel.hidden;
    return;
  }
  const exportBtn = target.closest('[data-export-trigger]');
  if (exportBtn) {
    ev.preventDefault();
    downloadTableCsv(wrap, state);
  }
}

/* 表格 change：列显隐 / 每页条数 */
function handleTableChange(wrap, state, apply, ev) {
  const target = ev.target;
  if (!target) return;
  if (target.matches('input[type="checkbox"][data-col-toggle]')) {
    const key = target.getAttribute('data-col-toggle');
    wrap.querySelectorAll('th[data-col-key], td[data-field]').forEach((el) => {
      if (el.getAttribute('data-col-key') === key || el.getAttribute('data-field') === key) el.style.display = target.checked ? '' : 'none';
    });
    return;
  }
  const sizeBox = target.closest ? target.closest('[data-table-page-size]') : null;
  if (sizeBox) {
    const hidden = sizeBox.querySelector('input[type="hidden"][data-select-value]');
    const value = Number(hidden?.value || sizeBox.querySelector('select')?.value || state.size);
    if (value > 0) { state.size = value; state.page = 1; apply(); }
  }
}

function bindTable(wrap) {
  if (bound.has(wrap)) return;
  bound.add(wrap);
  const tbody = wrap.querySelector('.table__body');
  const allRows = tbody ? [...tbody.querySelectorAll('tr.table__row')] : [];
  const searchWrap = wrap.querySelector('[data-table-search]');
  const searchInput = searchWrap ? searchWrap.querySelector('input') : null;
  const countEl = wrap.querySelector('[data-table-count]');
  const prevBtn = wrap.querySelector('[data-page-prev]');
  const nextBtn = wrap.querySelector('[data-page-next]');
  const surface = wrap.querySelector('[data-table-surface]');
  const foot = wrap.querySelector('[data-table-footer]');
  const empty = wrap.querySelector('[data-table-empty]');
  const state = {
    page: 1,
    size: Number(wrap.getAttribute('data-page-size')) || 20,
    query: '',
    sortKey: '',
    sortDir: 1,
    filtered: allRows.slice(),
  };
  const defaultSort = wrap.getAttribute('data-default-sort');
  if (defaultSort) {
    const [k, d] = defaultSort.split(':');
    state.sortKey = k || '';
    state.sortDir = d === 'desc' ? -1 : 1;
  }
  function apply() {
    const q = state.query.trim().toLowerCase();
    state.filtered = allRows.filter((r) => !q || (r.textContent || '').toLowerCase().includes(q));
    if (state.sortKey) state.filtered = sortRows(state.filtered, state.sortKey, state.sortDir);
    const total = state.filtered.length;
    const pages = Math.max(1, Math.ceil(total / state.size));
    if (state.page > pages) state.page = pages;
    const start = (state.page - 1) * state.size;
    const pageRows = state.filtered.slice(start, start + state.size);
    allRows.forEach((r) => { r.style.display = 'none'; });
    pageRows.forEach((r) => { r.style.display = ''; tbody?.appendChild(r); });
    if (surface) surface.style.display = total > 0 ? '' : 'none';
    if (foot) foot.style.display = total > 0 ? '' : 'none';
    if (empty) empty.hidden = total > 0;
    if (countEl) countEl.textContent = `共 ${total} 条 · 第 ${state.page}/${pages} 页`;
    if (prevBtn) prevBtn.disabled = state.page <= 1;
    if (nextBtn) nextBtn.disabled = state.page >= pages;
    updateSortHeaders(wrap, state);
    wrap.__tableState = state;
    wrap.__applyTable = apply;
  }
  if (searchInput) searchInput.addEventListener('input', () => { state.query = searchInput.value; state.page = 1; apply(); });
  wrap.addEventListener('click', (ev) => handleTableClick(wrap, state, apply, ev));
  wrap.addEventListener('change', (ev) => handleTableChange(wrap, state, apply, ev));
  apply();
}

function bindTables(root) {
  if (!isEl(root)) return;
  root.querySelectorAll('[data-table-composition]').forEach(bindTable);
}

function bindToasts(root) {
  if (!isEl(root)) return;
  root.querySelectorAll('.toast').forEach((toast) => {
    if (bound.has(toast)) return;
    bound.add(toast);
    const close = toast.querySelector('.toast__close');
    if (close) close.addEventListener('click', () => {
      toast.setAttribute('data-state', 'closed');
      toast.hidden = true;
      toast.dispatchEvent(new CustomEvent('toast:close', { bubbles: true }));
    });
  });
}

export function hydrateStandard(root = document) {
  if (!root || typeof document === 'undefined') return;
  bindDialogs(root);
  bindSelects(root);
  bindTabs(root);
  bindTables(root);
  bindToasts(root);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => hydrateStandard(document));
  else hydrateStandard(document);
  document.addEventListener('click', (ev) => {
    const target = ev.target;
    if (!target?.closest) return;
    if (!target.closest('.select') && !target.closest('.select__menu') && !target.closest('[data-col-menu-trigger]')) {
      document.querySelectorAll('.select[data-open="true"]').forEach(selectClose);
      document.querySelectorAll('[data-col-menu]').forEach((p) => { p.hidden = true; });
    }
    const confirmEl = target.closest('[data-confirm]');
    if (confirmEl && !window.confirm(confirmEl.getAttribute('data-confirm'))) {
      ev.preventDefault();
      ev.stopPropagation();
    }
  });
  document.addEventListener('change', (ev) => {
    const form = ev.target?.closest?.('form[data-autosubmit]');
    if (form) form.submit();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    const openDialog = [...document.querySelectorAll('.dialog[role="dialog"]')].find((d) => !d.hidden);
    if (openDialog) { ev.preventDefault(); setDialog(openDialog, false); return; }
    document.querySelectorAll('.select[data-open="true"]').forEach(selectClose);
  });
  window.__standardHydrate = hydrateStandard;
}
