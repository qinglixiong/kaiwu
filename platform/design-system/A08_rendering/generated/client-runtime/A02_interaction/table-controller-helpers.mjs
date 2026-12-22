// table.mjs 中 createTableController 事件 reducer 的拆分实现（框架无关纯逻辑）。
// 每个 handle* 对应原 switch 的一组事件分支，返回值契约与原 reducer 完全一致：
//   { handled: true }（受控只回调）| { state, handled: true }（非受控更新内部状态）| null（未处理）。
import {
  normalizeSorting,
  toggleSort,
  normalizeColumnFilters,
  normalizePagination,
  toggleRowSelection,
  toggleAllPageSelection,
  toggleColumnVisibility,
  moveColumn,
  resizeColumn,
  resizeColumnBy,
  pinColumn,
} from '../A05_compute/index.mjs';
import { createTableStateFromProps } from '../A03_state/index.mjs';

function controlled(props, key) {
  return props[key] !== undefined;
}

function emitFilters(props, state, columnFilters, globalFilter) {
  props.onFilteringChange?.({ columnFilters, globalFilter });
}

function resetPageIfNeeded(state, props, helpers) {
  if (props.autoResetPageIndex === false) return state;
  const next = { ...state.pagination, pageIndex: 0 };
  if (next.pageIndex === state.pagination.pageIndex) return state;
  if (!controlled(props, 'pagination')) {
    helpers.emit('onPaginationChange', next);
    return { ...state, pagination: next };
  }
  return state;
}

function handleSortToggle(ctx) {
  const { columns, state, ev, p, helpers, emit } = ctx;
  const field = String(ev.field ?? ev.key ?? '');
  const column = columns.find((c) => c.field === field);
  if (!column || !column.sortable) return { handled: true };
  const current = controlled(p, 'sorting') ? normalizeSorting(p.sorting) : state.sorting;
  const next = toggleSort(current, field, { multi: Boolean(ev.multi ?? ev.shiftKey), initialDir: ev.initialDir });
  emit('onSortingChange', next);
  if (controlled(p, 'sorting')) return { handled: true };
  let nextState = { ...state, sorting: next };
  if (p.autoResetPageIndex !== false) nextState = resetPageIfNeeded({ ...state, sorting: next }, p, helpers) || nextState;
  return { state: nextState, handled: true };
}

function handleFilterColumn(ctx) {
  const { columns, state, ev, p, helpers } = ctx;
  const field = String(ev.field ?? '');
  const column = columns.find((c) => c.field === field);
  if (!column || !column.filterable) return { handled: true };
  const current = controlled(p, 'columnFilters') ? normalizeColumnFilters(p.columnFilters) : state.columnFilters;
  const raw = { ...current };
  if (ev.condition === undefined || ev.condition === null) delete raw[field];
  else raw[field] = ev.condition;
  const columnFilters = normalizeColumnFilters(raw);
  const globalFilter = controlled(p, 'globalFilter') ? String(p.globalFilter ?? '') : state.globalFilter;
  emitFilters(p, state, columnFilters, globalFilter);
  if (controlled(p, 'columnFilters')) return { handled: true };
  let nextState = { ...state, columnFilters };
  if (p.autoResetPageIndex !== false) nextState = resetPageIfNeeded(nextState, p, helpers) || nextState;
  return { state: nextState, handled: true };
}

function handleFilterGlobal(ctx) {
  const { state, ev, p, helpers } = ctx;
  const globalFilter = String(ev.value ?? '');
  const columnFilters = controlled(p, 'columnFilters') ? normalizeColumnFilters(p.columnFilters) : state.columnFilters;
  emitFilters(p, state, columnFilters, globalFilter);
  if (controlled(p, 'globalFilter')) return { handled: true };
  let nextState = { ...state, globalFilter };
  if (p.autoResetPageIndex !== false) nextState = resetPageIfNeeded(nextState, p, helpers) || nextState;
  return { state: nextState, handled: true };
}

function handlePageChange(ctx) {
  const { state, ev, p, emit } = ctx;
  const current = controlled(p, 'pagination') ? normalizePagination(p.pagination, p.rowCount ?? 0) : state.pagination;
  const rowCount = p.rowCount ?? current.total ?? 0;
  let pageIndex = Number.isInteger(ev.pageIndex) ? ev.pageIndex : current.pageIndex;
  if (ev.action === 'first') pageIndex = 0;
  else if (ev.action === 'last') pageIndex = Number.MAX_SAFE_INTEGER;
  else if (ev.action === 'next') pageIndex = current.pageIndex + 1;
  else if (ev.action === 'prev') pageIndex = current.pageIndex - 1;
  const next = normalizePagination({ pageIndex, pageSize: current.pageSize }, rowCount);
  emit('onPaginationChange', next);
  if (controlled(p, 'pagination')) return { handled: true };
  return { state: { ...state, pagination: next }, handled: true };
}

function handlePageSize(ctx) {
  const { state, ev, p, emit } = ctx;
  const current = controlled(p, 'pagination') ? normalizePagination(p.pagination, p.rowCount ?? 0) : state.pagination;
  const next = normalizePagination({ pageIndex: 0, pageSize: ev.pageSize }, p.rowCount ?? current.total ?? 0);
  emit('onPaginationChange', next);
  if (controlled(p, 'pagination')) return { handled: true };
  return { state: { ...state, pagination: next }, handled: true };
}

function handleRowSelect(ctx) {
  const { state, ev, p, emit } = ctx;
  const current = controlled(p, 'rowSelection') ? p.rowSelection : state.rowSelection;
  const mode = p.selectionMode ?? current?.mode ?? 'multiple';
  const next = toggleRowSelection(current, ev.rowKey ?? ev.key, {
    mode,
    checked: ev.checked,
    shiftKey: Boolean(ev.shiftKey),
    allKeys: ev.allKeys,
    selectableKeys: ev.selectableKeys,
  });
  emit('onRowSelectionChange', next);
  if (controlled(p, 'rowSelection')) return { handled: true };
  return { state: { ...state, rowSelection: next }, handled: true };
}

