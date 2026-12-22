// A05 端侧计算层 · Table 排序（纯函数）
// 多键稳定排序、空值恒排最后、支持列自定义比较器；规则对象统一为 { field, dir: 'asc' | 'desc' }。
import { columnValue } from './columns.mjs';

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
