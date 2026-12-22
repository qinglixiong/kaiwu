/**
 * D07 查询内核 · SQL 语句编译（过滤/排序/键集/聚合/分组/键查询）。
 * 由 query.mjs 拆分而来；公开 compile* 仍由 query.mjs re-export。
 */
import {
    QueryError,
    clampLimit,
    decodeCursor,
    metricName,
    normalizeGroupedSpec,
} from './query-core.mjs';

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

function assertIdent(name, what) {
    if (!IDENT.test(name))
        throw new QueryError(`${what}不合法：${name}`);
    return name;
}

function resolveField(resolve, field) {
    const hit = resolve(field);
    if (!hit)
        throw new QueryError(`字段不支持查询：${field}`);
    return { col: assertIdent(hit.col, '列名'), encode: hit.encode };
}

function encodeValue(col, value) {
    if (value === undefined)
        return null;
    return col.encode ? col.encode(value) : value;
}

function escapeLike(term) {
    return term.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** 过滤条件 → SQL 片段（字段非法直接抛错，绝不静默丢条件） */
export function compileFilters(filters, resolve) {
    const parts = [];
    const params = [];
    for (const f of filters ?? []) {
        const col = resolveField(resolve, f.field);
        const c = col.col;
        const part = compileFilterOperator(f, col);
        parts.push(part.sql);
        params.push(...part.params);
    }
    return { sql: parts.join(' AND '), params };
}

function compileFilterOperator(f, col) {
  const c = col.col;
  const encode = (value) => encodeValue(col, value);
  switch (f.op) {
    case 'eq': return { sql: `${c} = ?`, params: [encode(f.value)] };
    case 'ne': return { sql: `${c} IS NOT ?`, params: [encode(f.value)] };
    case 'gt': return { sql: `${c} > ?`, params: [encode(f.value)] };
    case 'gte': return { sql: `${c} >= ?`, params: [encode(f.value)] };
    case 'lt': return { sql: `${c} < ?`, params: [encode(f.value)] };
    case 'lte': return { sql: `${c} <= ?`, params: [encode(f.value)] };
    case 'in': {
      const list = Array.isArray(f.value) ? f.value : [f.value];
      if (!list.length) return { sql: '1 = 0', params: [] };
      return { sql: `${c} IN (${list.map(() => '?').join(', ')})`, params: list.map(encode) };
    }
    case 'between': {
      const pair = Array.isArray(f.value) ? f.value : [];
      if (pair.length !== 2) throw new QueryError(`between 需要两个值：${f.field}`);
      return { sql: `${c} BETWEEN ? AND ?`, params: [encode(pair[0]), encode(pair[1])] };
    }
    case 'like': return { sql: `${c} LIKE ? ESCAPE '\\'`, params: [`%${escapeLike(String(f.value ?? ''))}%`] };
    case 'notLike': return { sql: `${c} NOT LIKE ? ESCAPE '\\'`, params: [`%${escapeLike(String(f.value ?? ''))}%`] };
    case 'prefix': return { sql: `${c} LIKE ? ESCAPE '\\'`, params: [`${escapeLike(String(f.value ?? ''))}%`] };
    case 'isNull': return { sql: `${c} IS NULL`, params: [] };
    case 'notNull': return { sql: `${c} IS NOT NULL`, params: [] };
    case 'isEmpty': return { sql: `(${c} IS NULL OR ${c} = '')`, params: [] };
    case 'isNotEmpty': return { sql: `(${c} IS NOT NULL AND ${c} != '')`, params: [] };
    default: throw new QueryError(`不支持的过滤操作：${String(f.op)}`);
  }
}

/** 关键字匹配 → SQL 片段：多字段 OR + 大小写不敏感包含 */
export function compileMatch(match, resolve) {
    const term = match?.term?.trim();
    if (!match || !term)
        return { sql: '', params: [] };
    if (!match.fields.length)
        throw new QueryError('match.fields 不能为空');
    const parts = [];
    const params = [];
    for (const field of match.fields) {
        const col = resolveField(resolve, field);
        parts.push(`LOWER(${col.col}) LIKE ? ESCAPE '\\'`);
        params.push(`%${escapeLike(term.toLowerCase())}%`);
    }
    return { sql: `(${parts.join(' OR ')})`, params };
}

/** 排序 → SQL（自动追加 id 兜底，保证游标唯一确定） */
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
        fields.push('id');
        directions.push('asc');
        parts.push('id ASC');
    }
    return { sql: parts.join(', '), fields, directions };
}

