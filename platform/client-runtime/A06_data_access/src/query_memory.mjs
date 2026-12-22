// A06 端侧数据访问层 · 内存等价求值（mock 数据源的服务端能力）
// 语义来源：D08 data-source 契约（查询模型/游标/分组/键查询/聚合口径），迁移自旧地基 kernel/domain/query.ts。
// 只说清楚：模型字段与语义由契约冻结；这里只服务端侧 mock，不承载业务规则。
import { QueryError } from './errors.mjs';

const MAX_LIMIT = 1000;
const DEFAULT_LIMIT = 100;

export function metricName(m) {
  return m.as ?? `${m.kind}_${m.field ?? 'all'}`;
}

export function clampLimit(limit, fallback = DEFAULT_LIMIT) {
  if (limit == null || !Number.isFinite(limit)) return fallback;
  return Math.max(1, Math.min(MAX_LIMIT, Math.trunc(limit)));
}

function base64UrlEncode(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(token) {
  const padded = token.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, '='));
  const bytes = new Uint8Array([...binary].map((c) => c.charCodeAt(0)));
  return new TextDecoder().decode(bytes);
}

export function encodeCursor(values) {
  return base64UrlEncode(JSON.stringify(values.map((v) => (v === undefined ? null : v))));
}

export function decodeCursor(cursor) {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(base64UrlDecode(cursor));
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    throw new QueryError('游标不合法（可能来自旧版本或不同排序，请从第一页重新查询）');
  }
}

function asComparable(value) {
  return value === undefined ? null : value;
}

/** SQLite 语义比较：NULL 最小；数字按数值，其余按字符串 */
export function compareValues(a, b) {
  const x = asComparable(a);
  const y = asComparable(b);
  if (x === y) return 0;
  if (x === null) return -1;
  if (y === null) return 1;
  if (typeof x === 'number' && typeof y === 'number') return x < y ? -1 : 1;
  return String(x) < String(y) ? -1 : 1;
}

export function matchesFilter(row, filter) {
  const v = asComparable(row[filter.field]);
  switch (filter.op) {
    case 'eq': return compareValues(v, filter.value) === 0;
    case 'ne': return compareValues(v, filter.value) !== 0;
    case 'gt': return compareValues(v, filter.value) > 0;
    case 'gte': return compareValues(v, filter.value) >= 0;
    case 'lt': return compareValues(v, filter.value) < 0;
    case 'lte': return compareValues(v, filter.value) <= 0;
    case 'in': {
      const list = Array.isArray(filter.value) ? filter.value : [filter.value];
      return list.some((candidate) => compareValues(v, candidate) === 0);
    }
    case 'between': {
      const pair = Array.isArray(filter.value) ? filter.value : [];
      if (pair.length !== 2) throw new QueryError(`between 需要两个值：${filter.field}`);
      return compareValues(v, pair[0]) >= 0 && compareValues(v, pair[1]) <= 0;
    }
    case 'like': return v != null && String(v).toLowerCase().includes(String(filter.value ?? '').toLowerCase());
    case 'notLike': return !(v != null && String(v).toLowerCase().includes(String(filter.value ?? '').toLowerCase()));
    case 'prefix': return v != null && String(v).toLowerCase().startsWith(String(filter.value ?? '').toLowerCase());
    case 'isNull': return v === null;
    case 'notNull': return v !== null;
    case 'isEmpty': return v === null || v === '';
    case 'isNotEmpty': return v !== null && v !== '';
    default: throw new QueryError(`不支持的过滤操作：${String(filter.op)}`);
  }
}

export function matchesSpec(row, spec) {
  if (!(spec.filters ?? []).every((f) => matchesFilter(row, f))) return false;
  const orList = spec.orFilters ?? [];
  if (orList.length > 0 && !orList.some((f) => matchesFilter(row, f))) return false;
  const term = spec.match?.term?.trim().toLowerCase();
  if (!spec.match || !term) return true;
  return spec.match.fields.some((field) => String(asComparable(row[field]) ?? '').toLowerCase().includes(term));
}

