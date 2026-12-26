import type { TableRow, TableColumnAlign, TableColumnType, TableColumnPinned, TableSortDirection, TableColumn, NormalizedTableColumn, ResolveColumnsOptions, PinnedOffset, SortRule, ToggleSortOptions, SortState, FilterOperator, FilterCondition } from './types.d.ts';
export type { TableRow, TableColumnAlign, TableColumnType, TableColumnPinned, TableSortDirection, TableColumn, NormalizedTableColumn, ColumnPinningOptions, ResolveColumnsOptions, PinnedOffset, SortRule, ToggleSortOptions, SortState, FilterOperator, FilterCondition } from './types.d.ts';
// Table 能力资产 · 列模型 / 排序 / 筛选纯计算（拷源码来自 archive/legacy-platform/client-runtime/A05_compute/src/table/{columns,sorting,filtering}.mjs）
// 零 DOM、零框架、零 IO；与 A05 同口径。
// A05 端侧计算层 · Table 列模型（纯函数：零 DOM、零框架、零 IO）
// 行业通行列定义语义（对齐 AG Grid / MUI X / TanStack Table 的公开概念）：
//   field/headerName/width/minWidth/maxWidth/sortable/filterable/hideable/resizable/pinnable/pinned/align/valueFormatter
// 不接收未知列参数，避免暗参数与内部方言。
export const COLUMN_TYPES: readonly TableColumnType[] = Object.freeze(['text', 'number', 'boolean', 'date', 'tag']);
export const COLUMN_ALIGNS: readonly TableColumnAlign[] = Object.freeze(['start', 'center', 'end']);

const COLUMN_KEYS = new Set([
  'field', 'headerName', 'width', 'minWidth', 'maxWidth',
  'sortable', 'filterable', 'hideable', 'resizable', 'pinnable', 'pinned',
  'align', 'cellType', 'valueFormatter', 'sortComparator', 'accessorFn',
  'globalFilterable', 'hide',
]);

function isColumnType(value: unknown): value is TableColumnType {
  return COLUMN_TYPES.some((type) => type === value);
}

function isColumnAlign(value: unknown): value is TableColumnAlign {
  return COLUMN_ALIGNS.some((align) => align === value);
}

function positiveNumber(value: unknown, name: string, field: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new TypeError(`Table 列 ${field} 的 ${name} 必须是正数`);
  }
  return value;
}

