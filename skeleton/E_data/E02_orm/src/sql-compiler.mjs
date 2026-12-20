/**
 * E02 查询与 ORM 映射层 · 查询模型 → SQL 编译器（零 IO）
 *
 * 层内标准：J_governance/J02_docs/层内结构/E02_查询与ORM映射层层内结构标准.md
 * 语义唯一源：D_domain/D04_value_object/src/query-kernel.mjs（内存等价求值）；本文件只把同一份
 * QuerySpec / AggregateSpec / GroupedQuerySpec / KeyQuerySpec 翻成 SQL，不另造口径。
 * 方言：sqlite（SQLite/libSQL，默认）与 postgres；差异集中在 NULL 安全比较与占位符
 * （占位符统一写 `?`，Postgres 驱动在 E04 统一翻成 `$n`）。
 * 迁移源：foundation/kernel/domain/query.ts（SQL 编译部分）；迁移时修正 NULL 语义以与内存内核逐行一致。
 */
import { QueryError, clampLimit, decodeCursor, metricName } from '../../../D_domain/D04_value_object/src/query-kernel.mjs';

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const DIALECTS = new Set(['sqlite', 'postgres']);

function dialectOf(options) {
  const dialect = options?.dialect ?? 'sqlite';
  if (!DIALECTS.has(dialect)) throw new QueryError(`不支持的 SQL 方言：${String(dialect)}`);
  return dialect;
}

function assertIdent(name, what) {
  if (typeof name !== 'string' || !IDENT.test(name)) throw new QueryError(`${what}不合法：${String(name)}`);
  return name;
}

function resolveField(resolve, field) {
  const hit = typeof resolve === 'function' ? resolve(field) : undefined;
  if (!hit) throw new QueryError(`字段不支持查询：${field}`);
  return { col: assertIdent(hit.col, '列名'), encode: hit.encode };
}

function encodeValue(col, value) {
  if (value === undefined) return null;
  return col.encode ? col.encode(value) : value;
}

