// A03 状态层 · Table 状态模型（纯 reducer / 无 DOM / 无 IO）
// 状态切片完全对齐行业通行语义：sorting / columnFilters / globalFilter / pagination /
// rowSelection / columnVisibility / columnOrder / columnSizing / columnPinning。
// 受控字段由 A02 控制器以 props 为准同步；本模型只承载可预测、可序列化的状态迁移。
import {
  emptyTableState,
  normalizeTableState,
  normalizeSorting,
  toggleSort as computeToggleSort,
  normalizeColumnFilters,
  normalizePagination,
  normalizeRowSelection,
  toggleRowSelection as computeToggleRowSelection,
  toggleAllPageSelection as computeToggleAllPageSelection,
  normalizeColumnVisibility,
  toggleColumnVisibility as computeToggleVisibility,
  normalizeColumnOrder,
  moveColumn as computeMoveColumn,
  normalizeColumnSizing,
  resizeColumn as computeResizeColumn,
  resizeColumnBy as computeResizeColumnBy,
  normalizeColumnPinning,
  pinColumn as computePinColumn,
} from '../A05_compute/index.mjs';

export const initialTableState = Object.freeze(emptyTableState());

/** 从组件 props 构造初始表格状态（受控切片优先于默认值） */
export function createTableStateFromProps(props = {}) {
  const source = {
    sorting: props.sorting ?? props.defaultSorting,
    columnFilters: props.columnFilters ?? props.defaultColumnFilters,
    globalFilter: props.globalFilter ?? props.defaultGlobalFilter,
    pagination: props.pagination ?? props.defaultPagination,
    rowSelection: props.rowSelection ?? props.defaultRowSelection,
    selectionMode: props.selectionMode,
    columnVisibility: props.columnVisibility ?? props.defaultColumnVisibility,
    columnOrder: props.columnOrder ?? props.defaultColumnOrder,
    columnSizing: props.columnSizing ?? props.defaultColumnSizing,
    columnPinning: props.columnPinning ?? props.defaultColumnPinning,
  };
  return normalizeTableState(source, props.columns || [{ field: '_' }]);
}

export const tableActions = Object.freeze({
  setSorting: (sorting) => ({ type: 'table/sorting.set', sorting }),
  toggleSort: (field, options = {}) => ({ type: 'table/sorting.toggle', field, ...options }),
  setColumnFilter: (field, condition) => ({ type: 'table/filter.column.set', field, condition }),
  setGlobalFilter: (value) => ({ type: 'table/filter.global.set', value }),
  setPagination: (pagination, rowCount) => ({ type: 'table/pagination.set', pagination, rowCount }),
  setRowSelection: (rowSelection) => ({ type: 'table/selection.set', rowSelection }),
  toggleRow: (key, options = {}) => ({ type: 'table/selection.toggle', key, ...options }),
  toggleAll: (allKeys, checked) => ({ type: 'table/selection.all', allKeys, checked }),
  toggleColumnVisibility: (field) => ({ type: 'table/column.visibility.toggle', field }),
  setColumnVisibility: (field, visible) => ({ type: 'table/column.visibility.set', field, visible }),
  setColumnOrder: (columnOrder) => ({ type: 'table/column.order.set', columnOrder }),
  moveColumn: (field, toIndex, allFields) => ({ type: 'table/column.order.move', field, toIndex, allFields }),
  resizeColumn: (field, width, column) => ({ type: 'table/column.size.set', field, width, column }),
  resizeColumnBy: (field, delta, column) => ({ type: 'table/column.size.by', field, delta, column }),
  setColumnPinning: (columnPinning) => ({ type: 'table/column.pinning.set', columnPinning }),
  pinColumn: (field, pinned) => ({ type: 'table/column.pinning.pin', field, pinned }),
  reset: () => ({ type: 'table/state.reset' }),
});