function readOptionalFunction<F>(value: unknown, name: string, field: string): F | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'function') throw new TypeError(`Table 列 ${field} 的 ${name} 必须是函数`);
  return value as F;
}
export function normalizeColumns(columns: unknown): NormalizedTableColumn[] {
  if (!Array.isArray(columns) || columns.length === 0) throw new TypeError('Table 必须提供非空 columns 数组');
  const list: unknown[] = columns;
  const seen = new Set<string>();
  return list.map((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError(`Table columns[${index}] 必须是列定义对象`);
    const record = raw as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      if (!COLUMN_KEYS.has(key)) throw new TypeError(`Table 列定义含未登记属性：${key}`);
    }
    const field = record['field'];
    if (typeof field !== 'string' || !field.trim()) throw new TypeError(`Table columns[${index}].field 必须是非空字符串`);
    if (seen.has(field)) throw new TypeError(`Table 列 field 重复：${field}`);
    seen.add(field);
    const headerName = record['headerName'] === undefined ? field : record['headerName'];
    if (typeof headerName !== 'string' || !headerName.trim()) throw new TypeError(`Table 列 ${field} 的 headerName 必须是非空字符串`);
    const cellType = record['cellType'] ?? 'text';
    if (!isColumnType(cellType)) throw new RangeError(`Table 列 ${field} 的 cellType 不在标准取值内：${String(cellType)}`);
    const align = record['align'] ?? (cellType === 'number' ? 'end' : 'start');
    if (!isColumnAlign(align)) throw new RangeError(`Table 列 ${field} 的 align 不在标准取值内：${String(align)}`);
    const pinned = record['pinned'] ?? null;
    if (pinned !== null && pinned !== 'start' && pinned !== 'end') throw new RangeError(`Table 列 ${field} 的 pinned 只能是 start / end / null`);
    const sortComparator = readOptionalFunction<NonNullable<TableColumn['sortComparator']>>(record['sortComparator'], 'sortComparator', field);
    const valueFormatter = readOptionalFunction<NonNullable<TableColumn['valueFormatter']>>(record['valueFormatter'], 'valueFormatter', field);
    const accessorFn = readOptionalFunction<NonNullable<TableColumn['accessorFn']>>(record['accessorFn'], 'accessorFn', field);
    const minWidth = positiveNumber(record['minWidth'], 'minWidth', field);
    const maxWidth = positiveNumber(record['maxWidth'], 'maxWidth', field);
    const width = positiveNumber(record['width'], 'width', field);
    if (minWidth !== undefined && maxWidth !== undefined && minWidth > maxWidth) {
      throw new RangeError(`Table 列 ${field} 的 minWidth 不能大于 maxWidth`);
    }
    return {
      field,
      headerName,
      width,
      minWidth,
      maxWidth,
      sortable: record['sortable'] !== false,
      filterable: record['filterable'] !== false,
      hideable: record['hideable'] !== false,
      resizable: record['resizable'] !== false,
      pinnable: record['pinnable'] !== false,
      pinned,
      align,
      cellType,
      valueFormatter,
      sortComparator,
      accessorFn,
      globalFilterable: record['globalFilterable'] !== false,
      hide: record['hide'] === true,
    };
  });
}
export function columnValue(row: TableRow, column: TableColumn): unknown {
  if (typeof column.accessorFn === 'function') return column.accessorFn(row);
  return row?.[column.field];
}

/** 视图呈现列：按 columnOrder → 过滤隐藏 → 套用 columnSizing / columnPinning */
export function resolveColumns(
  columns: unknown,
  { columnOrder = [], columnVisibility = {}, columnSizing = {}, columnPinning = {} }: ResolveColumnsOptions = {},
): NormalizedTableColumn[] {
  const normalized = normalizeColumns(columns);
  const byField = new Map<string, NormalizedTableColumn>(normalized.map((c) => [c.field, c] as const));
  const ordered: NormalizedTableColumn[] = [];
  for (const field of columnOrder || []) {
    const col = byField.get(field);
    if (!col) continue;
    ordered.push(col);
    byField.delete(field);
  }
  for (const col of normalized) if (byField.has(col.field)) ordered.push(col);
  const pinnedStart = new Set(columnPinning.start || []);
  const pinnedEnd = new Set(columnPinning.end || []);
  const visible: NormalizedTableColumn[] = [];
  for (const col of ordered) {
    if (columnVisibility[col.field] === false || (columnVisibility[col.field] === undefined && col.hide)) continue;
    const sized = columnSizing[col.field];
    const width = typeof sized === 'number' && sized > 0 ? sized : col.width;
    const pinned: TableColumnPinned = pinnedStart.has(col.field) ? 'start' : pinnedEnd.has(col.field) ? 'end' : col.pinned;
    visible.push({ ...col, width, pinned });
  }
  return visible;
}

/** 固定列偏移计算：按可见列顺序返回字段 → 逻辑定位，供 A01 输出 CSS 逻辑属性 */
export function computePinnedOffsets(columns: readonly NormalizedTableColumn[], fallbackWidth = 120): Record<string, PinnedOffset> {
  const offsets: Record<string, PinnedOffset> = {};
  let start = 0;
  for (const col of columns) {
    if (col.pinned !== 'start') continue;
    const width = col.width ?? fallbackWidth;
    offsets[col.field] = { side: 'start', inset: start, width };
    start += width;
  }
  let end = 0;
  for (let i = columns.length - 1; i >= 0; i--) {
    const col = columns[i];
    if (col === undefined || col.pinned !== 'end') continue;
    const width = col.width ?? fallbackWidth;
    offsets[col.field] = { side: 'end', inset: end, width };
    end += width;
  }
  return offsets;
}
// A05 端侧计算层 · Table 排序（纯函数）
// 多键稳定排序、空值恒排最后、支持列自定义比较器；规则对象统一为 { field, dir: 'asc' | 'desc' }。

