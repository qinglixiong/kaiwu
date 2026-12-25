// interactive.mjs 中 renderTable 的拆分实现（无头表格 VNode 构建，纯函数、不持状态）。
// 按内聚职责分为：上下文派生、列宽/冻结样式、表头（排序按钮/列宽拖拽/colgroup）、
// 单元格与数据行、表体（空态/分组/虚拟滚动/普通）、滚动容器与最终外壳。
import { h, cls, text, iconVNode } from './vnode.mjs';

function tableWidthOf(widths, c) {
  const w = Number(widths[c.key] ?? c.width);
  return Number.isFinite(w) && w > 0 ? w : null;
}

function tablePinnedOf(frozenCount, c, i) {
  return (c.pinned === 'start' || c.pinned === 'end' ? c.pinned : i < frozenCount ? 'start' : null);
}

/** 派生表格渲染所需的全部标量/数组与行键函数（等价原 renderTable 顶部闭包）。 */
function prepareTableContext({ props: p, state, dispatch }) {
  const columns = p.columns ?? [];
  const sort = p.sort !== undefined ? p.sort : (state?.sort ?? []);
  const selectedKeys = p.selectedKeys !== undefined ? p.selectedKeys : (state?.selectedKeys ?? []);
  const widths = p.columnWidths ?? state?.columnWidths ?? {};
  const collapsed = state?.collapsedGroups ?? [];
  const rowKey = (row, i) => (typeof p.rowKey === 'function' ? String(p.rowKey(row, i)) : typeof p.rowKey === 'string' ? String(row[p.rowKey]) : String(i));
  const getRows = () => (p.groups ?? []).flatMap((g) => g.rows ?? []);
  const flatRows = p.groups ? getRows() : (p.rows ?? []);
  const allKeys = flatRows.map((r, i) => rowKey(r, i));
  const selectable = Boolean(p.selectable);
  const empty = flatRows.length === 0;
  const allSelected = selectable && allKeys.length > 0 && allKeys.every((k) => selectedKeys.includes(k));
  const someSelected = selectable && allKeys.some((k) => selectedKeys.includes(k));
  const fallbackWidth = Number(p.defaultColumnWidth ?? 120);
  const frozenCount = Number.isInteger(p.frozenColumns) ? Math.max(0, Math.min(columns.length, p.frozenColumns)) : 0;
  const lefts = new Array(columns.length).fill(null);
  const rights = new Array(columns.length).fill(null);
  let accLeft = selectable ? 36 : 0;
  columns.forEach((c, i) => {
    if (tablePinnedOf(frozenCount, c, i) === 'start') { lefts[i] = accLeft; accLeft += tableWidthOf(widths, c) ?? fallbackWidth; }
  });
  let accRight = 0;
  for (let i = columns.length - 1; i >= 0; i--) {
    if (tablePinnedOf(frozenCount, columns[i], i) === 'end') { rights[i] = accRight; accRight += tableWidthOf(widths, columns[i]) ?? fallbackWidth; }
  }
  const hasPinStart = lefts.some((x) => x !== null);
  const hasPinEnd = rights.some((x) => x !== null);
  const colSpan = columns.length + (selectable ? 1 : 0);
  return {
    p, state, dispatch, columns, sort, selectedKeys, widths, collapsed, rowKey, flatRows,
    allKeys, selectable, empty, allSelected, someSelected, fallbackWidth, frozenCount,
    lefts, rights, hasPinStart, hasPinEnd, colSpan, virtualRange: null, colGroup: null,
  };
}

function buildTableColumnStyle(ctx, c, i, side) {
  const st = {};
  const w = tableWidthOf(ctx.widths, c);
  if (w !== null) st.width = `${w}px`;
  const pin = tablePinnedOf(ctx.frozenCount, c, i);
  if (pin === 'start') st.left = `${ctx.lefts[i]}px`;
  if (pin === 'end') st.right = `${ctx.rights[i]}px`;
  void side;
  return Object.keys(st).length ? st : undefined;
}

function buildTablePinClass(ctx, c, i) {
  const pin = tablePinnedOf(ctx.frozenCount, c, i);
  return pin === 'start' ? 'is-pinned is-pinned-start' : pin === 'end' ? 'is-pinned is-pinned-end' : '';
}