/** 可查询字段白名单：声明后未知字段一律报错（绝不静默返回全集） */
export function assertKnownFields(spec, fields) {
  if (!fields) return;
  const known = new Set(fields);
  const check = (field) => { if (!known.has(field)) throw new QueryError(`字段不支持查询：${field}`); };
  for (const f of spec.filters ?? []) check(f.field);
  for (const f of spec.orFilters ?? []) check(f.field);
  for (const s of spec.sort ?? []) check(s.field);
  for (const field of spec.match?.fields ?? []) check(field);
  for (const field of spec.groupBy ?? []) check(field);
  for (const m of spec.metrics ?? []) if (m.field) check(m.field);
}

function sortRows(rows, sorts) {
  return [...rows].sort((a, b) => {
    for (const s of sorts) {
      const cmp = compareValues(a[s.field], b[s.field]);
      if (cmp !== 0) return s.direction === 'desc' ? -cmp : cmp;
    }
    return 0;
  });
}

function afterCursor(row, sorts, cursor) {
  for (let i = 0; i < sorts.length; i += 1) {
    const cmp = compareValues(row[sorts[i].field], cursor[i]);
    if (cmp === 0) continue;
    return sorts[i].direction === 'desc' ? cmp < 0 : cmp > 0;
  }
  return false;
}

function withIdFallback(sort) {
  const sorts = [...(sort ?? [])];
  if (!sorts.some((s) => s.field === 'id')) sorts.push({ field: 'id', direction: 'asc' });
  return sorts;
}

export function runQueryInMemory(rows, spec = {}, scope) {
  assertKnownFields(spec, scope?.fields);
  const limit = clampLimit(spec.limit);
  const sorts = withIdFallback(spec.sort);
  const cursor = decodeCursor(spec.cursor);
  let out = rows.filter((r) => matchesSpec(r, spec));
  out = sortRows(out, sorts);
  if (cursor) {
    if (cursor.length !== sorts.length) throw new QueryError('游标与排序不匹配（请从第一页重新查询）');
    out = out.filter((r) => afterCursor(r, sorts, cursor));
  } else if (spec.offset != null) {
    out = out.slice(Math.max(0, Math.trunc(spec.offset)));
  }
  const page = out.slice(0, limit);
  const last = page[page.length - 1];
  const nextCursor = out.length > limit && last ? encodeCursor(sorts.map((s) => last[s.field])) : undefined;
  return { rows: page, nextCursor, engine: 'memory' };
}

function computeMetrics(rows, metricSpecs) {
  const metrics = {};
  for (const m of metricSpecs ?? []) {
    const name = metricName(m);
    const values = rows.map((r) => asComparable(r[m.field ?? '']));
    switch (m.kind) {
      case 'count': metrics[name] = rows.length; break;
      case 'countDistinct': metrics[name] = new Set(values.filter((v) => v !== null).map(String)).size; break;
      case 'sum': {
        const nums = values.filter((v) => typeof v === 'number');
        metrics[name] = nums.length ? nums.reduce((a, b) => a + b, 0) : null;
        break;
      }
      case 'avg': {
        const nums = values.filter((v) => typeof v === 'number');
        metrics[name] = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
        break;
      }
      case 'min': {
        const nonNull = values.filter((v) => v !== null);
        metrics[name] = nonNull.length ? nonNull.reduce((a, b) => (compareValues(a, b) <= 0 ? a : b)) : null;
        break;
      }
      case 'max': {
        const nonNull = values.filter((v) => v !== null);
        metrics[name] = nonNull.length ? nonNull.reduce((a, b) => (compareValues(a, b) >= 0 ? a : b)) : null;
        break;
      }
      default: throw new QueryError(`不支持的统计：${String(m.kind)}`);
    }
  }
  return metrics;
}