function handleSelectionAll(ctx) {
  const { state, ev, p, emit } = ctx;
  const current = controlled(p, 'rowSelection') ? p.rowSelection : state.rowSelection;
  const next = toggleAllPageSelection(current, ev.allKeys, Boolean(ev.checked));
  emit('onRowSelectionChange', next);
  if (controlled(p, 'rowSelection')) return { handled: true };
  return { state: { ...state, rowSelection: next }, handled: true };
}

function handleColumnVisibility(ctx) {
  const { columns, state, ev, p, emit } = ctx;
  const column = columns.find((c) => c.field === ev.field);
  if (!column || !column.hideable) return { handled: true };
  const current = controlled(p, 'columnVisibility') ? p.columnVisibility : state.columnVisibility;
  const next = toggleColumnVisibility(current, ev.field);
  emit('onColumnVisibilityChange', next);
  if (controlled(p, 'columnVisibility')) return { handled: true };
  return { state: { ...state, columnVisibility: next }, handled: true };
}

function handleColumnOrder(ctx) {
  const { columns, state, ev, p, emit } = ctx;
  const current = controlled(p, 'columnOrder') ? p.columnOrder : state.columnOrder;
  const allFields = ev.allFields || columns.map((c) => c.field);
  const next = moveColumn(current, allFields, ev.field, ev.toIndex);
  emit('onColumnOrderChange', next);
  if (controlled(p, 'columnOrder')) return { handled: true };
  return { state: { ...state, columnOrder: next }, handled: true };
}

function handleColumnResize(ctx) {
  const { columns, state, ev, p, emit } = ctx;
  const column = columns.find((c) => c.field === ev.field);
  if (!column || !column.resizable) return { handled: true };
  const current = controlled(p, 'columnSizing') ? p.columnSizing : state.columnSizing;
  const next = ev.type === 'column.resize'
    ? resizeColumn(current, column, ev.width)
    : resizeColumnBy(current, column, ev.delta);
  emit('onColumnSizingChange', next);
  if (controlled(p, 'columnSizing')) return { handled: true };
  return { state: { ...state, columnSizing: next }, handled: true };
}

function handleColumnPin(ctx) {
  const { columns, state, ev, p, emit } = ctx;
  const column = columns.find((c) => c.field === ev.field);
  if (!column || !column.pinnable) return { handled: true };
  const current = controlled(p, 'columnPinning') ? p.columnPinning : state.columnPinning;
  const next = pinColumn(current, ev.field, ev.pinned);
  emit('onColumnPinningChange', next);
  if (controlled(p, 'columnPinning')) return { handled: true };
  return { state: { ...state, columnPinning: next }, handled: true };
}

function handleKeydown(ctx) {
  const { columns, state, ev, p, helpers, emit } = ctx;
  const key = String(ev.key ?? '');
  if (ev.context === 'column-resize') {
    const column = columns.find((c) => c.field === ev.field);
    if (!column || !column.resizable) return null;
    const step = Number(p.resizeStep ?? 16);
    const delta = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : null;
    if (delta === null) return null;
    const current = controlled(p, 'columnSizing') ? p.columnSizing : state.columnSizing;
    const next = resizeColumnBy(current, column, delta);
    emit('onColumnSizingChange', next);
    if (controlled(p, 'columnSizing')) return { handled: true };
    return { state: { ...state, columnSizing: next }, handled: true };
  }
  if (ev.context === 'sort' && (key === 'Enter' || key === ' ')) {
    const field = String(ev.field ?? '');
    const column = columns.find((c) => c.field === field);
    if (!column || !column.sortable) return { handled: true };
    const current = controlled(p, 'sorting') ? normalizeSorting(p.sorting) : state.sorting;
    const next = toggleSort(current, field, { multi: Boolean(ev.shiftKey) });
    emit('onSortingChange', next);
    if (controlled(p, 'sorting')) return { handled: true };
    let nextState = { ...state, sorting: next };
    if (p.autoResetPageIndex !== false) nextState = resetPageIfNeeded(nextState, p, helpers) || nextState;
    return { state: nextState, handled: true };
  }
  return null;
}

function handleStateReset(ctx) {
  const { p } = ctx;
  const next = createTableStateFromProps(p);
  return { state: next, handled: true };
}

/** 事件类型 → 分支处理器分发；default 与原 switch 一致返回 null。 */
export function handleTableEvent(ctx) {
  switch (ctx.ev.type) {
    case 'sort.toggle':
    case 'table.sort':
      return handleSortToggle(ctx);
    case 'filter.column.set':
    case 'table.filter':
      return handleFilterColumn(ctx);
    case 'filter.global.set':
      return handleFilterGlobal(ctx);
    case 'page.change':
    case 'table.page.change':
      return handlePageChange(ctx);
    case 'page.size':
      return handlePageSize(ctx);
    case 'row.select':
    case 'table.row.select':
      return handleRowSelect(ctx);
    case 'selection.all':
      return handleSelectionAll(ctx);
    case 'column.visibility.toggle':
      return handleColumnVisibility(ctx);
    case 'column.order.move':
      return handleColumnOrder(ctx);
    case 'column.resize':
    case 'column.resize.by':
      return handleColumnResize(ctx);
    case 'column.pin':
      return handleColumnPin(ctx);
    case 'keydown':
      return handleKeydown(ctx);
    case 'state.reset':
      return handleStateReset(ctx);
    default:
      return null;
  }
}
