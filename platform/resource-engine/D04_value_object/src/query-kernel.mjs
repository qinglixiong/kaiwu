/**
 * D04 值对象层 · 查询模型与纯函数内核（零 IO / 零外部依赖）
 *
 * 契约锚：contracts/D08_port/contracts/data-source.md
 *  - 过滤、排序、分页语义由本文件统一（compareValues / paginateCursor / paginateOffset），各适配器不得另造口径；
 *  - select/selectGrouped/selectKeys/aggregate 是可选能力：业务一律调
 *    querySource / groupedQuerySource / queryKeysSource / aggregateSource，
 *    适配器支持下推则下推，否则由本文件做等价内存求值，结果里的 engine（sql | memory）说明实际路径；
 *  - 游标 = 排序键 + id 兜底（键集分页），排序值按 SQLite 语义比较（NULL 最小），like 的 %/_ 按字面处理；
 *  - 分组查询：组间按组键升序（NULL 最小），sort 只决定组内行顺序（自动 id 兜底），
 *    limit 是每页最大组数（默认 100，上限 1000），同一组不可拆到两页；
 *  - 匹配键查询：只返回匹配行 id（按 id 升序键集游标），limit 为单页 id 数量（默认 100，上限 1000）；
 *  - fields 声明后，过滤/排序/关键字/分组/统计出现未声明字段一律报错，不静默返回全集。
 * 迁移源：foundation/kernel/domain/query.ts（纯函数部分；SQL 编译属 data/E02_orm，不在此处）。
 */

export const DEFAULT_LIMIT = 100;
export const MAX_LIMIT = 1000;

/** 查询参数/契约违例（纯错误，无 IO）。 */
export class QueryError extends Error {
  constructor(message) {
    super(message);
    this.name = 'QueryError';
  }
}

/** 统计结果列名（SQL 与内存共用同一缺省名，避免两条路径不一致）。 */
export function metricName(metric) {
  return metric.as ?? `${metric.kind}_${metric.field ?? 'all'}`;
}

/** limit 收敛：缺省/非数 → fallback；否则截断到 [1, MAX_LIMIT]。 */
export function clampLimit(limit, fallback = DEFAULT_LIMIT) {
  if (limit == null || !Number.isFinite(limit)) return fallback;
  return Math.max(1, Math.min(MAX_LIMIT, Math.trunc(limit)));
}

function asComparable(value) {
  return value === undefined ? null : value;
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

/** 键集游标编码（值数组 → base64url JSON）。 */
export function encodeCursor(values) {
  const text = JSON.stringify(values.map((v) => (v === undefined ? null : v)));
  return base64UrlEncode(text);
}

/** 键集游标解码；非法游标直接抛 QueryError（不静默当第一页）。 */
export function decodeCursor(cursor) {
  if (!cursor) return null;
  if (Array.isArray(cursor)) return cursor;
  try {
    const parsed = JSON.parse(base64UrlDecode(String(cursor)));
    if (!Array.isArray(parsed)) throw new Error('not array');
    return parsed;
  } catch {
    throw new QueryError('游标不合法（可能来自旧版本或不同排序，请从第一页重新查询）');
  }
}

/** SQLite 语义比较：NULL 最小；数字按数值、其余按字符串。 */
export function compareValues(a, b) {
  const x = asComparable(a);
  const y = asComparable(b);
  if (x === y) return 0;
  if (x === null) return -1;
  if (y === null) return 1;
  if (typeof x === 'number' && typeof y === 'number') return x < y ? -1 : 1;
  return String(x) < String(y) ? -1 : 1;
}

/** 单条过滤条件求值（内存路径，与 SQL 下推语义逐条对齐）。 */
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
      return pair.length === 2 && compareValues(v, pair[0]) >= 0 && compareValues(v, pair[1]) <= 0;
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

/** filters(AND) + orFilters(OR 组) + match(多字段关键字) 组合求值。 */
export function matchesSpec(row, spec) {
  const andOk = (spec.filters ?? []).every((f) => matchesFilter(row, f));
  if (!andOk) return false;
  const orList = spec.orFilters ?? [];
  if (orList.length > 0 && !orList.some((f) => matchesFilter(row, f))) return false;
  const term = spec.match?.term?.trim().toLowerCase();
  if (!spec.match || !term) return true;
  return spec.match.fields.some((field) => String(asComparable(row[field]) ?? '').toLowerCase().includes(term));
}

/** 多字段排序（不改变入参数组）。 */
export function sortRows(rows, sorts) {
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

function assertKnownFields(spec, scope) {
  const allowed = scope?.fields;
  if (!allowed) return;
  const known = new Set(allowed);
  const check = (field) => {
    if (!known.has(field)) throw new QueryError(`字段不支持查询：${field}`);
  };
  for (const f of spec.filters ?? []) check(f.field);
  for (const f of spec.orFilters ?? []) check(f.field);
  for (const s of spec.sort ?? []) check(s.field);
  for (const field of spec.match?.fields ?? []) check(field);
  for (const field of spec.groupBy ?? []) check(field);
  for (const m of spec.metrics ?? []) if (m.field) check(m.field);
}

/** 偏移分页纯函数：返回从 offset 起的剩余行（负值/非法按 0 处理）。 */
export function paginateOffset(rows, offset = 0) {
  const n = Number.isFinite(offset) ? Math.trunc(offset) : 0;
  return rows.slice(Math.max(0, n));
}

/**
 * 键集分页纯函数：已按 sorts（含 id 兜底）排好序的行 → 一页 + 下一页游标。
 * cursor 可传已解码的值数组或编码串；长度与排序字段数不一致直接报错。
 */
export function paginateCursor(rows, sorts, cursor, limit) {
  const limitN = clampLimit(limit);
  const cursorValues = decodeCursor(cursor);
  let out = rows;
  if (cursorValues) {
    if (cursorValues.length !== sorts.length) throw new QueryError('游标与排序不匹配（请从第一页重新查询）');
    out = rows.filter((row) => afterCursor(row, sorts, cursorValues));
  }
  const page = out.slice(0, limitN);
  const last = page[page.length - 1];
  const nextCursor = out.length > limitN && last ? encodeCursor(sorts.map((s) => last[s.field])) : undefined;
  return { rows: page, nextCursor };
}

function normalizeSorts(sorts) {
  const out = [...(sorts ?? [])];
  if (!out.some((s) => s.field === 'id')) out.push({ field: 'id', direction: 'asc' });
  return out;
}

/** 内存执行：过滤 → 关键字 → 排序（自动 id 兜底）→ 键集/偏移 → 截断。 */
export function runQueryInMemory(rows, spec = {}, scope) {
  assertKnownFields(spec, scope);
  const limit = clampLimit(spec.limit);
  const sorts = normalizeSorts(spec.sort);
  const cursor = decodeCursor(spec.cursor);
  let out = rows.filter((r) => matchesSpec(r, spec));
  out = sortRows(out, sorts);
  if (cursor) {
    if (cursor.length !== sorts.length) throw new QueryError('游标与排序不匹配（请从第一页重新查询）');
    const page = paginateCursor(out, sorts, cursor, limit);
    return { rows: page.rows, nextCursor: page.nextCursor, engine: 'memory' };
  }
  if (spec.offset != null) out = paginateOffset(out, spec.offset);
  const page = out.slice(0, limit);
  const last = page[page.length - 1];
  const nextCursor = out.length > limit && last ? encodeCursor(sorts.map((s) => last[s.field])) : undefined;
  return { rows: page, nextCursor, engine: 'memory' };
}

function computeMetrics(rows, metricSpecs) {
  const metrics = {};
  for (const m of metricSpecs) {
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
        const vals = values.filter((v) => v !== null);
        metrics[name] = vals.length ? vals.reduce((a, b) => (compareValues(a, b) <= 0 ? a : b)) : null;
        break;
      }
      case 'max': {
        const vals = values.filter((v) => v !== null);
        metrics[name] = vals.length ? vals.reduce((a, b) => (compareValues(a, b) >= 0 ? a : b)) : null;
        break;
      }
      default: throw new QueryError(`不支持的统计：${String(m.kind)}`);
    }
  }
  return metrics;
}