export function tableReducer(state = initialTableState, action = {}) {
  switch (action?.type) {
    case 'table/sorting.set':
      return { ...state, sorting: normalizeSorting(action.sorting) };
    case 'table/sorting.toggle': {
      const sorting = computeToggleSort(state.sorting, action.field, { multi: Boolean(action.multi), initialDir: action.initialDir });
      return { ...state, sorting, pagination: action.autoResetPageIndex === false ? state.pagination : { ...state.pagination, pageIndex: 0 } };
    }
    case 'table/filter.column.set': {
      const next = { ...state.columnFilters };
      if (action.condition === undefined || action.condition === null) delete next[action.field];
      else next[action.field] = action.condition;
      const columnFilters = normalizeColumnFilters(next);
      return { ...state, columnFilters, pagination: action.autoResetPageIndex === false ? state.pagination : { ...state.pagination, pageIndex: 0 } };
    }
    case 'table/filter.global.set':
      return { ...state, globalFilter: String(action.value ?? ''), pagination: action.autoResetPageIndex === false ? state.pagination : { ...state.pagination, pageIndex: 0 } };
    case 'table/pagination.set': {
      const merged = { ...state.pagination, ...(action.pagination || {}) };
      return { ...state, pagination: normalizePagination(merged, action.rowCount ?? state.pagination.total ?? 0) };
    }
    case 'table/selection.set':
      return { ...state, rowSelection: normalizeRowSelection(action.rowSelection, action.rowSelection?.mode ?? state.rowSelection.mode) };
    case 'table/selection.toggle':
      return { ...state, rowSelection: computeToggleRowSelection(state.rowSelection, action.key, action) };
    case 'table/selection.all':
      return { ...state, rowSelection: computeToggleAllPageSelection(state.rowSelection, action.allKeys, action.checked) };
    case 'table/column.visibility.toggle':
      return { ...state, columnVisibility: computeToggleVisibility(state.columnVisibility, action.field) };
    case 'table/column.visibility.set':
      return { ...state, columnVisibility: { ...state.columnVisibility, [action.field]: Boolean(action.visible) } };
    case 'table/column.order.set':
      return { ...state, columnOrder: normalizeColumnOrder(action.columnOrder) };
    case 'table/column.order.move':
      return { ...state, columnOrder: computeMoveColumn(state.columnOrder, action.allFields || [], action.field, action.toIndex) };
    case 'table/column.size.set':
      return { ...state, columnSizing: computeResizeColumn(state.columnSizing, action.column || action.field, action.width) };
    case 'table/column.size.by':
      return { ...state, columnSizing: computeResizeColumnBy(state.columnSizing, action.column || action.field, action.delta) };
    case 'table/column.pinning.set':
      return { ...state, columnPinning: normalizeColumnPinning(action.columnPinning) };
    case 'table/column.pinning.pin':
      return { ...state, columnPinning: computePinColumn(state.columnPinning, action.field, action.pinned) };
    case 'table/state.reset':
      return emptyTableState();
    default:
      return state;
  }
}

/** 受控同步：以 props 中出现的切片覆盖内部状态，未提供者保持内部值 */
export function syncTableStateWithProps(state, props = {}) {
  let next = state;
  const assign = (value) => {
    const merged = { ...next, ...value };
    next = merged;
  };
  if (props.sorting !== undefined) assign({ sorting: normalizeSorting(props.sorting) });
  if (props.columnFilters !== undefined) assign({ columnFilters: normalizeColumnFilters(props.columnFilters) });
  if (props.globalFilter !== undefined) assign({ globalFilter: String(props.globalFilter ?? '') });
  if (props.pagination !== undefined) assign({ pagination: normalizePagination(props.pagination, props.rowCount ?? 0) });
  if (props.rowSelection !== undefined) assign({ rowSelection: normalizeRowSelection(props.rowSelection, props.selectionMode ?? props.rowSelection?.mode) });
  if (props.selectionMode !== undefined && props.rowSelection === undefined) assign({ rowSelection: { ...next.rowSelection, mode: props.selectionMode === 'single' ? 'single' : 'multiple' } });
  if (props.columnVisibility !== undefined) assign({ columnVisibility: normalizeColumnVisibility(props.columnVisibility) });
  if (props.columnOrder !== undefined) assign({ columnOrder: normalizeColumnOrder(props.columnOrder) });
  if (props.columnSizing !== undefined) assign({ columnSizing: normalizeColumnSizing(props.columnSizing, props.columns || []) });
  if (props.columnPinning !== undefined) assign({ columnPinning: normalizeColumnPinning(props.columnPinning) });
  return next;
}