/**
 * 键集 WHERE（行值比较）：(a > v1) OR (a = v1 AND b > v2) ...，方向随排序；
 * 兼容 SQLite 的 NULL 语义（NULL 视为最小）。
 */
export function compileKeyset(sorts, cursor, resolve) {
    if (sorts.length !== cursor.length)
        throw new QueryError('游标与排序不匹配（请从第一页重新查询）');
    const cols = sorts.map((s) => resolveField(resolve, s.field));
    const branches = [];
    const params = [];
    for (let i = 0; i < sorts.length; i += 1) {
        const eqs = [];
        for (let j = 0; j < i; j += 1) {
            eqs.push(`${cols[j].col} IS ?`);
        }
        const dir = sorts[i].direction === 'desc' ? '<' : '>';
        const cmp = cursor[i] == null ? `${cols[i].col} IS NOT NULL` : `${cols[i].col} ${dir} ?`;
        branches.push(`(${[...eqs, cmp].join(' AND ')})`);
        for (let j = 0; j < i; j += 1)
            params.push(cols[j].encode ? cols[j].encode(cursor[j]) : cursor[j]);
        if (cursor[i] != null)
            params.push(cols[i].encode ? cols[i].encode(cursor[i]) : cursor[i]);
    }
    return { sql: `(${branches.join(' OR ')})`, params };
}

/** filters(AND) + orFilters(OR 组) 组合编译成一段 WHERE 子句与参数 */
export function compileFilterClause(filters, orFilters, resolve) {
    const and = compileFilters(filters, resolve);
    const ors = (orFilters ?? []).map((f) => compileFilters([f], resolve));
    const orSql = ors.length ? `(${ors.map((o) => o.sql).join(' OR ')})` : '';
    return {
        sql: [and.sql, orSql].filter(Boolean).join(' AND '),
        params: [...and.params, ...ors.flatMap((o) => o.params)],
    };
}