function buildTableHeadCellAttrs(ctx, c, i) {
  const pin = tablePinnedOf(ctx.frozenCount, c, i);
  const w = tableWidthOf(ctx.widths, c);
  return {
    class: cls('hs-table-head-cell', c.align === 'center' ? 'is-align-center' : '', c.align === 'right' ? 'is-align-right' : '', c.optional ? 'is-optional' : '', buildTablePinClass(ctx, c, i)),
    'data-col-key': c.key,
    'data-pinned': pin ?? undefined,
    style: buildTableColumnStyle(ctx, c, i, 'head'),
    'aria-sort': c.sortable ? (ctx.sort.find((r) => r.key === c.key) ? (ctx.sort.find((r) => r.key === c.key).dir === 'asc' ? 'ascending' : 'descending') : 'none') : undefined,
    ...(w !== null ? { width: w } : {}),
  };
}

function buildTableSortButton(ctx, c) {
  const rank = ctx.sort.findIndex((r) => r.key === c.key);
  const active = rank >= 0 ? ctx.sort[rank] : null;
  return h('button', {
    type: 'button', class: 'hs-table-sort', 'data-state': active ? (active.dir === 'asc' ? 'sorted-asc' : 'sorted-desc') : 'idle',
    'aria-label': `${typeof c.title === 'string' ? c.title : c.key}，${active ? (active.dir === 'asc' ? '升序' : '降序') : '未排序'}`,
    title: '点击排序；Shift+点击追加多键排序',
    onClick: (e) => ctx.dispatch({ type: 'sort.cycle', key: c.key, shiftKey: Boolean(e?.shiftKey), allKeys: ctx.allKeys }),
  }, [
    typeof c.title === 'string' ? text(c.title) : c.title,
    ctx.sort.length > 1 && rank >= 0 ? h('span', { class: 'hs-table-sort-rank', 'aria-hidden': 'true' }, String(rank + 1)) : null,
    h('span', { class: 'hs-table-sort-arrow', 'aria-hidden': 'true' }),
  ]);
}

function buildTableResizer(ctx, c) {
  if (!ctx.p.resizable) return null;
  return h('span', {
    class: 'hs-table-col-resize', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': `${typeof c.title === 'string' ? c.title : c.key}列宽`,
    tabindex: '0', 'data-col-resize': c.key,
    onPointerdown: (e) => { e?.preventDefault?.(); ctx.dispatch({ type: 'col.resize.start', key: c.key, clientX: e?.clientX ?? 0, width: tableWidthOf(ctx.widths, c) ?? ctx.fallbackWidth }); },
    onKeydown: (e) => {
      const step = Number(ctx.p.resizeStep ?? 16);
      if (e?.key === 'ArrowLeft') { e?.preventDefault?.(); ctx.dispatch({ type: 'col.resize.by', key: c.key, delta: -step }); }
      else if (e?.key === 'ArrowRight') { e?.preventDefault?.(); ctx.dispatch({ type: 'col.resize.by', key: c.key, delta: step }); }
    },
  });
}

function buildTableColGroup(ctx) {
  const { columns, selectable } = ctx;
  return columns.length ? h('colgroup', {}, [
    selectable ? h('col', { class: 'hs-table-select-col' }) : null,
    ...columns.map((c) => { const w = tableWidthOf(ctx.widths, c); return h('col', { 'data-col': c.key, style: w !== null ? { width: `${w}px` } : undefined }); }),
  ]) : null;
}

