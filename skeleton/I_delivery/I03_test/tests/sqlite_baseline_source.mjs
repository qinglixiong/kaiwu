// I03 跨层测试 · SQLite 基准适配器（仅测试夹具，不是生产实现；生产适配器归 E_data/E04）
// 作用：用 Node 22 内置 node:sqlite 提供"真 SQL 下推"路径，与 A06 内存等价求值跑 parity。
// 口径来源：D_domain/D08_port/contracts/data-source.md（迁移自旧地基 kernel/domain/query.ts 的 SQL 编译口径）。
// E04 真实适配器落地后，可把本文件替换为 E04 适配器，套件断言不变。
import { DatabaseSync } from 'node:sqlite';
import { ConflictError, QueryError } from '../../../A_client/A06_data_access/src/errors.mjs';
import { decodeCursor, encodeCursor, metricName } from '../../../A_client/A06_data_access/src/query_memory.mjs';

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_LIMIT = 1000;
const DEFAULT_LIMIT = 100;

function clampLimit(limit, fallback = DEFAULT_LIMIT) {
  if (limit == null || !Number.isFinite(limit)) return fallback;
  return Math.max(1, Math.min(MAX_LIMIT, Math.trunc(limit)));
}

function escapeLike(term) {
  return String(term).replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * @param {{ table: string, columns: {field: string, type: 'TEXT'|'INTEGER', bool?: boolean}[], rows?: object[] }} schema
 */
export function createSqliteDataSource({ table, columns, rows = [] }) {
  assertIdent(table, '表名');
  const colByField = new Map(columns.map((c) => [c.field, c]));
  const hasVersion = colByField.has('version');
  const db = new DatabaseSync(':memory:');
  const ddlCols = columns.map((c) => `"${c.field}" ${c.type}${c.field === 'id' ? ' PRIMARY KEY' : ''}`).join(', ');
  db.exec(`CREATE TABLE "${table}" (${ddlCols})`);

  const fields = [...colByField.keys()];

  function assertIdent(name, what) {
    if (!IDENT.test(String(name))) throw new QueryError(`${what}不合法：${name}`);
    return name;
  }

  function resolveField(field) {
    const hit = colByField.get(field);
    if (!hit) throw new QueryError(`字段不支持查询：${field}`);
    return { col: assertIdent(hit.field, '列名'), bool: hit.bool === true };
  }

  function encode(col, value) {
    if (value === undefined || value === null) return null;
    return col.bool ? (value ? 1 : 0) : value;
  }

  function decodeValue(field, raw) {
    if (raw === null || raw === undefined) return null;
    return colByField.get(field)?.bool ? Boolean(raw) : raw;
  }

  function decodeRow(raw) {
    const out = {};
    for (const field of fields) out[field] = decodeValue(field, raw[field]);
    return out;
  }

  function compileFilters(filters) {
    const parts = [];
    const params = [];
    for (const f of filters ?? []) {
      const col = resolveField(f.field);
      const c = `"${col.col}"`;
      switch (f.op) {
        case 'eq': parts.push(`${c} = ?`); params.push(encode(col, f.value)); break;
        case 'ne': parts.push(`${c} IS NOT ?`); params.push(encode(col, f.value)); break;
        case 'gt': parts.push(`${c} > ?`); params.push(encode(col, f.value)); break;
        case 'gte': parts.push(`${c} >= ?`); params.push(encode(col, f.value)); break;
        case 'lt': parts.push(`${c} < ?`); params.push(encode(col, f.value)); break;
        case 'lte': parts.push(`${c} <= ?`); params.push(encode(col, f.value)); break;
        case 'in': {
          const list = Array.isArray(f.value) ? f.value : [f.value];
          if (!list.length) { parts.push('1 = 0'); break; }
          parts.push(`${c} IN (${list.map(() => '?').join(', ')})`);
          for (const v of list) params.push(encode(col, v));
          break;
        }
        case 'between': {
          const pair = Array.isArray(f.value) ? f.value : [];
          if (pair.length !== 2) throw new QueryError(`between 需要两个值：${f.field}`);
          parts.push(`${c} BETWEEN ? AND ?`);
          params.push(encode(col, pair[0]), encode(col, pair[1]));
          break;
        }
        case 'like': parts.push(`${c} LIKE ? ESCAPE '\\'`); params.push(`%${escapeLike(f.value ?? '')}%`); break;
        case 'notLike': parts.push(`${c} NOT LIKE ? ESCAPE '\\'`); params.push(`%${escapeLike(f.value ?? '')}%`); break;
        case 'prefix': parts.push(`${c} LIKE ? ESCAPE '\\'`); params.push(`${escapeLike(f.value ?? '')}%`); break;
        case 'isNull': parts.push(`${c} IS NULL`); break;
        case 'notNull': parts.push(`${c} IS NOT NULL`); break;
        case 'isEmpty': parts.push(`(${c} IS NULL OR ${c} = '')`); break;
        case 'isNotEmpty': parts.push(`(${c} IS NOT NULL AND ${c} != '')`); break;
        default: throw new QueryError(`不支持的过滤操作：${String(f.op)}`);
      }
    }
    return { sql: parts.join(' AND '), params };
  }

  function compileFilterClause(filters, orFilters) {
    const and = compileFilters(filters);
    const ors = (orFilters ?? []).map((f) => compileFilters([f]));
    const orSql = ors.length ? `(${ors.map((o) => o.sql).join(' OR ')})` : '';
    return {
      sql: [and.sql, orSql].filter(Boolean).join(' AND '),
      params: [...and.params, ...ors.flatMap((o) => o.params)],
    };
  }

  function compileMatch(match) {
    const term = match?.term?.trim();
    if (!match || !term) return { sql: '', params: [] };
    if (!match.fields.length) throw new QueryError('match.fields 不能为空');
    const parts = [];
    const params = [];
    for (const field of match.fields) {
      const col = resolveField(field);
      parts.push(`LOWER("${col.col}") LIKE ? ESCAPE '\\'`);
      params.push(`%${escapeLike(term.toLowerCase())}%`);
    }
    return { sql: `(${parts.join(' OR ')})`, params };
  }

  function compileSorts(sorts) {
    const list = [...(sorts ?? [])];
    if (!list.some((s) => s.field === 'id')) list.push({ field: 'id', direction: 'asc' });
    const parts = list.map((s) => {
      const col = resolveField(s.field);
      return `${'"' + col.col + '"'} ${s.direction === 'desc' ? 'DESC' : 'ASC'}`;
    });
    return { sql: parts.join(', '), sorts: list };
  }

  function compileKeyset(sorts, cursor) {
    if (cursor.length !== sorts.length) throw new QueryError('游标与排序不匹配（请从第一页重新查询）');
    const cols = sorts.map((s) => resolveField(s.field));
    const branches = [];
    const params = [];
    for (let i = 0; i < sorts.length; i += 1) {
      const eqs = [];
      for (let j = 0; j < i; j += 1) eqs.push(`"${cols[j].col}" IS ?`);
      const dir = sorts[i].direction === 'desc' ? '<' : '>';
      const cmp = cursor[i] == null ? `"${cols[i].col}" IS NOT NULL` : `"${cols[i].col}" ${dir} ?`;
      branches.push(`(${[...eqs, cmp].join(' AND ')})`);
      for (let j = 0; j < i; j += 1) params.push(encode(cols[j], cursor[j]));
      if (cursor[i] != null) params.push(encode(cols[i], cursor[i]));
    }
    return { sql: `(${branches.join(' OR ')})`, params };
  }

  function metricSql(metrics) {
    return metrics.map((m) => {
      const name = assertIdent(metricName(m), '统计列名');
      const col = m.field ? `"${resolveField(m.field).col}"` : '*';
      switch (m.kind) {
        case 'count': return `COUNT(${col}) AS "${name}"`;
        case 'countDistinct': return `COUNT(DISTINCT ${col}) AS "${name}"`;
        case 'sum': return `SUM(${col}) AS "${name}"`;
        case 'avg': return `AVG(${col}) AS "${name}"`;
        case 'min': return `MIN(${col}) AS "${name}"`;
        case 'max': return `MAX(${col}) AS "${name}"`;
        default: throw new QueryError(`不支持的统计：${String(m.kind)}`);
      }
    });
  }

  function all(sql, params = []) {
    return db.prepare(sql).all(...params).map((r) => ({ ...r }));
  }

  // ---- DataSource ----
  async function get(id) {
    const row = db.prepare(`SELECT * FROM "${table}" WHERE "id" = ?`).get(id);
    return row ? decodeRow({ ...row }) : null;
  }

  async function list(query = {}) {
    const where = [];
    const params = [];
    for (const [field, value] of Object.entries(query.where ?? {})) {
      const col = resolveField(field);
      where.push(`"${col.col}" IS ?`);
      params.push(encode(col, value));
    }
    const order = query.orderBy ?? { field: 'id', direction: 'asc' };
    const { sql: orderSql, sorts } = compileSorts([order]);
    if (query.cursor) {
      const cursor = decodeCursor(query.cursor);
      if (!cursor) throw new QueryError('游标不合法（可能来自旧版本或不同排序，请从第一页重新查询）');
      const keyset = compileKeyset(sorts, cursor);
      where.push(keyset.sql);
      params.push(...keyset.params);
    }
    const limit = query.limit == null ? null : clampLimit(query.limit, MAX_LIMIT);
    let sql = `SELECT * FROM "${table}"${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY ${orderSql}`;
    const qparams = [...params];
    if (limit != null) {
      sql += ' LIMIT ?';
      qparams.push(limit + 1);
      if (query.cursor == null && query.offset != null) {
        sql += ' OFFSET ?';
        qparams.push(Math.max(0, Math.trunc(query.offset)));
      }
    } else if (query.offset != null) {
      sql += ' LIMIT -1 OFFSET ?';
      qparams.push(Math.max(0, Math.trunc(query.offset)));
    }
    const rows = all(sql, qparams).map(decodeRow);
    if (limit == null) return { rows, nextCursor: undefined };
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    const nextCursor = rows.length > limit && last ? encodeCursor(sorts.map((s) => last[s.field])) : undefined;
    return { rows: page, nextCursor };
  }

  async function save(entity, options = {}) {
    if (!entity || typeof entity.id !== 'string' || !entity.id) throw new TypeError('保存的实体必须带字符串 id');
    const prevRaw = db.prepare(`SELECT * FROM "${table}" WHERE "id" = ?`).get(entity.id);
    const prev = prevRaw ? decodeRow({ ...prevRaw }) : null;
    if (options.expectVersion != null) {
      if (!prev || prev.version !== options.expectVersion) throw new ConflictError('记录已被他人修改（版本不匹配）');
    }
    const next = { ...entity };
    if (hasVersion) next.version = prev ? Number(prev.version ?? 0) + 1 : 1;
    const values = fields.map((field) => {
      const col = colByField.get(field);
      if (field === 'version') return next.version ?? null;
      return encode(col, next[field]);
    });
    if (prev) {
      const sets = fields.filter((f) => f !== 'id').map((f) => `"${f}" = ?`).join(', ');
      const params = fields.filter((f) => f !== 'id').map((field) => values[fields.indexOf(field)]);
      db.prepare(`UPDATE "${table}" SET ${sets} WHERE "id" = ?`).run(...params, entity.id);
    } else {
      db.prepare(`INSERT INTO "${table}" (${fields.map((f) => `"${f}"`).join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`).run(...values);
    }
  }

  async function remove(id) {
    db.prepare(`DELETE FROM "${table}" WHERE "id" = ?`).run(id);
  }

  let txTail = Promise.resolve();
  function transaction(work) {
    const run = txTail.then(async () => {
      db.exec('BEGIN');
      try {
        const result = await work(api);
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    });
    txTail = run.catch(() => {});
    return run;
  }

  async function select(spec = {}) {
    const filters = compileFilterClause(spec.filters, spec.orFilters);
    const match = compileMatch(spec.match);
    const { sql: orderSql, sorts } = compileSorts(spec.sort);
    const cursor = decodeCursor(spec.cursor);
    const keyset = cursor ? compileKeyset(sorts, cursor) : null;
    const where = [filters.sql, match.sql, keyset?.sql].filter(Boolean).join(' AND ');
    const limit = clampLimit(spec.limit);
    const offset = !cursor && spec.offset != null ? Math.max(0, Math.trunc(spec.offset)) : null;
    const sql = `SELECT * FROM "${table}"${where ? ` WHERE ${where}` : ''} ORDER BY ${orderSql} LIMIT ?${offset != null ? ' OFFSET ?' : ''}`;
    const params = [...filters.params, ...match.params, ...(keyset?.params ?? []), limit + 1, ...(offset != null ? [offset] : [])];
    const rows = all(sql, params).map(decodeRow);
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    const nextCursor = hasMore && last ? encodeCursor(sorts.map((s) => last[s.field])) : undefined;
    return { rows: page, nextCursor, engine: 'sql' };
  }

  async function selectGrouped(spec) {
    if (!Array.isArray(spec.groupBy) || !spec.groupBy.length) throw new QueryError('分组查询至少需要一个分组字段');
    const groupBy = spec.groupBy;
    const metrics = spec.metrics ?? [];
    const limit = clampLimit(spec.limit);
    const groupCols = groupBy.map((field) => resolveField(field));
    const sorts = [...(spec.sort ?? [])];
    const { sql: orderSql, sorts: fullSorts } = compileSorts(sorts);
    const filters = compileFilterClause(spec.filters, spec.orFilters);
    const match = compileMatch(spec.match);
    const baseWhere = [filters.sql, match.sql].filter(Boolean).join(' AND ');
    const baseParams = [...filters.params, ...match.params];
    const cursor = decodeCursor(spec.cursor);
    if (cursor && cursor.length !== groupBy.length) throw new QueryError('游标与分组字段不匹配（请从第一页重新查询）');
    const keyset = cursor
      ? compileKeyset(groupBy.map((field) => ({ field, direction: 'asc' })), cursor)
      : null;
    const where = [baseWhere, keyset?.sql].filter(Boolean).join(' AND ');
    const mSql = metricSql(metrics);
    const names = metrics.map((m) => metricName(m));
    const groupColsSql = groupCols.map((c) => `"${c.col}"`).join(', ');
    const sql = `SELECT ${groupColsSql}, COUNT(*) AS "__count", ${mSql.join(', ') || '1 AS "__noop"'} FROM "${table}"${where ? ` WHERE ${where}` : ''} GROUP BY ${groupColsSql} ORDER BY ${groupCols.map((c) => `"${c.col}" ASC`).join(', ')} LIMIT ?`;
    const params = [...baseParams, ...(keyset?.params ?? []), limit + 1];
    const rawGroups = all(sql, params);
    const hasMore = rawGroups.length > limit;
    const pageRaw = rawGroups.slice(0, limit);
    const groups = pageRaw.map((raw) => {
      const keys = {};
      for (const field of groupBy) keys[field] = decodeValue(field, raw[field]);
      const groupMetrics = {};
      for (const name of names) {
        const v = raw[name];
        groupMetrics[name] = v == null ? null : (typeof v === 'number' ? v : Number(v));
      }
      return { keys, metrics: groupMetrics, rows: [] };
    });
    if (groups.length) {
      const tupleSqls = [];
      const tupleParams = [];
      for (const g of groups) {
        const parts = [];
        for (const field of groupBy) {
          const col = resolveField(field);
          parts.push(`"${col.col}" IS ?`);
          tupleParams.push(encode(col, g.keys[field]));
        }
        tupleSqls.push(`(${parts.join(' AND ')})`);
      }
      const rowWhere = [baseWhere, `(${tupleSqls.join(' OR ')})`].filter(Boolean).join(' AND ');
      const rowSql = `SELECT * FROM "${table}" WHERE ${rowWhere} ORDER BY ${orderSql}`;
      const groupRows = all(rowSql, [...baseParams, ...tupleParams]).map(decodeRow);
      const buckets = new Map(groups.map((g) => [JSON.stringify(groupBy.map((f) => g.keys[f])), g]));
      for (const row of groupRows) {
        const bucket = buckets.get(JSON.stringify(groupBy.map((f) => row[f])));
        if (bucket) bucket.rows.push(row);
      }
    }
    for (const g of groups) g.count = g.rows.length;
    const last = groups[groups.length - 1];
    const nextCursor = hasMore && last ? encodeCursor(groupBy.map((f) => last.keys[f])) : undefined;
    return { groups, nextCursor, engine: 'sql' };
  }

  async function selectKeys(spec = {}) {
    const filters = compileFilterClause(spec.filters, spec.orFilters);
    const match = compileMatch(spec.match);
    const cursor = decodeCursor(spec.cursor);
    if (cursor && cursor.length !== 1) throw new QueryError('游标与键查询不匹配（请从第一页重新查询）');
    const keyset = cursor ? compileKeyset([{ field: 'id', direction: 'asc' }], cursor) : null;
    const where = [filters.sql, match.sql, keyset?.sql].filter(Boolean).join(' AND ');
    const limit = clampLimit(spec.limit);
    const sql = `SELECT "id" FROM "${table}"${where ? ` WHERE ${where}` : ''} ORDER BY "id" ASC LIMIT ?`;
    const rows = all(sql, [...filters.params, ...match.params, ...(keyset?.params ?? []), limit + 1]);
    const ids = rows.map((r) => String(r.id));
    const hasMore = ids.length > limit;
    const page = ids.slice(0, limit);
    const nextCursor = hasMore && page.length ? encodeCursor([page[page.length - 1]]) : undefined;
    return { ids: page, nextCursor, engine: 'sql' };
  }

  async function aggregate(spec) {
    const metrics = spec.metrics ?? [];
    if (!metrics.length) throw new QueryError('聚合至少需要一个统计项');
    const groupBy = spec.groupBy ?? [];
    const groupCols = groupBy.map((field) => resolveField(field));
    const mSql = metricSql(metrics);
    const names = metrics.map((m) => metricName(m));
    const filters = compileFilterClause(spec.filters, spec.orFilters);
    const match = compileMatch(spec.match);
    const where = [filters.sql, match.sql].filter(Boolean).join(' AND ');
    const selectSql = [...groupCols.map((c) => `"${c.col}"`), ...mSql].join(', ');
    const groupSql = groupCols.length ? ` GROUP BY ${groupCols.map((c) => `"${c.col}"`).join(', ')} ORDER BY ${groupCols.map((c) => `"${c.col}" ASC`).join(', ')}` : '';
    const sql = `SELECT ${selectSql} FROM "${table}"${where ? ` WHERE ${where}` : ''}${groupSql}`;
    return all(sql, [...filters.params, ...match.params]).map((raw) => {
      const keys = {};
      for (const field of groupBy) keys[field] = decodeValue(field, raw[field]);
      const outMetrics = {};
      for (const name of names) {
        const v = raw[name];
        outMetrics[name] = v == null ? null : (typeof v === 'number' ? v : Number(v));
      }
      return { keys, metrics: outMetrics };
    });
  }

  const api = { get, list, save, remove, transaction, select, selectGrouped, selectKeys, aggregate, fields, engine: 'sql' };
  for (const row of rows) {
    // 初始数据同步落库（带/不带 version 由列定义决定）
    const next = { ...row };
    if (hasVersion && next.version == null) next.version = 1;
    const values = fields.map((field) => {
      const col = colByField.get(field);
      if (field === 'version') return next.version ?? null;
      return encode(col, next[field]);
    });
    db.prepare(`INSERT INTO "${table}" (${fields.map((f) => `"${f}"`).join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`).run(...values);
  }
  return api;
}