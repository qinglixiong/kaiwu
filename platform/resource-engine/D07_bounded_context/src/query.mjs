/**
 * D07 查询内核 · 统一入口与公开导出。
 * 实现按内聚拆分到 query-core（共享原语）/ query-memory（内存求值）/ query-sql（SQL 编译）；
 * 本文件保留全部原公开导出名、签名与行为，querySource 等统一入口仍在此编排。
 */
import {
    runAggregateInMemory,
    runGroupedQueryInMemory,
    runKeyQueryInMemory,
    runQueryInMemory,
} from './query-memory.mjs';

// 共享原语与内存谓词（保持 query.mjs 原公开导出）
export {
    QueryError,
    clampLimit,
    compareValues,
    decodeCursor,
    encodeCursor,
    matchesFilter,
    matchesSpec,
    metricName,
} from './query-core.mjs';

// 内存求值（导入供下方统一入口使用，并原样再导出）
export {
    runAggregateInMemory,
    runGroupedQueryInMemory,
    runKeyQueryInMemory,
    runQueryInMemory,
};

// SQL 编译
export {
    compileAggregateSelect,
    compileFilterClause,
    compileFilters,
    compileGroupedSelect,
    compileKeySelect,
    compileKeyset,
    compileMatch,
    compileQuerySelect,
    compileSorts,
} from './query-sql.mjs';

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