function buildTableHead(ctx) {
  const { columns, selectable, allSelected, someSelected, dispatch } = ctx;
  return h('div', { class: 'hs-table-head' }, h('table', { class: 'hs-table-el' }, [
    ctx.colGroup,
    h('thead', { class: 'hs-table-head-row' }, h('tr', {}, [
      selectable ? h('th', { scope: 'col', class: 'hs-table-head-cell hs-table-select-cell' }, h('label', { class: 'hs-table-select-hit' }, h('input', { type: 'checkbox', class: 'hs-table-select', 'aria-label': allSelected ? '取消全选当前页' : '全选当前页', checked: allSelected, 'data-indeterminate': someSelected && !allSelected ? 'true' : undefined, onChange: (e) => dispatch({ type: 'select.all', checked: Boolean(e?.target?.checked), allKeys: ctx.allKeys }) }))) : null,
      ...columns.map((c, i) => h('th', { scope: 'col', ...buildTableHeadCellAttrs(ctx, c, i) }, [h('span', { class: 'hs-table-head-inner' }, c.sortable ? buildTableSortButton(ctx, c) : (typeof c.title === 'string' ? text(c.title) : c.title)), buildTableResizer(ctx, c)])),
    ])),
  ]));
}

function tableTipOf(ctx, c, row, i, value) {
  if (c.tooltip === true) return value === undefined || value === null ? undefined : (typeof value === 'object' ? undefined : String(value));
  if (typeof c.tooltip === 'function') { const t = c.tooltip(row, i); return t === undefined || t === null ? undefined : String(t); }
  if (typeof c.tooltip === 'string') return c.tooltip;
  return undefined;
}

function buildTableCell(ctx, c, row, i, colIndex) {
  const value = typeof c.render === 'function' ? c.render(row, i) : row[c.key];
  const tip = tableTipOf(ctx, c, row, i, value);
  return h('td', {
    class: cls('hs-table-cell', c.align === 'center' ? 'is-align-center' : '', c.align === 'right' ? 'is-align-right' : '', c.muted ? 'is-muted' : '', c.mono ? 'is-mono' : '', buildTablePinClass(ctx, c, colIndex)),
    'data-col-key': c.key, 'data-pinned': tablePinnedOf(ctx.frozenCount, c, colIndex) ?? undefined, style: buildTableColumnStyle(ctx, c, colIndex, 'cell'),
  }, h('div', {
    class: cls('hs-table-cell-inner', tip ? 'has-tip' : ''), ...(tip ? { tabindex: '0', 'data-tooltip': tip, title: tip } : {}),
  }, value === undefined || value === null ? '' : (typeof value === 'object' ? value : text(value))));
}

function buildTableRow(ctx, row, i) {
  const k = ctx.rowKey(row, i);
  const selected = ctx.selectedKeys.includes(k);
  return h('tr', {
    class: 'hs-table-row', 'data-row-index': i, 'data-row-key': k, 'data-state': selected ? 'selected' : 'idle',
    onClick: ctx.p.onRowClick ? () => ctx.p.onRowClick(row) : undefined,
  }, [
    ctx.selectable ? h('td', { class: 'hs-table-cell hs-table-select-cell', onClick: (e) => e?.stopPropagation?.() }, h('label', { class: 'hs-table-select-hit' }, h('input', { type: 'checkbox', class: 'hs-table-select', 'aria-label': `选择第 ${i + 1} 行`, checked: selected, onChange: (e) => ctx.dispatch({ type: 'select.toggle', key: k, checked: Boolean(e?.target?.checked), shiftKey: Boolean(e?.shiftKey), allKeys: ctx.allKeys }) }))) : null,
    ...ctx.columns.map((c, ci) => buildTableCell(ctx, c, row, i, ci)),
  ]);
}

