// Table 能力资产 · 列模型 / 排序 / 筛选纯计算（拷源码来自 archive/legacy-platform/client-runtime/A05_compute/src/table/{columns,sorting,filtering}.mjs）
// 零 DOM、零框架、零 IO；与 A05 同口径。
// A05 端侧计算层 · Table 列模型（纯函数：零 DOM、零框架、零 IO）
// 行业通行列定义语义（对齐 AG Grid / MUI X / TanStack Table 的公开概念）：
//   field/headerName/width/minWidth/maxWidth/sortable/filterable/hideable/resizable/pinnable/pinned/align/valueFormatter
// 不接收未知列参数，避免暗参数与内部方言。

export const COLUMN_TYPES = Object.freeze(['text', 'number', 'boolean', 'date', 'tag']);
export const COLUMN_ALIGNS = Object.freeze(['start', 'center', 'end']);

const COLUMN_KEYS = new Set([
  'field', 'headerName', 'width', 'minWidth', 'maxWidth',
  'sortable', 'filterable', 'hideable', 'resizable', 'pinnable', 'pinned',
  'align', 'cellType', 'valueFormatter', 'sortComparator', 'accessorFn',
  'globalFilterable', 'hide',
]);

function positiveNumber(value, name, field) {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new TypeError(`Table 列 ${field} 的 ${name} 必须是正数`);
  }
  return value;
}

export function normalizeColumns(columns) {
  if (!Array.isArray(columns) || columns.length === 0) throw new TypeError('Table 必须提供非空 columns 数组');
  const seen = new Set();
  return columns.map((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError(`Table columns[${index}] 必须是列定义对象`);
    for (const key of Object.keys(raw)) {
      if (!COLUMN_KEYS.has(key)) throw new TypeError(`Table 列定义含未登记属性：${key}`);
    }
    const field = raw.field;
    if (typeof field !== 'string' || !field.trim()) throw new TypeError(`Table columns[${index}].field 必须是非空字符串`);
    if (seen.has(field)) throw new TypeError(`Table 列 field 重复：${field}`);
    seen.add(field);
    const headerName = raw.headerName === undefined ? field : raw.headerName;
    if (typeof headerName !== 'string' || !headerName.trim()) throw new TypeError(`Table 列 ${field} 的 headerName 必须是非空字符串`);
    const cellType = raw.cellType ?? 'text';
    if (!COLUMN_TYPES.includes(cellType)) throw new RangeError(`Table 列 ${field} 的 cellType 不在标准取值内：${String(cellType)}`);
    const align = raw.align ?? (cellType === 'number' ? 'end' : 'start');
    if (!COLUMN_ALIGNS.includes(align)) throw new RangeError(`Table 列 ${field} 的 align 不在标准取值内：${String(align)}`);
    const pinned = raw.pinned ?? null;
    if (pinned !== null && pinned !== 'start' && pinned !== 'end') throw new RangeError(`Table 列 ${field} 的 pinned 只能是 start / end / null`);
    if (raw.sortComparator !== undefined && typeof raw.sortComparator !== 'function') throw new TypeError(`Table 列 ${field} 的 sortComparator 必须是函数`);
    if (raw.valueFormatter !== undefined && typeof raw.valueFormatter !== 'function') throw new TypeError(`Table 列 ${field} 的 valueFormatter 必须是函数`);
    if (raw.accessorFn !== undefined && typeof raw.accessorFn !== 'function') throw new TypeError(`Table 列 ${field} 的 accessorFn 必须是函数`);
    const minWidth = positiveNumber(raw.minWidth, 'minWidth', field);
    const maxWidth = positiveNumber(raw.maxWidth, 'maxWidth', field);
    const width = positiveNumber(raw.width, 'width', field);
    if (minWidth !== undefined && maxWidth !== undefined && minWidth > maxWidth) {
      throw new RangeError(`Table 列 ${field} 的 minWidth 不能大于 maxWidth`);
    }
    return {
      field,
      headerName,
      width,
      minWidth,
      maxWidth,
      sortable: raw.sortable !== false,
      filterable: raw.filterable !== false,
      hideable: raw.hideable !== false,
      resizable: raw.resizable !== false,
      pinnable: raw.pinnable !== false,
      pinned,
      align,
      cellType,
      valueFormatter: raw.valueFormatter,
      sortComparator: raw.sortComparator,
      accessorFn: raw.accessorFn,
      globalFilterable: raw.globalFilterable !== false,
      hide: raw.hide === true,
    };
  });
}

export function columnValue(row, column) {
  if (typeof column.accessorFn === 'function') return column.accessorFn(row);
  return row?.[column.field];
}

