// A08 渲染与平台绑定层 · 标准表格水合（排序/分页/列显隐/导出）
// 由 hydrate.mjs 调用；共享传入的 bound WeakSet 防重复绑定，不自行读写业务数据。
const isEl = (v) => v && typeof v === 'object' && typeof v.addEventListener === 'function';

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
  const exportBtn = target.closest('[data-export-trigger]');
  if (exportBtn) {
    ev.preventDefault();
    downloadTableCsv(wrap, state);
  }
}

/* 表格列显隐：面板门户到 body 后不再冒泡回表格容器，按 data-table-for / 预存关联定位所属表格 */
function applyColumnToggle(wrap, target) {
  const key = target.getAttribute('data-col-toggle');
  wrap.querySelectorAll('th[data-col-key], td[data-field]').forEach((el) => {
    if (el.getAttribute('data-col-key') === key || el.getAttribute('data-field') === key) el.style.display = target.checked ? '' : 'none';
  });
}

function tableWrapForPortalToggle(target) {
  const panel = target.closest?.('.popover, .menu, .dialog, [data-portal="true"]');
  const tableId = panel?.getAttribute?.('data-table-for');
  if (tableId) return [...document.querySelectorAll('[data-table-composition]')].find((w) => w.getAttribute('data-table-id') === tableId) || null;
  return panel?.__kaiwuTableWrap || null;
}

let portalTableChangeBound = false;
function bindPortalTableChanges() {
  if (portalTableChangeBound || typeof document === 'undefined') return;
  portalTableChangeBound = true;
  document.addEventListener('change', (ev) => {
    const target = ev.target;
    if (!target?.matches?.('input[type="checkbox"][data-col-toggle]')) return;
    if (target.closest('[data-table-composition]')) return;
    const wrap = tableWrapForPortalToggle(target);
    if (wrap) applyColumnToggle(wrap, target);
  });
}

/* 表格 change：列显隐 / 每页条数 */
function handleTableChange(wrap, state, apply, ev) {
  const target = ev.target;
  if (!target) return;
  if (target.matches('input[type="checkbox"][data-col-toggle]')) {
    applyColumnToggle(wrap, target);
    return;
  }
  if (target.matches('input[type="hidden"][data-select-value]')) return;
  const sizeBox = target.closest ? target.closest('[data-table-page-size]') : null;
  if (sizeBox) {
    const value = Number(sizeBox.querySelector('select')?.value || state.size);
    if (value > 0) { state.size = value; state.page = 1; apply(); }
  }
}

/* 标准 Select 选值后派发 select:change（即使没有 name/hidden 输入）；每页条数据此更新，不依赖表单字段 */
function handleTableSelectChange(wrap, state, apply, ev) {
  const target = ev.target;
  const sizeBox = target?.closest?.('[data-table-page-size]');
  if (!sizeBox) return;
  const value = Number(ev.detail?.value || 0);
  if (value > 0) { state.size = value; state.page = 1; apply(); }
}

function bindTable(wrap, bound) {
  if (bound.has(wrap)) return;
  bound.add(wrap);
  wrap.querySelectorAll('.popover').forEach((p) => { p.__kaiwuTableWrap = wrap; });
  bindPortalTableChanges();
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
  wrap.addEventListener('select:change', (ev) => handleTableSelectChange(wrap, state, apply, ev));
  apply();
}

export function bindTables(root, bound) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  root.querySelectorAll('[data-table-composition]').forEach((wrap) => bindTable(wrap, bound));
}