export const SORT_DIRECTIONS: readonly TableSortDirection[] = Object.freeze(['asc', 'desc']);

function normalizeRule(raw: unknown): SortRule | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const field = typeof record['field'] === 'string' ? record['field'] : typeof record['key'] === 'string' ? record['key'] : '';
  if (!field) return null;
  const dir = record['dir'] ?? record['sort'] ?? (record['desc'] === true ? 'desc' : record['desc'] === false ? 'asc' : undefined);
  if (dir !== 'asc' && dir !== 'desc') return null;
  return { field, dir };
}

/** 归一为多键规则数组：去重（保留首次出现）、丢弃脏项 */
export function normalizeSorting(input: unknown): SortRule[] {
  if (!input) return [];
  const list: unknown[] = Array.isArray(input) ? input : [input];
  const seen = new Set<string>();
  const out: SortRule[] = [];
  for (const raw of list) {
    const rule = normalizeRule(raw);
    if (!rule || seen.has(rule.field)) continue;
    seen.add(rule.field);
    out.push(rule);
  }
  return out;
}
export function sortingEqual(a: unknown, b: unknown): boolean {
  const left = normalizeSorting(a);
  const right = normalizeSorting(b);
  return left.length === right.length && left.every((r, i) => {
    const other = right[i];
    return other !== undefined && r.field === other.field && r.dir === other.dir;
  });
}

/** 点击排序：普通点击单列三态（asc → desc → 取消）；Shift 点击追加/切换多键 */
export function toggleSort(sorting: unknown, field: string, { multi = false, initialDir = 'asc' }: ToggleSortOptions = {}): SortRule[] {
  const current = normalizeSorting(sorting);
  const index = current.findIndex((r) => r.field === field);
  const existing = index < 0 ? undefined : current[index];
  const nextDir: TableSortDirection | null = existing === undefined ? initialDir : existing.dir === 'asc' ? 'desc' : null;
  if (!multi) {
    return nextDir ? [{ field, dir: nextDir }] : [];
  }
  if (index >= 0) {
    return nextDir
      ? current.map((r, i) => (i === index ? { ...r, dir: nextDir } : r))
      : current.filter((_, i) => i !== index);
  }
  return nextDir ? [...current, { field, dir: nextDir }] : current;
}

function compareValues(a: unknown, b: unknown, column?: TableColumn): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof column?.sortComparator === 'function') return Number(column.sortComparator(a, b)) || 0;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean') return Number(a) - Number(b);
  return String(a).localeCompare(String(b), 'zh-Hans-CN');
}

/** 多键稳定排序；空值无论升降序均排在最后；原始数组不修改 */
export function sortRows<T extends TableRow>(rows: T[], sorting: unknown, columns: readonly TableColumn[] = []): T[] {
  const rules = normalizeSorting(sorting);
  if (!rules.length) return [...rows];
  const byField = new Map<string, TableColumn>(columns.map((c) => [c.field, c] as const));
  return rows
    .map((row, index) => ({ row, index }))
    .sort((left, right) => {
      for (const rule of rules) {
        const column: TableColumn = byField.get(rule.field) || { field: rule.field };
        const a = columnValue(left.row, column);
        const b = columnValue(right.row, column);
        if (a == null && b == null) continue;
        if (a == null) return 1;
        if (b == null) return -1;
        const cmp = compareValues(a, b, column);
        if (cmp !== 0) return cmp * (rule.dir === 'asc' ? 1 : -1);
      }
      return left.index - right.index;
    })
    .map((item) => item.row);
}

