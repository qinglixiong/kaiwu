import type { TableRow, TableColumn, TableDataMode, TableSelectionMode, TableRowKey, PaginationState, PaginationResult, RowSelectionInput, RowSelectionState, ColumnPinningState, SelectionSummary, ToggleRowSelectionOptions, TableStateDraft, NormalizedTableState, ApplyTableQueryInput, TableQueryResult } from './types.d.ts';
export type { TableDataMode, TableSelectionMode, TableRowKey, PaginationInput, PaginationState, PaginationResult, RowSelectionInput, RowSelectionState, ColumnPinningState, SelectionSummary, ToggleRowSelectionOptions, TableStateDraft, NormalizedTableState, ApplyTableQueryInput, TableQueryResult } from './types.d.ts';

// Table 能力资产 · 分页 / 行选择 / 列状态 / 查询管线纯计算（拷源码来自 archive/legacy-platform/client-runtime/A05_compute/src/table/{pagination,selection,column-state,query}.mjs）
import { normalizeColumns, resolveColumns, computePinnedOffsets, columnValue } from './compute-core.ts';
import { normalizeSorting, sortRows } from './compute-core.ts';
import { normalizeColumnFilters, filterRowsByColumns, filterRowsByGlobal } from './compute-core.ts';

// A05 端侧计算层 · Table 分页（纯函数）
// 行业通用语义：pageIndex 从 0 起（TanStack/MUI 一致）；pageSize 正数；越界收敛到合法页。

export const DEFAULT_PAGE_SIZE = 20;
export const PAGE_SIZE_OPTIONS = Object.freeze([10, 20, 50, 100]);

export function normalizePageSize(pageSize: unknown): number {
  const n = Number(pageSize);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_PAGE_SIZE;
}

export function normalizePagination(pagination: unknown = {}, total: unknown = 0): PaginationState {
  const source: Record<string, unknown> = pagination && typeof pagination === 'object' && !Array.isArray(pagination)
    ? (pagination as Record<string, unknown>)
    : {};
  const pageSize = normalizePageSize(source['pageSize']);
  const totalRows = typeof total === 'number' && Number.isFinite(total) ? Math.max(0, Math.trunc(total)) : 0;
  const pageCount = Math.max(1, Math.ceil(totalRows / pageSize));
  const rawPageIndex = source['pageIndex'];
  const rawIndex = typeof rawPageIndex === 'number' && Number.isInteger(rawPageIndex) ? rawPageIndex : 0;
  const pageIndex = Math.min(Math.max(0, rawIndex), pageCount - 1);
  return { pageIndex, pageSize, pageCount, total: totalRows };
}

export function paginateRows<T>(rows: T[], pagination?: unknown, total?: number): PaginationResult<T> {
  const resolved = normalizePagination(pagination, total ?? rows.length);
  const start = resolved.pageIndex * resolved.pageSize;
  return {
    ...resolved,
    start,
    end: Math.min(start + resolved.pageSize, resolved.total),
    rows: rows.slice(start, start + resolved.pageSize),
  };
}

export function pageIndexFor(index: unknown, pageSize: unknown, total: unknown): PaginationState {
  return normalizePagination({ pageIndex: index, pageSize }, total);
}
// A05 端侧计算层 · Table 行选择（纯函数）
// 语义：按 rowKey 识别行；跨页按 key 保留；Shift 区间只作用于传入的当前页可见 keys；
// 表头全选只作用于当前页（select all filtered 为后续 planned 能力）。

export function rowKeyOf(row: TableRow, index: number, rowKey?: TableRowKey): string {
  if (typeof rowKey === 'function') return String(rowKey(row, index));
  if (typeof rowKey === 'string' && rowKey) return String(row?.[rowKey]);
  if (row && typeof row === 'object' && row['id'] !== undefined) return String(row['id']);
  return String(index);
}

