// A06 端侧数据访问层 · 内存数据源（端侧开发 mock：实现 D08 DataSource 端口，能力齐全）
// "先 mock 后接 remote"：mock 与 remote 是同一端口的两个实现，换后端只换注入的对象。
import { ConflictError, QueryError } from './errors.mjs';
import {
  compareValues,
  decodeCursor,
  encodeCursor,
  runAggregateInMemory,
  runGroupedQueryInMemory,
  runKeyQueryInMemory,
  runQueryInMemory,
} from './query_memory.mjs';

function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

function listFromMap(map, query = {}) {
  const where = query.where ?? {};
  let out = [...map.values()].filter((row) => Object.entries(where).every(([k, v]) => compareValues(row[k], v) === 0));
  const orderBy = query.orderBy ?? { field: 'id', direction: 'asc' };
  const sorts = orderBy.field === 'id' ? [orderBy] : [orderBy, { field: 'id', direction: 'asc' }];
  out.sort((a, b) => {
    for (const s of sorts) {
      const cmp = compareValues(a[s.field], b[s.field]);
      if (cmp !== 0) return s.direction === 'desc' ? -cmp : cmp;
    }
    return 0;
  });
  if (query.cursor) {
    // 游标优先于 offset（契约条款）
    const cursor = decodeCursor(query.cursor);
    if (!cursor || cursor.length !== sorts.length) throw new QueryError('游标与排序不匹配（请从第一页重新查询）');
    out = out.filter((row) => {
      for (let i = 0; i < sorts.length; i += 1) {
        const cmp = compareValues(row[sorts[i].field], cursor[i]);
        if (cmp === 0) continue;
        return sorts[i].direction === 'desc' ? cmp < 0 : cmp > 0;
      }
      return false;
    });
  } else if (query.offset != null) {
    out = out.slice(Math.max(0, Math.trunc(query.offset)));
  }
  const limit = query.limit == null ? out.length : Math.max(0, Math.min(1000, Math.trunc(query.limit)));
  const page = out.slice(0, limit);
  const last = page[page.length - 1];
  const nextCursor = out.length > limit && last ? encodeCursor(sorts.map((s) => last[s.field])) : undefined;
  return { rows: page.map(clone), nextCursor };
}

function saveInto(map, entity, options = {}, versioned = false) {
  const prev = map.get(entity.id);
  const next = clone(entity);
  if (options.expectVersion != null) {
    if (!prev || prev.version !== options.expectVersion) {
      throw new ConflictError('记录已被他人修改（版本不匹配）');
    }
  }
  const hasVersion = (r) => r != null && Object.prototype.hasOwnProperty.call(r, 'version');
  if (versioned || hasVersion(prev) || hasVersion(next)) {
    next.version = prev ? Number(prev.version ?? 0) + 1 : 1;
  }
  map.set(next.id, next);
}

/** 基于某张记录表构造完整 DataSource（事务内使用同一构造器） */
function sourceFromMap(map, fields, versioned) {
  const source = {
    get: async (id) => {
      const hit = map.get(id);
      return hit ? clone(hit) : null;
    },
    list: async (query = {}) => listFromMap(map, query),
    save: async (entity, options = {}) => { saveInto(map, entity, options, versioned); },
    remove: async (id) => { map.delete(id); },
    transaction: async (work) => work(sourceFromMap(new Map(map), fields, versioned)),
    select: async (spec) => runQueryInMemory([...map.values()], spec, { fields }),
    selectGrouped: async (spec) => runGroupedQueryInMemory([...map.values()], spec, { fields }),
    selectKeys: async (spec) => runKeyQueryInMemory([...map.values()], spec, { fields }),
    aggregate: async (spec) => runAggregateInMemory([...map.values()], spec, { fields }),
  };
  if (fields) source.fields = [...fields];
  return source;
}

/**
 * @param {{ rows?: object[], fields?: readonly string[], versioned?: boolean }} [options]
 *   versioned=true 模拟"表声明了 version 列"：新行落 1、普通 save 自增、expectVersion 比较写
 * @returns DataSource & 契约要求的行为（版本自增/比较写/事务/可选查询能力）
 */
export function createMemoryDataSource({ rows = [], fields, versioned = false } = {}) {
  const records = new Map();
  for (const row of rows) records.set(row.id, clone(row));

  let tail = Promise.resolve();
  function transaction(work) {
    // 串行执行 + 失败快照回滚
    const run = tail.then(async () => {
      const staging = new Map([...records.entries()].map(([k, v]) => [k, clone(v)]));
      const result = await work(sourceFromMap(staging, fields, versioned));
      records.clear();
      for (const [k, v] of staging.entries()) records.set(k, v);
      return result;
    });
    tail = run.catch(() => {});
    return run;
  }

  const base = sourceFromMap(records, fields, versioned);
  return { ...base, transaction };
}