/** 供 SQL 适配器复用的语句拼装（不直接执行） */
export function compileQuerySelect(table, spec, resolve) {
    assertIdent(table, '表名');
    const filters = compileFilterClause(spec.filters, spec.orFilters, resolve);
    const match = compileMatch(spec.match, resolve);
    const where = [filters.sql, match.sql].filter(Boolean).join(' AND ');
    const sorts = [...(spec.sort ?? [])];
    if (!sorts.some((s) => s.field === 'id'))
        sorts.push({ field: 'id', direction: 'asc' });
    const order = compileSorts(sorts, resolve);
    const cursor = decodeCursor(spec.cursor);
    const keyset = cursor ? compileKeyset(order.fields.map((field) => sorts.find((s) => s.field === field)), cursor, resolve) : null;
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

export function compileAggregateSelect(table, spec, resolve) {
    assertIdent(table, '表名');
    if (!spec.metrics.length)
        throw new QueryError('聚合至少需要一个统计项');
    const groupFields = spec.groupBy ?? [];
    const groupCols = groupFields.map((field) => resolveField(resolve, field).col);
    const metricSql = spec.metrics.map((m) => {
        const name = assertIdent(metricName(m), '统计列名');
        const col = m.field ? resolveField(resolve, m.field).col : '*';
        switch (m.kind) {
            case 'count': return `COUNT(${col}) AS ${name}`;
            case 'countDistinct': return `COUNT(DISTINCT ${col}) AS ${name}`;
            case 'sum': return `SUM(${col}) AS ${name}`;
            case 'avg': return `AVG(${col}) AS ${name}`;
            case 'min': return `MIN(${col}) AS ${name}`;
            case 'max': return `MAX(${col}) AS ${name}`;
            default: throw new QueryError(`不支持的统计：${String(m.kind)}`);
        }
    });
    const filters = compileFilterClause(spec.filters, spec.orFilters, resolve);
    const match = compileMatch(spec.match, resolve);
    const where = [filters.sql, match.sql].filter(Boolean).join(' AND ');
    const select = [...groupCols, ...metricSql].join(', ');
    const group = groupCols.length ? ` GROUP BY ${groupCols.join(', ')} ORDER BY ${groupCols.map((col) => `${col} ASC`).join(', ')}` : '';
    const sql = `SELECT ${select} FROM ${table}${where ? ` WHERE ${where}` : ''}${group}`;
    return { sql, params: [...filters.params, ...match.params] };
}

/** 分组查询 SQL 拼装：组聚合 + 组键游标 + 组分页；组内行按需第二次查询取回 */
export function compileGroupedSelect(table, spec, resolve) {
    assertIdent(table, '表名');
    const { groupBy, metrics, sorts, limit } = normalizeGroupedSpec(spec);
    const groupCols = groupBy.map((field) => resolveField(resolve, field).col);
    const metricNames = metrics.map((m) => assertIdent(metricName(m), '统计列名'));
    const metricSql = metrics.map((m, index) => {
        const name = metricNames[index];
        const col = m.field ? resolveField(resolve, m.field).col : '*';
        switch (m.kind) {
            case 'count': return `COUNT(${col}) AS ${name}`;
            case 'countDistinct': return `COUNT(DISTINCT ${col}) AS ${name}`;
            case 'sum': return `SUM(${col}) AS ${name}`;
            case 'avg': return `AVG(${col}) AS ${name}`;
            case 'min': return `MIN(${col}) AS ${name}`;
            case 'max': return `MAX(${col}) AS ${name}`;
            default: throw new QueryError(`不支持的统计：${String(m.kind)}`);
        }
    });
    const filters = compileFilterClause(spec.filters, spec.orFilters, resolve);
    const match = compileMatch(spec.match, resolve);
    const baseWhere = [filters.sql, match.sql].filter(Boolean).join(' AND ');
    const baseParams = [...filters.params, ...match.params];
    const cursor = decodeCursor(spec.cursor);
    if (cursor && cursor.length !== groupBy.length)
        throw new QueryError('游标与分组字段不匹配（请从第一页重新查询）');
    const keyset = cursor
        ? compileKeyset(groupBy.map((field) => ({ field, direction: 'asc' })), cursor, resolve)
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
            if (groups.length === 0)
                return null;
            const tupleSqls = [];
            const tupleParams = [];
            for (const keys of groups) {
                const parts = [];
                for (const field of groupBy) {
                    const col = resolveField(resolve, field);
                    parts.push(`${col.col} IS ?`);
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

/** 匹配键查询 SQL：只 SELECT id，按 id 升序键集游标；最多取 limit + 1 个判断是否还有下一页 */
export function compileKeySelect(table, spec, resolve) {
    assertIdent(table, '表名');
    const filters = compileFilterClause(spec.filters, spec.orFilters, resolve);
    const match = compileMatch(spec.match, resolve);
    const cursor = decodeCursor(spec.cursor);
    if (cursor && cursor.length !== 1)
        throw new QueryError('游标与键查询不匹配（请从第一页重新查询）');
    const keyset = cursor ? compileKeyset([{ field: 'id', direction: 'asc' }], cursor, resolve) : null;
    const where = [filters.sql, match.sql, keyset?.sql].filter(Boolean).join(' AND ');
    const idCol = resolveField(resolve, 'id');
    const limit = clampLimit(spec.limit);
    const sql = `SELECT ${idCol.col} AS __hs_id FROM ${table}${where ? ` WHERE ${where}` : ''} ORDER BY ${idCol.col} ASC LIMIT ?`;
    return { sql, params: [...filters.params, ...match.params, ...(keyset?.params ?? []), limit + 1] };
}