export function runAggregateInMemory(rows, spec, scope) {
  assertKnownFields(spec, scope?.fields);
  const groupBy = spec.groupBy ?? [];
  const buckets = new Map();
  for (const row of rows) {
    if (!matchesSpec(row, spec)) continue;
    const keyValues = groupBy.map((field) => asComparable(row[field]));
    const key = JSON.stringify(keyValues);
    const bucket = buckets.get(key) ?? { keys: Object.fromEntries(groupBy.map((field, i) => [field, keyValues[i]])), rows: [] };
    bucket.rows.push(row);
    buckets.set(key, bucket);
  }
  if (!groupBy.length && !buckets.size) buckets.set('[]', { keys: {}, rows: [] });
  const ordered = [...buckets.values()].sort((a, b) => {
    for (const field of groupBy) {
      const cmp = compareValues(a.keys[field], b.keys[field]);
      if (cmp !== 0) return cmp;
    }
    return 0;
  });
  return ordered.map(({ keys, rows: bucketRows }) => ({ keys, metrics: computeMetrics(bucketRows, spec.metrics) }));
}

function normalizeGroupedSpec(spec) {
  if (!Array.isArray(spec.groupBy) || spec.groupBy.length === 0) throw new QueryError('分组查询至少需要一个分组字段');
  const sorts = withIdFallback(spec.sort);
  return { groupBy: spec.groupBy, metrics: spec.metrics ?? [], sorts, limit: clampLimit(spec.limit) };
}

export function runGroupedQueryInMemory(rows, spec, scope) {
  assertKnownFields(spec, scope?.fields);
  const { groupBy, metrics, sorts, limit } = normalizeGroupedSpec(spec);
  const cursor = decodeCursor(spec.cursor);
  if (cursor && cursor.length !== groupBy.length) throw new QueryError('游标与分组字段不匹配（请从第一页重新查询）');
  const groupSorts = groupBy.map((field) => ({ field, direction: 'asc' }));
  const buckets = new Map();
  for (const row of rows) {
    if (!matchesSpec(row, spec)) continue;
    const keyValues = groupBy.map((field) => asComparable(row[field]));
    const keyRecord = Object.fromEntries(groupBy.map((field, i) => [field, keyValues[i]]));
    if (cursor && !afterCursor(keyRecord, groupSorts, cursor)) continue;
    const key = JSON.stringify(keyValues);
    const bucket = buckets.get(key) ?? { keys: keyRecord, keyValues, rows: [] };
    bucket.rows.push(row);
    buckets.set(key, bucket);
  }
  const ordered = [...buckets.values()].sort((a, b) => {
    for (let i = 0; i < groupBy.length; i += 1) {
      const cmp = compareValues(a.keyValues[i], b.keyValues[i]);
      if (cmp !== 0) return cmp;
    }
    return 0;
  });
  const hasMore = ordered.length > limit;
  const page = ordered.slice(0, limit).map((bucket) => {
    const groupRows = sortRows(bucket.rows, sorts);
    return { keys: bucket.keys, count: groupRows.length, metrics: computeMetrics(groupRows, metrics), rows: groupRows };
  });
  const last = page[page.length - 1];
  const nextCursor = hasMore && last ? encodeCursor(groupBy.map((field) => last.keys[field])) : undefined;
  return { groups: page, nextCursor, engine: 'memory' };
}

export function runKeyQueryInMemory(rows, spec = {}, scope) {
  assertKnownFields(spec, scope?.fields);
  const limit = clampLimit(spec.limit);
  const cursor = decodeCursor(spec.cursor);
  if (cursor && cursor.length !== 1) throw new QueryError('游标与键查询不匹配（请从第一页重新查询）');
  let ids = rows.filter((row) => matchesSpec(row, spec)).map((row) => row.id).sort((a, b) => compareValues(a, b));
  if (cursor) ids = ids.filter((id) => compareValues(id, cursor[0]) > 0);
  const page = ids.slice(0, limit);
  const nextCursor = ids.length > limit && page.length > 0 ? encodeCursor([page[page.length - 1]]) : undefined;
  return { ids: page, nextCursor, engine: 'memory' };
}