function escapeLike(term) {
  return term.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** NULL 安全等值：SQLite 用 IS，Postgres 用 IS NOT DISTINCT FROM（两边都与内存 compareValues 同义）。 */
function nullSafeEq(col, dialect) {
  return dialect === 'postgres' ? `${col} IS NOT DISTINCT FROM ?` : `${col} IS ?`;
}

/** NULL 安全不等：SQLite 用 IS NOT，Postgres 用 IS DISTINCT FROM。 */
function nullSafeNe(col, dialect) {
  return dialect === 'postgres' ? `${col} IS DISTINCT FROM ?` : `${col} IS NOT ?`;
}

/** 过滤条件 → SQL 片段（字段非法直接抛错，绝不静默丢条件）。 */
export function compileFilters(filters, resolve, options) {
  const dialect = dialectOf(options);
  const parts = [];
  const params = [];
  for (const f of filters ?? []) {
    const col = resolveField(resolve, f.field);
    const c = col.col;
    switch (f.op) {
      case 'eq': parts.push(nullSafeEq(c, dialect)); params.push(encodeValue(col, f.value)); break;
      case 'ne': parts.push(nullSafeNe(c, dialect)); params.push(encodeValue(col, f.value)); break;
      case 'gt': parts.push(`${c} > ?`); params.push(encodeValue(col, f.value)); break;
      case 'gte': parts.push(`${c} >= ?`); params.push(encodeValue(col, f.value)); break;
      case 'lt': parts.push(`${c} < ?`); params.push(encodeValue(col, f.value)); break;
      case 'lte': parts.push(`${c} <= ?`); params.push(encodeValue(col, f.value)); break;
      case 'in': {
        const list = Array.isArray(f.value) ? f.value : [f.value];
        const nonNull = list.filter((v) => v !== null && v !== undefined);
        const hasNull = list.some((v) => v === null || v === undefined);
        if (!list.length) { parts.push('1 = 0'); break; }
        const clauses = [];
        if (nonNull.length) {
          clauses.push(`${c} IN (${nonNull.map(() => '?').join(', ')})`);
          for (const v of nonNull) params.push(encodeValue(col, v));
        }
        if (hasNull) clauses.push(`${c} IS NULL`);
        parts.push(clauses.length > 1 ? `(${clauses.join(' OR ')})` : clauses[0]);
        break;
      }
      case 'between': {
        const pair = Array.isArray(f.value) ? f.value : [];
        if (pair.length !== 2) throw new QueryError(`between 需要两个值：${f.field}`);
        parts.push(`${c} BETWEEN ? AND ?`);
        params.push(encodeValue(col, pair[0]), encodeValue(col, pair[1]));
        break;
      }
      case 'like': {
        parts.push(`${c} LIKE ? ESCAPE '\\'`);
        params.push(`%${escapeLike(String(f.value ?? ''))}%`);
        break;
      }
      case 'notLike': {
        // 内存内核：NULL 行「不包含」任一关键字 → 为真；SQL 的 NOT LIKE 对 NULL 是三值假，显式补 OR IS NULL 对齐。
        parts.push(`(${c} IS NULL OR ${c} NOT LIKE ? ESCAPE '\\')`);
        params.push(`%${escapeLike(String(f.value ?? ''))}%`);
        break;
      }
      case 'prefix': {
        parts.push(`${c} LIKE ? ESCAPE '\\'`);
        params.push(`${escapeLike(String(f.value ?? ''))}%`);
        break;
      }
      case 'isNull': parts.push(`${c} IS NULL`); break;
      case 'notNull': parts.push(`${c} IS NOT NULL`); break;
      case 'isEmpty': parts.push(`(${c} IS NULL OR ${c} = '')`); break;
      case 'isNotEmpty': parts.push(`(${c} IS NOT NULL AND ${c} != '')`); break;
      default: throw new QueryError(`不支持的过滤操作：${String(f.op)}`);
    }
  }
  return { sql: parts.join(' AND '), params };
}

/** 关键字匹配 → SQL 片段：多字段 OR + 大小写不敏感包含。 */
export function compileMatch(match, resolve) {
  const term = match?.term?.trim();
  if (!match || !term) return { sql: '', params: [] };
  if (!match.fields.length) throw new QueryError('match.fields 不能为空');
  const parts = [];
  const params = [];
  for (const field of match.fields) {
    const col = resolveField(resolve, field);
    parts.push(`LOWER(${col.col}) LIKE ? ESCAPE '\\'`);
    params.push(`%${escapeLike(term.toLowerCase())}%`);
  }
  return { sql: `(${parts.join(' OR ')})`, params };
}

/** 排序 → SQL（自动追加 id 兜底，保证游标唯一确定）。 */
export function compileSorts(sorts, resolve) {
  const fields = [];
  const directions = [];
  const parts = [];
  for (const s of sorts ?? []) {
    const col = resolveField(resolve, s.field);
    fields.push(s.field);
    directions.push(s.direction);
    parts.push(`${col.col} ${s.direction === 'desc' ? 'DESC' : 'ASC'}`);
  }
  if (!fields.includes('id')) {
    resolveField(resolve, 'id');
    fields.push('id');
    directions.push('asc');
    parts.push('id ASC');
  }
  return { sql: parts.join(', '), fields, directions };
}

/**
 * 键集 WHERE：与内存 afterCursor 同义，NULL 视为最小。
 * 对可空列使用 NULL 安全等值，保证 (a,b) 多键游标在 NULL 行上不漏不重。
 */
export function compileKeyset(sorts, cursor, resolve, options) {
  const dialect = dialectOf(options);
  if (sorts.length !== cursor.length) throw new QueryError('游标与排序不匹配（请从第一页重新查询）');
  const cols = sorts.map((s) => resolveField(resolve, s.field));
  const branches = [];
  const params = [];
  for (let i = 0; i < sorts.length; i += 1) {
    const eqs = [];
    for (let j = 0; j < i; j += 1) eqs.push(nullSafeEq(cols[j].col, dialect));
    const dir = sorts[i].direction === 'desc' ? '<' : '>';
    const cmp = cursor[i] == null ? `${cols[i].col} IS NOT NULL` : `${cols[i].col} ${dir} ?`;
    branches.push(`(${[...eqs, cmp].join(' AND ')})`);
    for (let j = 0; j < i; j += 1) params.push(cols[j].encode ? cols[j].encode(cursor[j]) : cursor[j]);
    if (cursor[i] != null) params.push(cols[i].encode ? cols[i].encode(cursor[i]) : cursor[i]);
  }
  return { sql: `(${branches.join(' OR ')})`, params };
}

/** filters(AND) + orFilters(OR 组) 组合编译成一段 WHERE 子句与参数。 */
export function compileFilterClause(filters, orFilters, resolve, options) {
  const and = compileFilters(filters, resolve, options);
  const ors = (orFilters ?? []).map((f) => compileFilters([f], resolve, options));
  const orSql = ors.length ? `(${ors.map((o) => o.sql).join(' OR ')})` : '';
  return {
    sql: [and.sql, orSql].filter(Boolean).join(' AND '),
    params: [...and.params, ...ors.flatMap((o) => o.params)],
  };
}

/** 供 SQL 适配器复用的 SELECT 语句拼装（不直接执行）。 */
export function compileQuerySelect(table, spec, resolve, options) {
  assertIdent(table, '表名');
  const dialect = dialectOf(options);
  const filters = compileFilterClause(spec.filters, spec.orFilters, resolve, { dialect });
  const match = compileMatch(spec.match, resolve);
  const where = [filters.sql, match.sql].filter(Boolean).join(' AND ');
  const sorts = [...(spec.sort ?? [])];
  if (!sorts.some((s) => s.field === 'id')) sorts.push({ field: 'id', direction: 'asc' });
  const order = compileSorts(sorts, resolve);
  const cursor = decodeCursor(spec.cursor);
  const keyset = cursor ? compileKeyset(sorts, cursor, resolve, { dialect }) : null;
  const conditions = [where, keyset?.sql].filter(Boolean).join(' AND ');
  const limit = clampLimit(spec.limit);
  const offset = !cursor && spec.offset != null ? Math.max(0, Math.trunc(spec.offset)) : null;
  const sql = `SELECT * FROM ${table}${conditions ? ` WHERE ${conditions}` : ''} ORDER BY ${order.sql} LIMIT ?${offset != null ? ' OFFSET ?' : ''}`;
  return {
    sql,
    params: [...filters.params, ...match.params, ...(keyset?.params ?? []), limit + 1, ...(offset != null ? [offset] : [])],
    sorts: order.fields.map((field, i) => ({ field, direction: order.directions[i] })),
  };
}

export function compileAggregateSelect(table, spec, resolve, options) {
  assertIdent(table, '表名');
  const dialect = dialectOf(options);
  if (!spec.metrics.length) throw new QueryError('聚合至少需要一个统计项');
  const groupFields = spec.groupBy ?? [];
  const groupCols = groupFields.map((field) => resolveField(resolve, field).col);
  const metricSql = spec.metrics.map((m) => {
    const name = assertIdent(metricName(m), '统计列名');
    // count 口径与内存内核一致：统计行数，忽略 field（MetricSpec 约定 count 不需要 field）
    const col = m.kind === 'count' ? '*' : resolveField(resolve, m.field).col;
    switch (m.kind) {
      case 'count': return `COUNT(*) AS ${name}`;
      case 'countDistinct': return `COUNT(DISTINCT ${col}) AS ${name}`;
      case 'sum': return `SUM(${col}) AS ${name}`;
      case 'avg': return `AVG(${col}) AS ${name}`;
      case 'min': return `MIN(${col}) AS ${name}`;
      case 'max': return `MAX(${col}) AS ${name}`;
      default: throw new QueryError(`不支持的统计：${String(m.kind)}`);
    }
  });
  const filters = compileFilterClause(spec.filters, spec.orFilters, resolve, { dialect });
  const match = compileMatch(spec.match, resolve);
  const where = [filters.sql, match.sql].filter(Boolean).join(' AND ');
  const select = [...groupCols, ...metricSql].join(', ');
  const group = groupCols.length ? ` GROUP BY ${groupCols.join(', ')} ORDER BY ${groupCols.map((col) => `${col} ASC`).join(', ')}` : '';
  const sql = `SELECT ${select} FROM ${table}${where ? ` WHERE ${where}` : ''}${group}`;
  return { sql, params: [...filters.params, ...match.params] };
}

function normalizeGroupedSpec(spec) {
  if (!Array.isArray(spec.groupBy) || spec.groupBy.length === 0) throw new QueryError('分组查询至少需要一个分组字段');
  const sorts = [...(spec.sort ?? [])];
  if (!sorts.some((s) => s.field === 'id')) sorts.push({ field: 'id', direction: 'asc' });
  return { groupBy: spec.groupBy, metrics: spec.metrics ?? [], sorts, limit: clampLimit(spec.limit) };
}

/**
 * 分组查询 SQL 拼装：组聚合 + 组键游标 + 组分页；组内行按需第二次查询取回。
 * 返回 { sql, params, limit, groupFields, groupCols, metricNames, rowsSqlFor(groups) }。
 */
export function compileGroupedSelect(table, spec, resolve, options) {
  assertIdent(table, '表名');
  const dialect = dialectOf(options);
  const { groupBy, metrics, sorts, limit } = normalizeGroupedSpec(spec);
  const groupCols = groupBy.map((field) => resolveField(resolve, field).col);
  const metricNames = metrics.map((m) => assertIdent(metricName(m), '统计列名'));
  const metricSql = metrics.map((m, index) => {
    const name = metricNames[index];
    const col = m.kind === 'count' ? '*' : resolveField(resolve, m.field).col;
    switch (m.kind) {
      case 'count': return `COUNT(*) AS ${name}`;
      case 'countDistinct': return `COUNT(DISTINCT ${col}) AS ${name}`;
      case 'sum': return `SUM(${col}) AS ${name}`;
      case 'avg': return `AVG(${col}) AS ${name}`;
      case 'min': return `MIN(${col}) AS ${name}`;
      case 'max': return `MAX(${col}) AS ${name}`;
      default: throw new QueryError(`不支持的统计：${String(m.kind)}`);
    }
  });
  const filters = compileFilterClause(spec.filters, spec.orFilters, resolve, { dialect });
  const match = compileMatch(spec.match, resolve);
  const baseWhere = [filters.sql, match.sql].filter(Boolean).join(' AND ');
  const baseParams = [...filters.params, ...match.params];
  const cursor = decodeCursor(spec.cursor);
  if (cursor && cursor.length !== groupBy.length) throw new QueryError('游标与分组字段不匹配（请从第一页重新查询）');
  const keyset = cursor
    ? compileKeyset(groupBy.map((field) => ({ field, direction: 'asc' })), cursor, resolve, { dialect })
    : null;
  const where = [baseWhere, keyset?.sql].filter(Boolean).join(' AND ');
  const params = [...baseParams, ...(keyset?.params ?? [])];
  const select = [...groupCols, 'COUNT(*) AS __hs_count', ...metricSql].join(', ');
  const sql = `SELECT ${select} FROM ${table}${where ? ` WHERE ${where}` : ''} GROUP BY ${groupCols.join(', ')} ORDER BY ${groupCols.map((col) => `${col} ASC`).join(', ')} LIMIT ?`;
  params.push(limit + 1);
  return {
    sql,
    params,
    limit,
    groupFields: groupBy,
    groupCols,
    metricNames,
    rowsSqlFor(groups) {
      if (groups.length === 0) return null;
      const tupleSqls = [];
      const tupleParams = [];
      for (const keys of groups) {
        const parts = [];
        for (const field of groupBy) {
          const col = resolveField(resolve, field);
          parts.push(nullSafeEq(col.col, dialect));
          tupleParams.push(encodeValue(col, keys[field]));
        }
        tupleSqls.push(`(${parts.join(' AND ')})`);
      }
      const rowWhere = [baseWhere, `(${tupleSqls.join(' OR ')})`].filter(Boolean).join(' AND ');
      const order = compileSorts(sorts, resolve);
      return {
        sql: `SELECT * FROM ${table} WHERE ${rowWhere} ORDER BY ${order.sql}`,
        params: [...baseParams, ...tupleParams],
      };
    },
  };
}

/** 匹配键查询 SQL：只 SELECT id，按 id 升序键集游标；取 limit + 1 判断是否还有下一页。 */
export function compileKeySelect(table, spec, resolve, options) {
  assertIdent(table, '表名');
  const dialect = dialectOf(options);
  const filters = compileFilterClause(spec.filters, spec.orFilters, resolve, { dialect });
  const match = compileMatch(spec.match, resolve);
  const cursor = decodeCursor(spec.cursor);
  if (cursor && cursor.length !== 1) throw new QueryError('游标与键查询不匹配（请从第一页重新查询）');
  const keyset = cursor ? compileKeyset([{ field: 'id', direction: 'asc' }], cursor, resolve, { dialect }) : null;
  const where = [filters.sql, match.sql, keyset?.sql].filter(Boolean).join(' AND ');
  const idCol = resolveField(resolve, 'id');
  const limit = clampLimit(spec.limit);
  const sql = `SELECT ${idCol.col} AS __hs_id FROM ${table}${where ? ` WHERE ${where}` : ''} ORDER BY ${idCol.col} ASC LIMIT ?`;
  return { sql, params: [...filters.params, ...match.params, ...(keyset?.params ?? []), limit + 1] };
}