/** 排序状态描述（供表头 aria-sort / aria-label） */
export function sortStateOf(sorting: unknown, field: string): SortState {
  const rule = normalizeSorting(sorting).find((r) => r.field === field);
  if (!rule) return { sorted: false, dir: null, ariaSort: null };
  return { sorted: true, dir: rule.dir, ariaSort: rule.dir === 'asc' ? 'ascending' : 'descending' };
}
// A05 端侧计算层 · Table 筛选（纯函数）
// 列筛选：字段间 AND；同一字段值数组按 OR（枚举多选）。
// 运算符采用行业通用名：contains / equals / startsWith / endsWith / gt / gte / lt / lte / between / isEmpty / isNotEmpty。

export const FILTER_OPERATORS: readonly FilterOperator[] = Object.freeze([
  'contains', 'equals', 'startsWith', 'endsWith',
  'gt', 'gte', 'lt', 'lte', 'between',
  'isEmpty', 'isNotEmpty',
]);

export const FILTER_OPERATOR_LABELS: Readonly<Record<FilterOperator, string>> = Object.freeze({
  contains: '包含', equals: '等于', startsWith: '开头是', endsWith: '结尾是',
  gt: '大于', gte: '大于等于', lt: '小于', lte: '小于等于', between: '区间',
  isEmpty: '为空', isNotEmpty: '不为空',
});

function isFilterOperator(value: unknown): value is FilterOperator {
  return typeof value === 'string' && FILTER_OPERATORS.some((op) => op === value);
}

function isEmptyValue(value: unknown): boolean {
  return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
}

function normalizeCondition(raw: unknown): FilterCondition | null {
  if (raw === undefined || raw === null) return null;
  if (Array.isArray(raw)) {
    const list: unknown[] = raw;
    return list.length ? { operator: 'equals', value: list } : null;
  }
  if (typeof raw !== 'object') {
    const text = String(raw);
    return text === '' ? null : { operator: 'contains', value: text };
  }
  const record = raw as Record<string, unknown>;
  const operator = record['operator'] ?? 'contains';
  if (!isFilterOperator(operator)) throw new RangeError(`Table 筛选运算符不在标准取值内：${String(operator)}`);
  if (operator === 'isEmpty') return { operator };
  if (operator === 'isNotEmpty') return { operator };
  const value = record['value'];
  if (operator === 'between') {
    if (!Array.isArray(value) || value.length !== 2) return null;
    const pair: unknown[] = value;
    if (isEmptyValue(pair[0]) && isEmptyValue(pair[1])) return null;
    return { operator, value: [pair[0], pair[1]] };
  }
  if (Array.isArray(value)) {
    const list: unknown[] = value;
    return list.length ? { operator, value: [...list] } : null;
  }
  if (isEmptyValue(value)) return null;
  return { operator, value };
}

export function normalizeColumnFilters(filters: unknown): Record<string, FilterCondition> {
  const out: Record<string, FilterCondition> = {};
  if (!filters || typeof filters !== 'object' || Array.isArray(filters)) return out;
  for (const [field, raw] of Object.entries(filters as Record<string, unknown>)) {
    const condition = normalizeCondition(raw);
    if (condition) out[field] = condition;
  }
  return out;
}

function toComparable(value: unknown, like: unknown): number | string {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  if (typeof like === 'number') return Number(value);
  if (typeof like === 'boolean') return value === true || value === 'true' ? 1 : 0;
  return String(value ?? '');
}