/** 视图呈现列：按 columnOrder → 过滤隐藏 → 套用 columnSizing / columnPinning */
export function resolveColumns(columns, { columnOrder = [], columnVisibility = {}, columnSizing = {}, columnPinning = {} } = {}) {
  const normalized = normalizeColumns(columns);
  const byField = new Map(normalized.map((c) => [c.field, c]));
  const ordered = [];
  for (const field of columnOrder || []) {
    const col = byField.get(field);
    if (!col) continue;
    ordered.push(col);
    byField.delete(field);
  }
  for (const col of normalized) if (byField.has(col.field)) ordered.push(col);
  const pinnedStart = new Set(columnPinning.start || []);
  const pinnedEnd = new Set(columnPinning.end || []);
  const visible = [];
  for (const col of ordered) {
    if (columnVisibility[col.field] === false || (columnVisibility[col.field] === undefined && col.hide)) continue;
    const sized = columnSizing[col.field];
    const width = typeof sized === 'number' && sized > 0 ? sized : col.width;
    const pinned = pinnedStart.has(col.field) ? 'start' : pinnedEnd.has(col.field) ? 'end' : col.pinned;
    visible.push({ ...col, width, pinned });
  }
  return visible;
}

/** 固定列偏移计算：按可见列顺序返回字段 → 逻辑定位，供 A01 输出 CSS 逻辑属性 */
export function computePinnedOffsets(columns, fallbackWidth = 120) {
  const offsets = {};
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
    if (col.pinned !== 'end') continue;
    const width = col.width ?? fallbackWidth;
    offsets[col.field] = { side: 'end', inset: end, width };
    end += width;
  }
  return offsets;
}
// A05 端侧计算层 · Table 排序（纯函数）
// 多键稳定排序、空值恒排最后、支持列自定义比较器；规则对象统一为 { field, dir: 'asc' | 'desc' }。

export const SORT_DIRECTIONS = Object.freeze(['asc', 'desc']);

function normalizeRule(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const field = typeof raw.field === 'string' ? raw.field : typeof raw.key === 'string' ? raw.key : '';
  if (!field) return null;
  const dir = raw.dir ?? raw.sort ?? (raw.desc === true ? 'desc' : raw.desc === false ? 'asc' : undefined);
  if (dir !== 'asc' && dir !== 'desc') return null;
  return { field, dir };
}

/** 归一为多键规则数组：去重（保留首次出现）、丢弃脏项 */
export function normalizeSorting(input) {
  if (!input) return [];
  const list = Array.isArray(input) ? input : [input];
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const rule = normalizeRule(raw);
    if (!rule || seen.has(rule.field)) continue;
    seen.add(rule.field);
    out.push(rule);
  }
  return out;
}

export function sortingEqual(a, b) {
  const left = normalizeSorting(a);
  const right = normalizeSorting(b);
  return left.length === right.length && left.every((r, i) => r.field === right[i].field && r.dir === right[i].dir);
}

