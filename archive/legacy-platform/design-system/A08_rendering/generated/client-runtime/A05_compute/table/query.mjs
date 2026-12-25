// A05 端侧计算层 · Table 查询管线与可序列化状态（纯函数）
// 客户端管线：rows → 列筛选 → 全局搜索 → 排序 → 分页；服务端模式跳过本地计算，直接透传当前页。
import { normalizeColumns, resolveColumns, computePinnedOffsets, columnValue } from './columns.mjs';
import { normalizeSorting, sortRows } from './sorting.mjs';
import { normalizeColumnFilters, filterRowsByColumns, filterRowsByGlobal } from './filtering.mjs';
import { normalizePagination, paginateRows } from './pagination.mjs';
import { normalizeRowSelection } from './selection.mjs';
import {
  normalizeColumnVisibility,
  normalizeColumnOrder,
  normalizeColumnSizing,
  normalizeColumnPinning,
} from './column-state.mjs';

export const TABLE_DATA_MODES = Object.freeze(['client', 'server']);

export function emptyTableState() {
  return {
    sorting: [],
    columnFilters: {},
    globalFilter: '',
    pagination: { pageIndex: 0, pageSize: 20 },
    rowSelection: { mode: 'multiple', selectedKeys: [], anchorKey: null },
    columnVisibility: {},
    columnOrder: [],
    columnSizing: {},
    columnPinning: { start: [], end: [] },
  };
}

export function normalizeTableState(input = {}, columns = []) {
  const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const mode = src.rowSelection?.mode ?? src.selectionMode ?? 'multiple';
  return {
    sorting: normalizeSorting(src.sorting),
    columnFilters: normalizeColumnFilters(src.columnFilters),
    globalFilter: String(src.globalFilter ?? ''),
    pagination: normalizePagination(src.pagination || {}, 0),
    rowSelection: normalizeRowSelection(src.rowSelection, mode),
    columnVisibility: normalizeColumnVisibility(src.columnVisibility),
    columnOrder: normalizeColumnOrder(src.columnOrder),
    columnSizing: normalizeColumnSizing(src.columnSizing, normalizeColumns(columns || [{ field: '_' }])),
    columnPinning: normalizeColumnPinning(src.columnPinning),
  };
}

export function tableStateSnapshot(state, columns = []) {
  const s = normalizeTableState(state, columns);
  return JSON.parse(JSON.stringify(s));
}

export function applyTableQuery({
  rows = [],
  columns = [],
  sorting = [],
  columnFilters = {},
  globalFilter = '',
  pagination = {},
  rowCount,
  dataMode = 'client',
  rowSelection,
  selectionMode = 'multiple',
  columnVisibility = {},
  columnOrder = [],
  columnSizing = {},
  columnPinning = {},
} = {}) {
  const normalizedColumns = normalizeColumns(columns);
  const mode = TABLE_DATA_MODES.includes(dataMode) ? dataMode : 'client';
  const visibleColumns = resolveColumns(normalizedColumns, { columnOrder, columnVisibility, columnSizing, columnPinning });
  const safeRows = Array.isArray(rows) ? rows : [];
  const filters = normalizeColumnFilters(columnFilters);
  const sortingRules = normalizeSorting(sorting);

  let filtered = safeRows;
  let sorted = safeRows;
  if (mode === 'client') {
    filtered = filterRowsByColumns(safeRows, filters, visibleColumns);
    filtered = filterRowsByGlobal(filtered, globalFilter, visibleColumns);
    sorted = sortRows(filtered, sortingRules, visibleColumns);
  }
  const total = mode === 'server' ? Math.max(0, Number.isFinite(rowCount) ? Math.trunc(rowCount) : safeRows.length) : sorted.length;
  const page = mode === 'client' ? paginateRows(sorted, pagination, total) : { ...normalizePagination(pagination, total), start: 0, end: safeRows.length, rows: safeRows };
  return {
    dataMode: mode,
    columns: normalizedColumns,
    visibleColumns,
    pinnedOffsets: computePinnedOffsets(visibleColumns),
    allRows: safeRows,
    filteredRows: filtered,
    sortedRows: sorted,
    pageRows: page.rows,
    totalRows: total,
    pagination: page,
    sorting: sortingRules,
    columnFilters: filters,
    globalFilter: String(globalFilter ?? ''),
    rowSelection: normalizeRowSelection(rowSelection || {}, selectionMode),
    columnVisibility: normalizeColumnVisibility(columnVisibility),
    columnOrder: normalizeColumnOrder(columnOrder),
    columnSizing: normalizeColumnSizing(columnSizing, normalizedColumns),
    columnPinning: normalizeColumnPinning(columnPinning),
  };
}

/** 取单元格显示文本（valueFormatter 优先，其余按类型转展示串） */
export function formatCellValue(row, column) {
  const raw = columnValue(row, column);
  if (typeof column.valueFormatter === 'function') return column.valueFormatter(raw, row, column);
  if (raw === undefined || raw === null || raw === '') return '—';
  if (column.cellType === 'boolean') return raw ? '是' : '否';
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  return String(raw);
}