function buildTableBody(ctx) {
  const { empty, p, collapsed, dispatch, colGroup, flatRows, colSpan, state } = ctx;
  let bodyNodes = [];
  let virtualRange = null;
  if (empty) bodyNodes = [h('div', { class: 'hs-table-empty' }, text(p.empty ?? p.emptyText ?? '暂无数据'))];
  else if (p.groups) {
    p.groups.forEach((g) => {
      const id = String(g.key ?? g.label ?? 'group');
      const isCollapsed = collapsed.includes(id);
      bodyNodes.push(h('div', { class: 'hs-table-group-row', 'data-collapsed': isCollapsed || undefined }, [
        h('button', { type: 'button', class: 'hs-table-group-toggle', 'aria-expanded': isCollapsed ? 'false' : 'true', onClick: () => dispatch({ type: 'group.toggle', key: id }) }, [h('span', { class: 'hs-table-group-arrow', 'aria-hidden': 'true' }, isCollapsed ? '▸' : '▾'), text(g.label ?? id)]),
      ]));
      if (!isCollapsed) bodyNodes.push(h('table', { class: 'hs-table-el' }, [colGroup, h('tbody', {}, (g.rows ?? []).map((r, i) => buildTableRow(ctx, r, flatRows.indexOf(r) >= 0 ? flatRows.indexOf(r) : i)))]));
    });
  } else if (p.virtual) {
    const vOpts = typeof p.virtual === 'object' && p.virtual ? p.virtual : {};
    const rowHeight = Math.max(16, Number(p.rowHeight ?? vOpts.rowHeight ?? (p.density === 'compact' ? 32 : 40)));
    const viewportHeight = Math.max(rowHeight, Number(p.viewportHeight ?? vOpts.viewportHeight ?? 400));
    const overscan = Math.max(0, Math.trunc(Number(p.overscan ?? vOpts.overscan ?? 4)));
    const scrollTop = Math.max(0, Number(state?.scrollTop ?? p.scrollTop ?? 0));
    const total = flatRows.length;
    const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
    const end = Math.min(total, Math.ceil((scrollTop + viewportHeight) / rowHeight) + overscan + 1);
    virtualRange = { start, end, total, rowHeight, viewportHeight };
    const rows = [];
    if (start > 0) rows.push(h('tr', { class: 'hs-table-pad', 'data-spacer': 'top', 'aria-hidden': 'true', style: { height: `${start * rowHeight}px` } }, h('td', { colspan: String(colSpan) })));
    for (let i = start; i < end; i++) rows.push(buildTableRow(ctx, flatRows[i], i));
    if (end < total) rows.push(h('tr', { class: 'hs-table-pad', 'data-spacer': 'bottom', 'aria-hidden': 'true', style: { height: `${(total - end) * rowHeight}px` } }, h('td', { colspan: String(colSpan) })));
    bodyNodes = [h('table', { class: 'hs-table-el' }, [colGroup, h('tbody', {}, rows)])];
  } else {
    bodyNodes = [h('table', { class: 'hs-table-el' }, [colGroup, h('tbody', {}, (p.rows ?? []).map((r, i) => buildTableRow(ctx, r, i)))])];
  }
  ctx.virtualRange = virtualRange;
  return bodyNodes;
}

function buildTableScrollProps(ctx) {
  const scrollProps = { class: 'hs-table-scroll' };
  if (ctx.p.virtual) {
    scrollProps.style = { maxHeight: `${ctx.virtualRange ? ctx.virtualRange.viewportHeight : Number(ctx.p.viewportHeight ?? 400)}px` };
    scrollProps.onScroll = (e) => ctx.dispatch({ type: 'scroll', top: e?.target?.scrollTop ?? 0 });
  }
  return scrollProps;
}

function renderTableShell(ctx, head, bodyNodes, scrollProps) {
  const { p, selectable, empty, hasPinStart, hasPinEnd, virtualRange } = ctx;
  return h('div', {
    class: cls('hs-table', selectable ? 'has-select' : '', empty ? 'is-empty' : '', hasPinStart ? 'has-pin-start' : '', hasPinEnd ? 'has-pin-end' : '', p.className),
    'data-density': p.density ?? 'comfortable',
    'data-virtual': p.virtual ? 'true' : undefined,
    'data-virtual-range': virtualRange ? `${virtualRange.start}-${virtualRange.end}` : undefined,
  }, [
    head,
    h('div', { class: 'hs-table-body-frame' }, h('div', scrollProps, bodyNodes)),
    p.footer ? h('div', { class: 'hs-table-footer' }, p.footer) : null,
  ]);
}

/** renderTable 的编排入口：准备上下文 → colgroup/表头 → 表体 → 滚动容器 → 外壳。 */
export function renderTableVNode(input) {
  const ctx = prepareTableContext(input);
  ctx.colGroup = buildTableColGroup(ctx);
  const head = buildTableHead(ctx);
  const bodyNodes = buildTableBody(ctx);
  const scrollProps = buildTableScrollProps(ctx);
  return renderTableShell(ctx, head, bodyNodes, scrollProps);
}
