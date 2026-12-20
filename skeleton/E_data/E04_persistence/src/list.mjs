/**
 * E04 持久化引擎层 · DataSource.list 共享语义（供各适配器复用）
 *
 * 层内标准：J_governance/J02_docs/层内结构/E04_持久化引擎层层内结构标准.md
 * 语义来源：D04 query-kernel 的 compareValues / paginateOffset / paginateCursor（不另造口径）
 * 迁移源：foundation/kernel/domain/relational.ts / memory / kv 各自重复的 list 实现。
 */
import {
  QueryError,
  compareValues,
  encodeCursor,
  paginateCursor,
  paginateOffset,
} from '../../../D_domain/D04_value_object/src/query-kernel.mjs';

function normalizeListQuery(query) {
  if (query === undefined || query === null) return {};
  if (typeof query !== 'object') throw new QueryError('list 查询参数必须是对象');
  return query;
}

/**
 * 列表查询：where（简单等值）→ orderBy（单字段）→ cursor 优先于 offset → limit。
 *  - 不带 limit：返回全部剩余行（与 legacy DataSource.list 一致）；
 *  - 带 cursor：键集分页，排序键自动补 id 兜底，nextCursor 取末行排序键；
 *  - 不带 cursor：offset 分页，无 nextCursor。
 */
export function runList(rows, rawQuery) {
  const query = normalizeListQuery(rawQuery);
  const where = query.where && typeof query.where === 'object' ? Object.entries(query.where) : [];
  let arr = rows.filter((row) => row && where.every(([field, value]) => compareValues(row[field], value) === 0));
  const sorts = [];
  if (query.orderBy !== undefined) {
    if (!query.orderBy || typeof query.orderBy !== 'object') throw new QueryError('list.orderBy 必须是 { field, direction }');
    const direction = query.orderBy.direction === 'desc' ? 'desc' : 'asc';
    sorts.push({ field: query.orderBy.field, direction });
    if (query.orderBy.field !== 'id') sorts.push({ field: 'id', direction: 'asc' });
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
  const limit = query.limit === undefined ? arr.length : Math.max(0, Math.trunc(Number(query.limit)));
  if (!Number.isFinite(limit)) throw new QueryError('list.limit 必须是数字');
  if (query.cursor !== undefined && query.cursor !== null) {
    const page = paginateCursor(arr, sorts, query.cursor, limit);
    return { rows: page.rows, nextCursor: page.nextCursor };
  }
  const offset = query.offset === undefined ? 0 : query.offset;
  const remaining = paginateOffset(arr, offset);
  const page = remaining.slice(0, limit);
  const last = page[page.length - 1];
  const nextCursor = remaining.length > limit && last ? encodeCursor(sorts.map((s) => last[s.field] ?? null)) : undefined;
  return nextCursor ? { rows: page, nextCursor } : { rows: page };
}

/** 由表声明推出字段白名单（id 恒在首位；去重）。 */
export function fieldsOfTable(table) {
  if (!table || !table.schema) return undefined;
  return [...new Set(['id', ...table.schema.columns.map((c) => c.field)])];
}
