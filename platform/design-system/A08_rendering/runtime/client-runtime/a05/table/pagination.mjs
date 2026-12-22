// A05 端侧计算层 · Table 分页（纯函数）
// 行业通用语义：pageIndex 从 0 起（TanStack/MUI 一致）；pageSize 正数；越界收敛到合法页。

export const DEFAULT_PAGE_SIZE = 20;
export const PAGE_SIZE_OPTIONS = Object.freeze([10, 20, 50, 100]);

export function normalizePageSize(pageSize) {
  const n = Number(pageSize);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_PAGE_SIZE;
}

export function normalizePagination(pagination = {}, total = 0) {
  const pageSize = normalizePageSize(pagination.pageSize);
  const totalRows = Math.max(0, Number.isFinite(total) ? Math.trunc(total) : 0);
  const pageCount = Math.max(1, Math.ceil(totalRows / pageSize));
  const rawIndex = Number.isInteger(pagination.pageIndex) ? pagination.pageIndex : 0;
  const pageIndex = Math.min(Math.max(0, rawIndex), pageCount - 1);
  return { pageIndex, pageSize, pageCount, total: totalRows };
}

export function paginateRows(rows, pagination, total) {
  const resolved = normalizePagination(pagination, total ?? rows.length);
  const start = resolved.pageIndex * resolved.pageSize;
  return {
    ...resolved,
    start,
    end: Math.min(start + resolved.pageSize, resolved.total),
    rows: rows.slice(start, start + resolved.pageSize),
  };
}

export function pageIndexFor(index, pageSize, total) {
  return normalizePagination({ pageIndex: index, pageSize }, total);
}
