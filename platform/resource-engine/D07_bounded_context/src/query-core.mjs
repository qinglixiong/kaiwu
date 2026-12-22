/**
 * D07 查询内核 · 共享原语（SQL 编译与内存求值共用）。
 * 由 query.mjs 拆分而来；query.mjs 仍 re-export 本模块的公开名字以保持对外契约不变。
 */
const MAX_LIMIT = 1000;
const DEFAULT_LIMIT = 100;

export class QueryError extends Error {
}

/** 统计结果列名（SQL 与内存共用同一缺省名，避免两条路径不一致） */
export function metricName(m) {
    return m.as ?? `${m.kind}_${m.field ?? 'all'}`;
}

export function clampLimit(limit, fallback = DEFAULT_LIMIT) {
    if (limit == null || !Number.isFinite(limit))
        return fallback;
    return Math.max(1, Math.min(MAX_LIMIT, Math.trunc(limit)));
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

export function asComparable(value) {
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

/** 分组查询规格归一化（内存与 SQL 两条路径共用）：补 id 兜底排序并截断 limit。 */
export function normalizeGroupedSpec(spec) {
    if (!Array.isArray(spec.groupBy) || spec.groupBy.length === 0)
        throw new QueryError('分组查询至少需要一个分组字段');
    const sorts = [...(spec.sort ?? [])];
    if (!sorts.some((s) => s.field === 'id'))
        sorts.push({ field: 'id', direction: 'asc' });
    return { groupBy: spec.groupBy, metrics: spec.metrics ?? [], sorts, limit: clampLimit(spec.limit) };
}