export function normalizeRowSelection(input: unknown, mode: unknown = 'multiple'): RowSelectionState {
  const safeMode: TableSelectionMode = mode === 'single' ? 'single' : 'multiple';
  const source: Record<string, unknown> = Array.isArray(input)
    ? { selectedKeys: input }
    : input && typeof input === 'object'
      ? (input as Record<string, unknown>)
      : {};
  const rawKeys: unknown[] = Array.isArray(source['selectedKeys']) ? source['selectedKeys'] : [];
  const keys = rawKeys.map(String);
  const unique = safeMode === 'single' ? [...new Set(keys)].slice(-1) : [...new Set(keys)];
  const anchor = source['anchorKey'];
  return {
    mode: safeMode,
    selectedKeys: unique,
    anchorKey: anchor === undefined || anchor === null ? null : String(anchor),
  };
}

export function isRowSelectable(row: TableRow, selectable?: ((row: TableRow) => boolean) | null): boolean {
  if (typeof selectable === 'function') return Boolean(selectable(row));
  return true;
}

export function selectableKeysOf(
  rows: TableRow[],
  rowKey: TableRowKey | undefined,
  selectable?: ((row: TableRow) => boolean) | null,
): string[] {
  return rows
    .map((row, index) => ({ row, key: rowKeyOf(row, index, rowKey) }))
    .filter(({ row }) => isRowSelectable(row, selectable))
    .map(({ key }) => key);
}

export function toggleRowSelection(
  selection: RowSelectionInput | null | undefined,
  key: unknown,
  options: ToggleRowSelectionOptions = {},
): RowSelectionState {
  const state = normalizeRowSelection(selection, options.mode ?? selection?.mode);
  const target = String(key);
  const selectable = options.selectableKeys ? new Set(options.selectableKeys.map(String)) : null;
  if (selectable && !selectable.has(target)) return state;
  const checked = options.checked === undefined ? !state.selectedKeys.includes(target) : Boolean(options.checked);
  if (state.mode === 'single') {
    return { mode: 'single', selectedKeys: checked ? [target] : [], anchorKey: checked ? target : null };
  }
  let selected = state.selectedKeys;
  const allKeys = options.allKeys;
  if (options.shiftKey && state.anchorKey && state.anchorKey !== target && Array.isArray(allKeys)) {
    const keys: string[] = allKeys.map(String);
    const a = keys.indexOf(state.anchorKey);
    const b = keys.indexOf(target);
    if (a >= 0 && b >= 0) {
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const range = keys.slice(lo, hi + 1).filter((k) => !selectable || selectable.has(k));
      selected = checked ? [...new Set([...selected, ...range])] : selected.filter((k) => !range.includes(k));
    } else {
      selected = checked ? [...new Set([...selected, target])] : selected.filter((k) => k !== target);
    }
  } else {
    selected = checked ? [...new Set([...selected, target])] : selected.filter((k) => k !== target);
  }
  return { mode: 'multiple', selectedKeys: selected, anchorKey: options.shiftKey ? target : target };
}

export function toggleAllPageSelection(
  selection: RowSelectionInput | null | undefined,
  allKeys: readonly unknown[],
  checked: boolean,
): RowSelectionState {
  const state = normalizeRowSelection(selection, selection?.mode ?? 'multiple');
  const keys = [...new Set((allKeys || []).map(String))];
  if (state.mode === 'single') {
    const first = keys[0];
    return {
      mode: 'single',
      selectedKeys: checked && first !== undefined ? [first] : [],
      anchorKey: checked && first !== undefined ? first : null,
    };
  }
  const selected = checked ? [...new Set([...state.selectedKeys, ...keys])] : state.selectedKeys.filter((k) => !keys.includes(k));
  return { mode: 'multiple', selectedKeys: selected, anchorKey: null };
}

export function selectionSummary(
  rows: TableRow[],
  rowKey: TableRowKey | undefined,
  selectedKeys?: readonly string[],
): SelectionSummary {
  const keys = rows.map((row, index) => rowKeyOf(row, index, rowKey));
  const set = new Set(selectedKeys || []);
  const selectedOnPage = keys.filter((k) => set.has(k)).length;
  return {
    pageCount: keys.length,
    selectedOnPage,
    allSelected: keys.length > 0 && selectedOnPage === keys.length,
    someSelected: selectedOnPage > 0 && selectedOnPage < keys.length,
  };
}
// A05 端侧计算层 · Table 列状态（显隐 / 顺序 / 宽度 / 固定，纯函数）