function relationalCompare(a: number | string, b: number | string): number {
  if (typeof a === 'string' && typeof b === 'string') {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  const na = typeof a === 'number' ? a : Number(a);
  const nb = typeof b === 'number' ? b : Number(b);
  if (Number.isNaN(na) || Number.isNaN(nb)) return Number.NaN;
  return na < nb ? -1 : na > nb ? 1 : 0;
}

export function matchFilterCondition(value: unknown, rawCondition: unknown): boolean {
  const condition = normalizeCondition(rawCondition);
  if (!condition) return true;
  const { operator } = condition;
  if (operator === 'isEmpty') return isEmptyValue(value);
  if (operator === 'isNotEmpty') return !isEmptyValue(value);
  if (value === undefined || value === null) return false;
  if (operator === 'between') {
    const [lo, hi] = condition.value;
    const v = toComparable(value, typeof lo === 'number' ? lo : typeof hi === 'number' ? hi : undefined);
    if (lo !== undefined && lo !== null && lo !== '' && relationalCompare(v, toComparable(lo, lo)) < 0) return false;
    if (hi !== undefined && hi !== null && hi !== '' && relationalCompare(v, toComparable(hi, hi)) > 0) return false;
    return true;
  }
  if (Array.isArray(condition.value)) {
    const list: unknown[] = condition.value;
    if (operator === 'equals') return list.includes(value) || isEmptyValue(value);
    if (operator === 'contains') return list.some((item) => String(value).toLowerCase().includes(String(item).toLowerCase()));
  }
  const expected = condition.value;
  const text = String(value).toLowerCase();
  const needle = String(expected).toLowerCase();
  switch (operator) {
    case 'contains': return text.includes(needle);
    case 'equals': return typeof value === 'number' && typeof expected === 'number' ? value === expected : text === needle;
    case 'startsWith': return text.startsWith(needle);
    case 'endsWith': return text.endsWith(needle);
    case 'gt': return relationalCompare(toComparable(value, expected), toComparable(expected, expected)) > 0;
    case 'gte': return relationalCompare(toComparable(value, expected), toComparable(expected, expected)) >= 0;
    case 'lt': return relationalCompare(toComparable(value, expected), toComparable(expected, expected)) < 0;
    case 'lte': return relationalCompare(toComparable(value, expected), toComparable(expected, expected)) <= 0;
    default: return true;
  }
}

export function rowMatchesFilters(row: TableRow, filters: unknown, columns: readonly TableColumn[] = []): boolean {
  const normalized = normalizeColumnFilters(filters);
  if (!Object.keys(normalized).length) return true;
  const byField = new Map<string, TableColumn>(columns.map((c) => [c.field, c] as const));
  for (const [field, condition] of Object.entries(normalized)) {
    const column: TableColumn = byField.get(field) || { field };
    if (!column.filterable) continue;
    if (!matchFilterCondition(columnValue(row, column), condition)) return false;
  }
  return true;
}

export function filterRowsByColumns<T extends TableRow>(rows: T[], filters: unknown, columns: readonly TableColumn[]): T[] {
  const normalized = normalizeColumnFilters(filters);
  if (!Object.keys(normalized).length) return [...rows];
  return rows.filter((row) => rowMatchesFilters(row, normalized, columns));
}

export function rowMatchesGlobalFilter(row: TableRow, globalFilter: unknown, columns: readonly TableColumn[] = []): boolean {
  const needle = String(globalFilter ?? '').trim().toLowerCase();
  if (!needle) return true;
  return columns.some((column) => column.globalFilterable && String(columnValue(row, column) ?? '').toLowerCase().includes(needle));
}

export function filterRowsByGlobal<T extends TableRow>(rows: T[], globalFilter: unknown, columns: readonly TableColumn[]): T[] {
  if (!String(globalFilter ?? '').trim()) return [...rows];
  return rows.filter((row) => rowMatchesGlobalFilter(row, globalFilter, columns));
}

export function describeFilterCondition(raw: unknown): string {
  const condition = normalizeCondition(raw);
  if (!condition) return '';
  const label = FILTER_OPERATOR_LABELS[condition.operator] || condition.operator;
  if (condition.operator === 'isEmpty' || condition.operator === 'isNotEmpty') return label;
  if (condition.operator === 'between') return `${label} ${String(condition.value[0] ?? '')} ~ ${String(condition.value[1] ?? '')}`;
  if (Array.isArray(condition.value)) {
    const list: unknown[] = condition.value;
    return `${label} ${list.join(' / ')}`;
  }
  return `${label} ${String(condition.value)}`;
}
