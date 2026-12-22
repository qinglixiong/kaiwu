// A05 端侧计算层 · Table 筛选（纯函数）
// 列筛选：字段间 AND；同一字段值数组按 OR（枚举多选）。
// 运算符采用行业通用名：contains / equals / startsWith / endsWith / gt / gte / lt / lte / between / isEmpty / isNotEmpty。
import { columnValue } from './columns.mjs';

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
