/**
 * D07 查询内核 · 内存等价求值（与 SQL 语义逐条对齐）。
 * 由 query.mjs 拆分而来；公开 run*InMemory 仍由 query.mjs re-export。
 */
import {
    QueryError,
    asComparable,
    clampLimit,
    compareValues,
    decodeCursor,
    encodeCursor,
    matchesSpec,
    metricName,
    normalizeGroupedSpec,
} from './query-core.mjs';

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
