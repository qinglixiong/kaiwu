/** 统计结果列名（SQL 与内存共用同一缺省名，避免两条路径不一致） */
export function metricName(m) {
    return m.as ?? `${m.kind}_${m.field ?? 'all'}`;
}
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_LIMIT = 1000;
const DEFAULT_LIMIT = 100;
export class QueryError extends Error {
}
function assertIdent(name, what) {
    if (!IDENT.test(name))
        throw new QueryError(`${what}不合法：${name}`);
    return name;
}
export function clampLimit(limit, fallback = DEFAULT_LIMIT) {
    if (limit == null || !Number.isFinite(limit))
        return fallback;
    return Math.max(1, Math.min(MAX_LIMIT, Math.trunc(limit)));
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
        switch (f.op) {
            case 'eq':
                parts.push(`${c} = ?`);
                params.push(encodeValue(col, f.value));
                break;
            case 'ne':
                parts.push(`${c} IS NOT ?`);
                params.push(encodeValue(col, f.value));
                break;
            case 'gt':
                parts.push(`${c} > ?`);
                params.push(encodeValue(col, f.value));
                break;
            case 'gte':
                parts.push(`${c} >= ?`);
                params.push(encodeValue(col, f.value));
                break;
            case 'lt':
                parts.push(`${c} < ?`);
                params.push(encodeValue(col, f.value));
                break;
            case 'lte':
                parts.push(`${c} <= ?`);
                params.push(encodeValue(col, f.value));
                break;
            case 'in': {
                const list = Array.isArray(f.value) ? f.value : [f.value];
                if (!list.length) {
                    parts.push('1 = 0');
                    break;
                }
                parts.push(`${c} IN (${list.map(() => '?').join(', ')})`);
                for (const v of list)
                    params.push(encodeValue(col, v));
                break;
            }
            case 'between': {
                const pair = Array.isArray(f.value) ? f.value : [];
                if (pair.length !== 2)
                    throw new QueryError(`between 需要两个值：${f.field}`);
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
                parts.push(`${c} NOT LIKE ? ESCAPE '\\'`);
                params.push(`%${escapeLike(String(f.value ?? ''))}%`);
                break;
            }
            case 'prefix': {
                parts.push(`${c} LIKE ? ESCAPE '\\'`);
                params.push(`${escapeLike(String(f.value ?? ''))}%`);
                break;
            }
            case 'isNull':
                parts.push(`${c} IS NULL`);
                break;
            case 'notNull':
                parts.push(`${c} IS NOT NULL`);
                break;
            case 'isEmpty':
                parts.push(`(${c} IS NULL OR ${c} = '')`);
                break;
            case 'isNotEmpty':
                parts.push(`(${c} IS NOT NULL AND ${c} != '')`);
                break;
            default: throw new QueryError(`不支持的过滤操作：${String(f.op)}`);
        }
    }
    return { sql: parts.join(' AND '), params };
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
/** 键集游标编码（值数组 → base64url JSON） */
export function encodeCursor(values) {
    const text = JSON.stringify(values.map((v) => (v === undefined ? null : v)));
    return base64UrlEncode(text);
}
export function decodeCursor(cursor) {
    if (!cursor)
        return null;
    try {
        const parsed = JSON.parse(base64UrlDecode(cursor));
        return Array.isArray(parsed) ? parsed : null;
    }
    catch {
        throw new QueryError('游标不合法（可能来自旧版本或不同排序，请从第一页重新查询）');
    }
}
function base64UrlEncode(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    for (const b of bytes)
        binary += String.fromCharCode(b);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function base64UrlDecode(token) {
    const padded = token.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, '='));
    const bytes = new Uint8Array([...binary].map((c) => c.charCodeAt(0)));
    return new TextDecoder().decode(bytes);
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
// ---------- 内存等价求值（与 SQL 语义逐条对齐） ----------
function asComparable(value) {
    return value === undefined ? null : value;
}
/** SQLite 语义比较：NULL 最小；数字按数值、其余按字符串 */
export function compareValues(a, b) {
    const x = asComparable(a);
    const y = asComparable(b);
    if (x === y)
        return 0;
    if (x === null)
        return -1;
    if (y === null)
        return 1;
    if (typeof x === 'number' && typeof y === 'number')
        return x < y ? -1 : 1;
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
export function matchesSpec(row, spec) {
    const andOk = (spec.filters ?? []).every((f) => matchesFilter(row, f));
    if (!andOk)
        return false;
    const orList = spec.orFilters ?? [];
    if (orList.length > 0 && !orList.some((f) => matchesFilter(row, f)))
        return false;
    const term = spec.match?.term?.trim().toLowerCase();
    if (!spec.match || !term)
        return true;
    return spec.match.fields.some((field) => String(asComparable(row[field]) ?? '').toLowerCase().includes(term));
}
function sortRows(rows, sorts) {
    return [...rows].sort((a, b) => {
        for (const s of sorts) {
            const cmp = compareValues(a[s.field], b[s.field]);
            if (cmp !== 0)
                return s.direction === 'desc' ? -cmp : cmp;
        }
        return 0;
    });
}
function afterCursor(row, sorts, cursor) {
    for (let i = 0; i < sorts.length; i += 1) {
        const cmp = compareValues(row[sorts[i].field], cursor[i]);
        if (cmp === 0)
            continue;
        return sorts[i].direction === 'desc' ? cmp < 0 : cmp > 0;
    }
    return false;
}
function assertKnownFields(spec, scope) {
    const allowed = scope?.fields;
    if (!allowed)
        return;
    const known = new Set(allowed);
    const check = (field) => {
        if (!known.has(field))
            throw new QueryError(`字段不支持查询：${field}`);
    };
    for (const f of spec.filters ?? [])
        check(f.field);
    for (const f of spec.orFilters ?? [])
        check(f.field);
    for (const s of spec.sort ?? [])
        check(s.field);
    for (const field of spec.match?.fields ?? [])
        check(field);
    for (const field of spec.groupBy ?? [])
        check(field);
    for (const m of spec.metrics ?? [])
        if (m.field)
            check(m.field);
}
/** 内存执行：过滤 → 关键字 → 排序（自动 id 兜底）→ 键集/偏移 → 截断 */
export function runQueryInMemory(rows, spec = {}, scope) {
    assertKnownFields(spec, scope);
    const limit = clampLimit(spec.limit);
    const sorts = [...(spec.sort ?? [])];
    if (!sorts.some((s) => s.field === 'id'))
        sorts.push({ field: 'id', direction: 'asc' });
    const cursor = decodeCursor(spec.cursor);
    let out = rows.filter((r) => matchesSpec(r, spec));
    out = sortRows(out, sorts);
    if (cursor) {
        if (cursor.length !== sorts.length)
            throw new QueryError('游标与排序不匹配（请从第一页重新查询）');
        out = out.filter((r) => afterCursor(r, sorts, cursor));
    }
    else if (spec.offset != null) {
        out = out.slice(Math.max(0, Math.trunc(spec.offset)));
    }
    const page = out.slice(0, limit);
    const nextCursor = out.length > limit ? encodeCursor(sorts.map((s) => page[page.length - 1][s.field])) : undefined;
    return { rows: page, nextCursor, engine: 'memory' };
}
function computeMetrics(rows, metricSpecs) {
    const metrics = {};
    for (const m of metricSpecs) {
        const name = metricName(m);
        const values = rows.map((r) => asComparable(r[m.field ?? '']));
        switch (m.kind) {
            case 'count':
                metrics[name] = rows.length;
                break;
            case 'countDistinct':
                metrics[name] = new Set(values.filter((v) => v !== null).map(String)).size;
                break;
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
                const nums = values.filter((v) => v !== null);
                metrics[name] = nums.length ? nums.reduce((a, b) => (compareValues(a, b) <= 0 ? a : b)) : null;
                break;
            }
            case 'max': {
                const nums = values.filter((v) => v !== null);
                metrics[name] = nums.length ? nums.reduce((a, b) => (compareValues(a, b) >= 0 ? a : b)) : null;
                break;
            }
            default: throw new QueryError(`不支持的统计：${String(m.kind)}`);
        }
    }
    return metrics;
}
export function runAggregateInMemory(rows, spec, scope) {
    assertKnownFields(spec, scope);
    const groupBy = spec.groupBy ?? [];
    const buckets = new Map();
    for (const row of rows) {
        const record = row;
        if (!matchesSpec(record, spec))
            continue;
        const keyValues = groupBy.map((field) => asComparable(record[field]));
        const key = JSON.stringify(keyValues);
        const bucket = buckets.get(key) ?? { keys: Object.fromEntries(groupBy.map((field, i) => [field, keyValues[i]])), rows: [] };
        bucket.rows.push(row);
        buckets.set(key, bucket);
    }
    if (!groupBy.length && !buckets.size)
        buckets.set('[]', { keys: {}, rows: [] });
    // 组间按分组键升序（NULL 最小），与 SQL GROUP BY + ORDER BY 口径一致
    const ordered = [...buckets.values()].sort((a, b) => {
        for (const field of groupBy) {
            const cmp = compareValues(a.keys[field], b.keys[field]);
            if (cmp !== 0)
                return cmp;
        }
        return 0;
    });
    return ordered.map(({ keys, rows: bucketRows }) => ({ keys, metrics: computeMetrics(bucketRows, spec.metrics) }));
}
function normalizeGroupedSpec(spec) {
    if (!Array.isArray(spec.groupBy) || spec.groupBy.length === 0)
        throw new QueryError('分组查询至少需要一个分组字段');
    const sorts = [...(spec.sort ?? [])];
    if (!sorts.some((s) => s.field === 'id'))
        sorts.push({ field: 'id', direction: 'asc' });
    return { groupBy: spec.groupBy, metrics: spec.metrics ?? [], sorts, limit: clampLimit(spec.limit) };
}
/** 内存分组查询：与 SQL 分组下推逐组、逐行、逐指标等价（组间键升序，组内 sort + id 兜底，组游标）。 */
export function runGroupedQueryInMemory(rows, spec, scope) {
    assertKnownFields(spec, scope);
    const { groupBy, metrics: metricSpecs, sorts, limit } = normalizeGroupedSpec(spec);
    const cursor = decodeCursor(spec.cursor);
    if (cursor && cursor.length !== groupBy.length)
        throw new QueryError('游标与分组字段不匹配（请从第一页重新查询）');
    const groupSorts = groupBy.map((field) => ({ field, direction: 'asc' }));
    const buckets = new Map();
    for (const row of rows) {
        const record = row;
        if (!matchesSpec(record, spec))
            continue;
        const keyValues = groupBy.map((field) => asComparable(record[field]));
        const keyRecord = Object.fromEntries(groupBy.map((field, i) => [field, keyValues[i]]));
        if (cursor && !afterCursor(keyRecord, groupSorts, cursor))
            continue;
        const key = JSON.stringify(keyValues);
        const bucket = buckets.get(key) ?? { keys: keyRecord, keyValues, rows: [] };
        bucket.rows.push(row);
        buckets.set(key, bucket);
    }
    const ordered = [...buckets.values()].sort((a, b) => {
        for (let i = 0; i < groupBy.length; i += 1) {
            const cmp = compareValues(a.keyValues[i], b.keyValues[i]);
            if (cmp !== 0)
                return cmp;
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
    if (cursor && cursor.length !== 1)
        throw new QueryError('游标与键查询不匹配（请从第一页重新查询）');
    let ids = rows
        .filter((row) => matchesSpec(row, spec))
        .map((row) => row.id)
        .sort((a, b) => compareValues(a, b));
    if (cursor)
        ids = ids.filter((id) => compareValues(id, cursor[0]) > 0);
    const page = ids.slice(0, limit);
    const nextCursor = ids.length > limit && page.length > 0 ? encodeCursor([page[page.length - 1]]) : undefined;
    return { ids: page, nextCursor, engine: 'memory' };
}
// ---------- 统一入口：能力优先、否则等价求值 ----------
export async function querySource(source, spec = {}) {
    if (source.select)
        return source.select(spec);
    const all = await source.list();
    return runQueryInMemory(all.rows, spec, { fields: source.fields });
}
export async function aggregateSource(source, spec) {
    if (source.aggregate)
        return source.aggregate(spec);
    const all = await source.list();
    return runAggregateInMemory(all.rows, spec, { fields: source.fields });
}
export async function groupedQuerySource(source, spec) {
    if (source.selectGrouped)
        return source.selectGrouped(spec);
    const all = await source.list();
    return runGroupedQueryInMemory(all.rows, spec, { fields: source.fields });
}
export async function queryKeysSource(source, spec = {}) {
    if (source.selectKeys)
        return source.selectKeys(spec);
    const all = await source.list();
    return runKeyQueryInMemory(all.rows, spec, { fields: source.fields });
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