export const DEFAULT_COLUMN_WIDTH = 120;
export const MIN_COLUMN_WIDTH = 48;
export const MAX_COLUMN_WIDTH = 1200;

export function normalizeColumnVisibility(input: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [field, visible] of Object.entries(input as Record<string, unknown>)) {
    if (typeof visible === 'boolean') out[field] = visible;
  }
  return out;
}

export function normalizeColumnOrder(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const list: unknown[] = input;
  return [...new Set(list.filter((v): v is string => typeof v === 'string' && v !== ''))];
}

export function normalizeColumnSizing(input: unknown, columns: readonly TableColumn[] = []): Record<string, number> {
  const out: Record<string, number> = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  const byField = new Map<string, TableColumn>(columns.map((c) => [c.field, c] as const));
  for (const [field, raw] of Object.entries(input as Record<string, unknown>)) {
    const value = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>)['width'] : raw;
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) continue;
    const col = byField.get(field);
    const min = Math.max(MIN_COLUMN_WIDTH, Number(col?.minWidth) || 0);
    const max = Math.min(MAX_COLUMN_WIDTH, Number(col?.maxWidth) || MAX_COLUMN_WIDTH);
    out[field] = Math.round(Math.min(Math.max(n, min), Math.max(min, max)));
  }
  return out;
}

export function normalizeColumnPinning(input: unknown): ColumnPinningState {
  const source: Record<string, unknown> = input && typeof input === 'object' && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : {};
  const pick = (list: unknown): string[] => (
    Array.isArray(list)
      ? [...new Set((list as unknown[]).filter((v): v is string => typeof v === 'string' && v !== ''))]
      : []
  );
  return { start: pick(source['start']), end: pick(source['end']) };
}

export function toggleColumnVisibility(visibility: unknown, field: string): Record<string, boolean> {
  const next: Record<string, boolean> = { ...normalizeColumnVisibility(visibility) };
  next[field] = next[field] === false;
  return next;
}

export function setColumnVisibility(visibility: unknown, field: string, visible: unknown): Record<string, boolean> {
  return { ...normalizeColumnVisibility(visibility), [field]: Boolean(visible) };
}

export function moveColumn(order: unknown, allFields: readonly string[], field: string, toIndex: unknown): string[] {
  const base = normalizeColumnOrder(order);
  const rest = base.filter((f) => allFields.includes(f));
  for (const f of allFields) if (!rest.includes(f)) rest.push(f);
  const from = rest.indexOf(field);
  if (from < 0) return base;
  const [item] = rest.splice(from, 1);
  if (item === undefined) return base;
  const target = Math.min(Math.max(0, typeof toIndex === 'number' && Number.isInteger(toIndex) ? toIndex : from), rest.length);
  rest.splice(target, 0, item);
  return rest;
}

export function resizeColumn(sizing: unknown, column: string | TableColumn, width: unknown): Record<string, number> {
  const meta = typeof column === 'string' ? undefined : column;
  const key = typeof column === 'string' ? column : column.field;
  const min = Math.max(MIN_COLUMN_WIDTH, Number(meta?.minWidth) || 0);
  const max = Math.min(MAX_COLUMN_WIDTH, Number(meta?.maxWidth) || MAX_COLUMN_WIDTH);
  const nextWidth = Math.round(Math.min(Math.max(Number(width) || 0, min), Math.max(min, max)));
  return { ...normalizeColumnSizing(sizing, meta ? [meta] : []), [key]: nextWidth };
}

export function resizeColumnBy(
  sizing: unknown,
  column: string | TableColumn,
  delta: unknown,
  fallbackWidth = DEFAULT_COLUMN_WIDTH,
): Record<string, number> {
  const meta = typeof column === 'string' ? undefined : column;
  const field = typeof column === 'string' ? column : column.field;
  const sizingRecord: Record<string, unknown> = sizing && typeof sizing === 'object' && !Array.isArray(sizing)
    ? (sizing as Record<string, unknown>)
    : {};
  const current = Number(sizingRecord[field] ?? meta?.width) || fallbackWidth;
  return resizeColumn(sizing, column, current + Number(delta || 0));
}