/** 点击排序：普通点击单列三态（asc → desc → 取消）；Shift 点击追加/切换多键 */
export function toggleSort(sorting, field, { multi = false, initialDir = 'asc' } = {}) {
  const current = normalizeSorting(sorting);
  const index = current.findIndex((r) => r.field === field);
  const nextDir = index < 0 ? initialDir : current[index].dir === 'asc' ? 'desc' : null;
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

function compareValues(a, b, column) {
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
export function sortRows(rows, sorting, columns = []) {
  const rules = normalizeSorting(sorting);
  if (!rules.length) return [...rows];
  const byField = new Map(columns.map((c) => [c.field, c]));
  return rows
    .map((row, index) => ({ row, index }))
    .sort((left, right) => {
      for (const rule of rules) {
        const column = byField.get(rule.field) || { field: rule.field };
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
export function sortStateOf(sorting, field) {
  const rule = normalizeSorting(sorting).find((r) => r.field === field);
  if (!rule) return { sorted: false, dir: null, ariaSort: null };
  return { sorted: true, dir: rule.dir, ariaSort: rule.dir === 'asc' ? 'ascending' : 'descending' };
}
// A05 端侧计算层 · Table 筛选（纯函数）
// 列筛选：字段间 AND；同一字段值数组按 OR（枚举多选）。
// 运算符采用行业通用名：contains / equals / startsWith / endsWith / gt / gte / lt / lte / between / isEmpty / isNotEmpty。

export const FILTER_OPERATORS = Object.freeze([
  'contains', 'equals', 'startsWith', 'endsWith',
  'gt', 'gte', 'lt', 'lte', 'between',
  'isEmpty', 'isNotEmpty',
]);

export const FILTER_OPERATOR_LABELS = Object.freeze({
  contains: '包含', equals: '等于', startsWith: '开头是', endsWith: '结尾是',
  gt: '大于', gte: '大于等于', lt: '小于', lte: '小于等于', between: '区间',
  isEmpty: '为空', isNotEmpty: '不为空',
});

function isEmptyValue(value) {
  return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
}

function normalizeCondition(raw) {
  if (raw === undefined || raw === null) return null;
  if (Array.isArray(raw)) return raw.length ? { operator: 'equals', value: raw } : null;
  if (typeof raw !== 'object') {
    const text = String(raw);
    return text === '' ? null : { operator: 'contains', value: text };
  }
  const operator = raw.operator ?? 'contains';
  if (!FILTER_OPERATORS.includes(operator)) throw new RangeError(`Table 筛选运算符不在标准取值内：${String(operator)}`);
  if (operator === 'isEmpty' || operator === 'isNotEmpty') return { operator };
  const value = raw.value;
  if (operator === 'between') {
    if (!Array.isArray(value) || value.length !== 2) return null;
    if (isEmptyValue(value[0]) && isEmptyValue(value[1])) return null;
    return { operator, value: [value[0], value[1]] };
  }
  if (Array.isArray(value)) return value.length ? { operator, value: [...value] } : null;
  if (isEmptyValue(value)) return null;
  return { operator, value };
}

export function normalizeColumnFilters(filters) {
  const out = {};
  if (!filters || typeof filters !== 'object' || Array.isArray(filters)) return out;
  for (const [field, raw] of Object.entries(filters)) {
    const condition = normalizeCondition(raw);
    if (condition) out[field] = condition;
  }
  return out;
}

function toComparable(value, like) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  if (typeof like === 'number') return Number(value);
  if (typeof like === 'boolean') return value === true || value === 'true' ? 1 : 0;
  return String(value ?? '');
}

export function matchFilterCondition(value, rawCondition) {
  const condition = normalizeCondition(rawCondition);
  if (!condition) return true;
  const { operator } = condition;
  if (operator === 'isEmpty') return isEmptyValue(value);
  if (operator === 'isNotEmpty') return !isEmptyValue(value);
  if (value === undefined || value === null) return false;
  if (Array.isArray(condition.value)) {
    if (operator === 'equals') return condition.value.includes(value) || isEmptyValue(value);
    if (operator === 'between') {
      const [lo, hi] = condition.value;
      const v = toComparable(value, typeof lo === 'number' ? lo : typeof hi === 'number' ? hi : undefined);
      if (lo !== undefined && lo !== null && lo !== '' && v < toComparable(lo, lo)) return false;
      if (hi !== undefined && hi !== null && hi !== '' && v > toComparable(hi, hi)) return false;
      return true;
    }
    if (operator === 'contains') return condition.value.some((item) => String(value).toLowerCase().includes(String(item).toLowerCase()));
  }
  const expected = condition.value;
  const text = String(value).toLowerCase();
  const needle = String(expected).toLowerCase();
  switch (operator) {
    case 'contains': return text.includes(needle);
    case 'equals': return typeof value === 'number' && typeof expected === 'number' ? value === expected : text === needle;
    case 'startsWith': return text.startsWith(needle);
    case 'endsWith': return text.endsWith(needle);
    case 'gt': return toComparable(value, expected) > toComparable(expected, expected);
    case 'gte': return toComparable(value, expected) >= toComparable(expected, expected);
    case 'lt': return toComparable(value, expected) < toComparable(expected, expected);
    case 'lte': return toComparable(value, expected) <= toComparable(expected, expected);
    default: return true;
  }
}

export function rowMatchesFilters(row, filters, columns = []) {
  const normalized = normalizeColumnFilters(filters);
  if (!Object.keys(normalized).length) return true;
  const byField = new Map(columns.map((c) => [c.field, c]));
  for (const [field, condition] of Object.entries(normalized)) {
    const column = byField.get(field) || { field };
    if (!column.filterable) continue;
    if (!matchFilterCondition(columnValue(row, column), condition)) return false;
  }
  return true;
}

export function filterRowsByColumns(rows, filters, columns) {
  const normalized = normalizeColumnFilters(filters);
  if (!Object.keys(normalized).length) return [...rows];
  return rows.filter((row) => rowMatchesFilters(row, normalized, columns));
}

export function rowMatchesGlobalFilter(row, globalFilter, columns = []) {
  const needle = String(globalFilter ?? '').trim().toLowerCase();
  if (!needle) return true;
  return columns.some((column) => column.globalFilterable && String(columnValue(row, column) ?? '').toLowerCase().includes(needle));
}

export function filterRowsByGlobal(rows, globalFilter, columns) {
  if (!String(globalFilter ?? '').trim()) return [...rows];
  return rows.filter((row) => rowMatchesGlobalFilter(row, globalFilter, columns));
}

export function describeFilterCondition(raw) {
  const condition = normalizeCondition(raw);
  if (!condition) return '';
  const label = FILTER_OPERATOR_LABELS[condition.operator] || condition.operator;
  if (condition.operator === 'isEmpty' || condition.operator === 'isNotEmpty') return label;
  if (condition.operator === 'between') return `${label} ${condition.value[0] ?? ''} ~ ${condition.value[1] ?? ''}`;
  return `${label} ${Array.isArray(condition.value) ? condition.value.join(' / ') : condition.value}`;
}