/** 内存分组聚合：组间按分组键升序（NULL 最小），空分组且无 groupBy 时返回一行空键统计。 */
export function runAggregateInMemory(rows, spec, scope) {
  assertKnownFields(spec, scope);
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
  return {
    groupBy: spec.groupBy,
    metrics: spec.metrics ?? [],
    sorts: normalizeSorts(spec.sort),
    limit: clampLimit(spec.limit),
  };
}

/** 内存分组查询：与 SQL 分组下推逐组、逐行、逐指标等价（组间键升序，组内 sort + id 兜底，组游标）。 */
export function runGroupedQueryInMemory(rows, spec, scope) {
  assertKnownFields(spec, scope);
  const { groupBy, metrics: metricSpecs, sorts, limit } = normalizeGroupedSpec(spec);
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
    return {
      keys: bucket.keys,
      count: groupRows.length,
      metrics: computeMetrics(groupRows, metricSpecs),
      rows: groupRows,
    };
  });
  const last = page[page.length - 1];
  const nextCursor = hasMore && last ? encodeCursor(groupBy.map((field) => last.keys[field])) : undefined;
  return { groups: page, nextCursor, engine: 'memory' };
}

/** 内存匹配键查询：只产出 id，按 id 升序键集分页（与 SQL selectKeys 一致）。 */
export function runKeyQueryInMemory(rows, spec = {}, scope) {
  assertKnownFields(spec, scope);
  const limit = clampLimit(spec.limit);
  const cursor = decodeCursor(spec.cursor);
  if (cursor && cursor.length !== 1) throw new QueryError('游标与键查询不匹配（请从第一页重新查询）');
  let ids = rows
    .filter((row) => matchesSpec(row, spec))
    .map((row) => row.id)
    .sort((a, b) => compareValues(a, b));
  if (cursor) ids = ids.filter((id) => compareValues(id, cursor[0]) > 0);
  const page = ids.slice(0, limit);
  const nextCursor = ids.length > limit && page.length > 0 ? encodeCursor([page[page.length - 1]]) : undefined;
  return { ids: page, nextCursor, engine: 'memory' };
}

// ---------- 统一入口：能力优先下推，否则等价内存求值（适配器不支持可选能力时显式标注 engine） ----------

export async function querySource(source, spec = {}) {
  if (typeof source.select === 'function') return source.select(spec);
  const all = await source.list();
  return runQueryInMemory(all.rows, spec, { fields: source.fields });
}

export async function aggregateSource(source, spec) {
  if (typeof source.aggregate === 'function') return source.aggregate(spec);
  const all = await source.list();
  return runAggregateInMemory(all.rows, spec, { fields: source.fields });
}

export async function groupedQuerySource(source, spec) {
  if (typeof source.selectGrouped === 'function') return source.selectGrouped(spec);
  const all = await source.list();
  return runGroupedQueryInMemory(all.rows, spec, { fields: source.fields });
}

export async function queryKeysSource(source, spec = {}) {
  if (typeof source.selectKeys === 'function') return source.selectKeys(spec);
  const all = await source.list();
  return runKeyQueryInMemory(all.rows, spec, { fields: source.fields });
}