export function pinColumn(pinning: unknown, field: string, pinned: unknown): ColumnPinningState {
  const next = normalizeColumnPinning(pinning);
  const start = next.start.filter((f) => f !== field);
  const end = next.end.filter((f) => f !== field);
  if (pinned === 'start') start.push(field);
  else if (pinned === 'end') end.push(field);
  return { start, end };
}
// A05 端侧计算层 · Table 查询管线与可序列化状态（纯函数）
// 客户端管线：rows → 列筛选 → 全局搜索 → 排序 → 分页；服务端模式跳过本地计算，直接透传当前页。

export const TABLE_DATA_MODES: readonly TableDataMode[] = Object.freeze(['client', 'server']);

export function emptyTableState(): TableStateDraft {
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

export function normalizeTableState(input: unknown = {}, columns: readonly TableColumn[] = []): NormalizedTableState {
  const src: Record<string, unknown> = input && typeof input === 'object' && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : {};
  const rowSelectionInput = src['rowSelection'];
  const rowSelectionMode = rowSelectionInput && typeof rowSelectionInput === 'object' && !Array.isArray(rowSelectionInput)
    ? (rowSelectionInput as Record<string, unknown>)['mode']
    : undefined;
  const mode = rowSelectionMode ?? src['selectionMode'] ?? 'multiple';
  return {
    sorting: normalizeSorting(src['sorting']),
    columnFilters: normalizeColumnFilters(src['columnFilters']),
    globalFilter: String(src['globalFilter'] ?? ''),
    pagination: normalizePagination(src['pagination'] || {}, 0),
    rowSelection: normalizeRowSelection(rowSelectionInput, mode),
    columnVisibility: normalizeColumnVisibility(src['columnVisibility']),
    columnOrder: normalizeColumnOrder(src['columnOrder']),
    columnSizing: normalizeColumnSizing(src['columnSizing'], normalizeColumns(columns)),
    columnPinning: normalizeColumnPinning(src['columnPinning']),
  };
}

export function tableStateSnapshot(state: unknown, columns: readonly TableColumn[] = []): NormalizedTableState {
  const s = normalizeTableState(state, columns);
  return JSON.parse(JSON.stringify(s)) as NormalizedTableState;
}

export function applyTableQuery<T extends TableRow = TableRow>({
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
}: ApplyTableQueryInput<T> = {}): TableQueryResult<T> {
  const normalizedColumns = normalizeColumns(columns);
  const mode: TableDataMode = dataMode === 'server' ? 'server' : 'client';
  const visibleColumns = resolveColumns(normalizedColumns, { columnOrder, columnVisibility, columnSizing, columnPinning });
  const safeRows: T[] = Array.isArray(rows) ? rows : [];
  const filters = normalizeColumnFilters(columnFilters);
  const sortingRules = normalizeSorting(sorting);

  let filtered = safeRows;
  let sorted = safeRows;
  if (mode === 'client') {
    filtered = filterRowsByColumns(safeRows, filters, visibleColumns);
    filtered = filterRowsByGlobal(filtered, globalFilter, visibleColumns);
    sorted = sortRows(filtered, sortingRules, visibleColumns);
  }
  const total = mode === 'server'
    ? Math.max(0, typeof rowCount === 'number' && Number.isFinite(rowCount) ? Math.trunc(rowCount) : safeRows.length)
    : sorted.length;
  const page: PaginationResult<T> = mode === 'client'
    ? paginateRows(sorted, pagination, total)
    : { ...normalizePagination(pagination, total), start: 0, end: safeRows.length, rows: safeRows };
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
export function formatCellValue(row: TableRow, column: TableColumn): string {
  const raw = columnValue(row, column);
  if (typeof column.valueFormatter === 'function') return column.valueFormatter(raw, row, column);
  if (raw === undefined || raw === null || raw === '') return '—';
  if (column.cellType === 'boolean') return raw ? '是' : '否';
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  return String(raw);
}
