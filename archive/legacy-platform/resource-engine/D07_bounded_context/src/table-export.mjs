/**
 * 表格导出纯契约：
 * - 导出请求（当前结果/当前页/选中）统一结构，客户端同步导出与 server 异步大导出共用；
 * - 异步任务状态契约：submit → poll → succeeded/failed/canceled；进度 0..1；下载 url/filename；
 * - 响应清洗与文件名安全化，防止服务端脏数据/路径字符直接进 UI 或下载。
 * 不碰 DOM / 网络：提交与轮询适配器由项目实现，表壳只驱动状态。
 */
/** 生成统一导出请求：按 scope 只带相关字段（result 不带 page/ids；page 带页码；selected 带 ids）。 */
export function buildTableExportRequest(input) {
    const keyword = input.keyword?.trim();
    const request = {
        format: 'csv',
        scope: input.scope,
        filename: sanitizeExportFilename(input.filename),
        columns: input.columns.map((column) => ({ key: column.key, title: column.title })),
        filters: { ...input.filters },
        filterQuery: {
            ...(input.filterQuery.filters ? { filters: input.filterQuery.filters.map((filter) => ({ ...filter })) } : {}),
            ...(input.filterQuery.orFilters ? { orFilters: input.filterQuery.orFilters.map((filter) => ({ ...filter })) } : {}),
        },
        sort: input.sort.map((rule) => ({ ...rule })),
        groupBy: input.groupBy ?? null,
    };
    if (keyword)
        request.keyword = keyword;
    if (input.total !== undefined)
        request.total = input.total;
    if (input.scope === 'selected')
        request.ids = [...(input.ids ?? [])];
    if (input.scope === 'page') {
        request.page = input.page;
        request.pageSize = input.pageSize;
    }
    return request;
}
export function isExportJobTerminal(job) {
    return job?.status === 'succeeded' || job?.status === 'failed' || job?.status === 'canceled';
}
/** 进度归一为 0–100 的整数；缺省或非数值返回 null（不显示进度条）。 */
export function exportJobProgressPercent(progress) {
    if (typeof progress !== 'number' || !Number.isFinite(progress))
        return null;
    return Math.max(0, Math.min(100, Math.round(progress * 100)));
}
export function exportJobStatusLabel(job) {
    switch (job?.status) {
        case 'queued': return '排队中';
        case 'running': return '导出中';
        case 'succeeded': return '导出完成';
        case 'failed': return '导出失败';
        case 'canceled': return '已取消';
        default: return '';
    }
}
/** 清洗下载文件名：去掉路径与控制/保留字符，回退默认名。 */
export function sanitizeExportFilename(filename, fallback = 'export.csv') {
    const base = (filename ?? '')
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .split(/[\\/]/)
        .pop()
        ?.replace(/["<>|:*?]/g, '')
        .trim();
    if (!base || base === '.' || base === '..')
        return fallback;
    return base;
}
const JOB_STATUSES = ['queued', 'running', 'succeeded', 'failed', 'canceled'];
const isJobStatus = (value) => typeof value === 'string' && JOB_STATUSES.includes(value);
/** 清洗服务端任务响应（坏响应返回 null，由 UI 当作契约错误处理）。 */
export function normalizeExportJob(raw) {
    if (!raw || typeof raw !== 'object')
        return null;
    const value = raw;
    if (typeof value.id !== 'string' || value.id.trim() === '')
        return null;
    if (!isJobStatus(value.status))
        return null;
    const job = { id: value.id, status: value.status };
    if (typeof value.filename === 'string' && value.filename.trim() !== '')
        job.filename = sanitizeExportFilename(value.filename, 'export.csv');
    if (typeof value.downloadUrl === 'string' && value.downloadUrl.trim() !== '')
        job.downloadUrl = value.downloadUrl;
    if (typeof value.rowCount === 'number' && Number.isFinite(value.rowCount) && value.rowCount >= 0)
        job.rowCount = Math.floor(value.rowCount);
    if (typeof value.progress === 'number' && Number.isFinite(value.progress))
        job.progress = Math.max(0, Math.min(1, value.progress));
    if (typeof value.error === 'string' && value.error.trim() !== '')
        job.error = value.error;
    return job;
}
