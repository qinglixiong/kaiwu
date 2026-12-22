import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTableExportRequest, exportJobProgressPercent, exportJobStatusLabel, isExportJobTerminal, normalizeExportJob, sanitizeExportFilename, } from './table-export.mjs';
const base = {
    filename: 'products.csv',
    columns: [{ key: 'name', title: '品名' }, { key: 'qty', title: '库存' }],
    keyword: ' 螺丝 ',
    filters: { __logic: 'and', name: '螺丝' },
    filterQuery: { filters: [{ field: 'name', op: 'like', value: '螺丝' }] },
    sort: [{ key: 'qty', dir: 'desc' }],
    groupBy: 'name',
    total: 128,
};
test('导出请求：result 只带全量口径，不带 page/ids，并深拷贝查询条件', () => {
    const req = buildTableExportRequest({ ...base, scope: 'result', ids: ['a'], page: 3, pageSize: 20 });
    assert.equal(req.format, 'csv');
    assert.equal(req.scope, 'result');
    assert.equal(req.keyword, '螺丝');
    assert.equal(req.total, 128);
    assert.equal(req.page, undefined);
    assert.equal(req.pageSize, undefined);
    assert.equal(req.ids, undefined);
    assert.notEqual(req.filters, base.filters);
    assert.notEqual(req.filterQuery.filters, base.filterQuery.filters);
    assert.notEqual(req.sort, base.sort);
    assert.deepEqual(req.sort, [{ key: 'qty', dir: 'desc' }]);
    assert.equal(req.groupBy, 'name');
});
test('导出请求：page 带页码与每页条数；selected 带 ids 且不带页码', () => {
    const pageReq = buildTableExportRequest({ ...base, scope: 'page', page: 2, pageSize: 50, ids: ['x'] });
    assert.equal(pageReq.page, 2);
    assert.equal(pageReq.pageSize, 50);
    assert.equal(pageReq.ids, undefined);
    const selectedReq = buildTableExportRequest({ ...base, scope: 'selected', ids: ['a', 'b'], page: 2, pageSize: 50 });
    assert.deepEqual(selectedReq.ids, ['a', 'b']);
    assert.equal(selectedReq.page, undefined);
    assert.equal(selectedReq.pageSize, undefined);
});
test('导出请求：空白 keyword 不带；缺省 filename 回退 export.csv', () => {
    const req = buildTableExportRequest({ ...base, filename: '  ', scope: 'result', keyword: '   ', groupBy: undefined });
    assert.equal(req.keyword, undefined);
    assert.equal(req.filename, 'export.csv');
    assert.equal(req.groupBy, null);
});
test('异步任务：终态判定与状态文案', () => {
    assert.equal(isExportJobTerminal({ status: 'queued' }), false);
    assert.equal(isExportJobTerminal({ status: 'running' }), false);
    assert.equal(isExportJobTerminal({ status: 'succeeded' }), true);
    assert.equal(isExportJobTerminal({ status: 'failed' }), true);
    assert.equal(isExportJobTerminal({ status: 'canceled' }), true);
    assert.equal(isExportJobTerminal(null), false);
    assert.equal(exportJobStatusLabel({ status: 'queued' }), '排队中');
    assert.equal(exportJobStatusLabel({ status: 'running' }), '导出中');
    assert.equal(exportJobStatusLabel({ status: 'succeeded' }), '导出完成');
    assert.equal(exportJobStatusLabel({ status: 'failed' }), '导出失败');
    assert.equal(exportJobStatusLabel({ status: 'canceled' }), '已取消');
    assert.equal(exportJobStatusLabel(null), '');
});
test('进度归一：0..1 转百分比并夹取，缺省返回 null', () => {
    assert.equal(exportJobProgressPercent(0), 0);
    assert.equal(exportJobProgressPercent(0.456), 46);
    assert.equal(exportJobProgressPercent(1), 100);
    assert.equal(exportJobProgressPercent(1.8), 100);
    assert.equal(exportJobProgressPercent(-0.3), 0);
    assert.equal(exportJobProgressPercent(Number.NaN), null);
    assert.equal(exportJobProgressPercent(undefined), null);
});
test('下载文件名安全化：去路径/控制/保留字符并回退', () => {
    assert.equal(sanitizeExportFilename('../../etc/passwd.csv'), 'passwd.csv');
    assert.equal(sanitizeExportFilename('C:\\temp\\报表.csv'), '报表.csv');
    assert.equal(sanitizeExportFilename('bad\u0000name:"a"<b>.csv'), 'badnameab.csv');
    assert.equal(sanitizeExportFilename('  ..  '), 'export.csv');
    assert.equal(sanitizeExportFilename(undefined, 'fallback.csv'), 'fallback.csv');
});
test('服务端任务响应清洗：合法响应归一；非法响应返回 null', () => {
    assert.equal(normalizeExportJob(null), null);
    assert.equal(normalizeExportJob({ status: 'running' }), null);
    assert.equal(normalizeExportJob({ id: '', status: 'running' }), null);
    assert.equal(normalizeExportJob({ id: 'job1', status: 'weird' }), null);
    const job = normalizeExportJob({
        id: 'job-1',
        status: 'running',
        filename: 'dir/out.csv',
        progress: 1.7,
        rowCount: 12.9,
        extra: 'ignored',
    });
    assert.deepEqual(job, { id: 'job-1', status: 'running', filename: 'out.csv', progress: 1, rowCount: 12 });
    const done = normalizeExportJob({ id: 'j2', status: 'succeeded', downloadUrl: 'https://x/y.csv', rowCount: -2, error: '  ' });
    assert.deepEqual(done, { id: 'j2', status: 'succeeded', downloadUrl: 'https://x/y.csv' });
    const failed = normalizeExportJob({ id: 'j3', status: 'failed', error: '后端超时' });
    assert.deepEqual(failed, { id: 'j3', status: 'failed', error: '后端超时' });
});
