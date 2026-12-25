/**
 * 纯分页（零 IO）。约定：小表用偏移、大表用游标。
 * 金额用整数最小单位 + 货币代码；时间用 UTC 毫秒整数（见 ports/clock.ts）。
 */
/** 偏移分页：适合小表 */
export function paginateOffset(rows, offset, limit) {
    const safeOffset = Math.max(0, offset);
    const safeLimit = Math.max(1, limit);
    return rows.slice(safeOffset, safeOffset + safeLimit);
}
/** 游标分页：适合大表。返回本页行 + 是否有下一页的游标。 */
export function paginateCursor(rows, cursorKey, cursor, limit) {
    const safeLimit = Math.max(1, limit);
    const start = cursor ? rows.findIndex((r) => cursorKey(r) === cursor) + 1 : 0;
    const page = rows.slice(start, start + safeLimit);
    const nextCursor = start + safeLimit < rows.length ? cursorKey(rows[start + safeLimit - 1]) : undefined;
    return { rows: page, nextCursor };
}
