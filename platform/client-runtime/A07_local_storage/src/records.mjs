// A07 端侧存储层 · 记录映射共享内核
// 两个本地适配器（localStorage / IndexedDB）共用同一套记录读写与版本口径；
// 过滤/排序/分页语义对齐 D08 data-source 契约与 D04 查询内核口径，本层不另造口径。
import { ConflictError, QueryError } from './errors.mjs';

const MAX_LIMIT = 1000;

function asComparable(value) {
  return value === undefined ? null : value;
}

/** SQLite 语义比较：NULL 最小；数字按数值，其余按字符串。 */
function compareValues(a, b) {
  const x = asComparable(a);
  const y = asComparable(b);
  if (x === y) return 0;
  if (x === null) return -1;
  if (y === null) return 1;
  if (typeof x === 'number' && typeof y === 'number') return x < y ? -1 : 1;
  return String(x) < String(y) ? -1 : 1;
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
function encodeCursor(values) {
  return base64UrlEncode(JSON.stringify(values.map((v) => (v === undefined ? null : v))));
}

/** 键集游标解码；非法游标抛 QueryError。 */
function decodeCursor(cursor) {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(base64UrlDecode(cursor));
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    throw new QueryError('游标不合法（可能来自旧版本或不同排序，请从第一页重新查询）');
  }
}

function afterCursor(row, sorts, cursor) {
  for (let i = 0; i < sorts.length; i += 1) {
    const cmp = compareValues(row[sorts[i].field], cursor[i]);
    if (cmp === 0) continue;
    return sorts[i].direction === 'desc' ? cmp < 0 : cmp > 0;
  }
  return false;
}

/** 键集分页：已排好序的行 → 一页 + 下一页游标。 */
function paginateCursor(rows, sorts, cursor, limit) {
  const cursorValues = decodeCursor(cursor);
  let out = rows;
  if (cursorValues) {
    if (cursorValues.length !== sorts.length) throw new QueryError('游标与排序不匹配（请从第一页重新查询）');
    out = rows.filter((row) => afterCursor(row, sorts, cursorValues));
  }
  const page = out.slice(0, limit);
  const last = page[page.length - 1];
  const nextCursor = out.length > limit && last ? encodeCursor(sorts.map((s) => last[s.field] ?? null)) : undefined;
  return { rows: page, nextCursor };
}

/** 偏移分页：返回从 offset 起的剩余行。 */
function paginateOffset(rows, offset = 0) {
  const n = Number.isFinite(offset) ? Math.trunc(offset) : 0;
  return rows.slice(Math.max(0, n));
}

/** 深拷贝隔离：外部改返回值不影响库内数据。 */
export function cloneRecord(value) {
  return value === undefined ? undefined : structuredClone(value);
}

/** 实体校验：必须是带非空字符串 id 的普通对象。 */
export function assertWritableEntity(entity) {
  if (!entity || typeof entity !== 'object' || Array.isArray(entity)) {
    throw new TypeError('实体必须是对象');
  }
  if (typeof entity.id !== 'string' || entity.id.trim() === '') {
    throw new TypeError('实体必须带非空字符串 id');
  }
}

function hasVersionProp(row) {
  return row != null && Object.prototype.hasOwnProperty.call(row, 'version');
}

/**
 * 版本写入规划（口径同 D06 乐观并发与 data-source 契约「版本语义」）：
 * 新行落 1；普通 save 由库自增；expectVersion 比较写不匹配抛 ConflictError(409)。
 */
export function planVersionedSave(existing, entity, options = {}, versioned = false) {
  const hasVersion = versioned || hasVersionProp(existing) || hasVersionProp(entity);
  if (!hasVersion) return undefined;
  if (options.expectVersion != null) {
    const expected = options.expectVersion;
    const actual = existing ? Number(existing.version ?? 1) : null;
    if (!Number.isInteger(expected) || expected < 1) {
      throw new ConflictError(`期望版本不合法：${String(expected)}`);
    }
    if (!existing) throw new ConflictError(`记录不存在，无法按期望版本 ${expected} 比较写`);
    if (actual !== expected) {
      throw new ConflictError(`记录已被其他写入更新（期望版本 ${expected}，当前 ${actual}），请重读后再改`);
    }
    return actual + 1;
  }
  return existing ? Number(existing.version ?? 0) + 1 : 1;
}

/** 简单等值过滤 + 排序 + 游标/偏移分页（where 只做 eq，游标优先于 offset）。 */
export function listRecords(records, query = {}) {
  if (query !== null && typeof query !== 'object') throw new QueryError('list 查询参数必须是对象');
  const where = query.where && typeof query.where === 'object' ? Object.entries(query.where) : [];
  let arr = records.filter((row) => row && where.every(([field, value]) => compareValues(row[field], value) === 0));

  const orderBy = query.orderBy;
  const sorts = [];
  if (orderBy !== undefined) {
    if (!orderBy || typeof orderBy !== 'object') throw new QueryError('list.orderBy 必须是 { field, direction }');
    sorts.push({ field: orderBy.field, direction: orderBy.direction === 'desc' ? 'desc' : 'asc' });
    if (orderBy.field !== 'id') sorts.push({ field: 'id', direction: 'asc' });
  } else {
    sorts.push({ field: 'id', direction: 'asc' });
  }
  arr = [...arr].sort((a, b) => {
    for (const s of sorts) {
      const cmp = compareValues(a[s.field], b[s.field]);
      if (cmp !== 0) return s.direction === 'desc' ? -cmp : cmp;
    }
    return 0;
  });

  const limit = query.limit == null ? arr.length : Math.max(0, Math.min(MAX_LIMIT, Math.trunc(Number(query.limit))));
  if (!Number.isFinite(limit)) throw new QueryError('list.limit 必须是数字');

  if (query.cursor != null) {
    const page = paginateCursor(arr, sorts, query.cursor, limit);
    return { rows: page.rows.map(cloneRecord), nextCursor: page.nextCursor };
  }
  const remaining = paginateOffset(arr, query.offset == null ? 0 : query.offset);
  const page = remaining.slice(0, limit);
  const last = page[page.length - 1];
  const nextCursor = remaining.length > limit && last ? encodeCursor(sorts.map((s) => last[s.field] ?? null)) : undefined;
  return nextCursor ? { rows: page.map(cloneRecord), nextCursor } : { rows: page.map(cloneRecord) };
}

/** 序列化串行队列：版本比较写是「读→判→写」，同实例不得交错。 */
export function createSerialQueue() {
  let chain = Promise.resolve();
  return (task) => {
    const run = chain.then(task, task);
    chain = run.then(() => undefined, () => undefined);
    return run;
  };
}

export { decodeCursor };
