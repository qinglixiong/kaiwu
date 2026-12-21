import test from 'node:test';
import assert from 'node:assert/strict';
import { perfEntries, perfSummary, recordPerf, resetPerf } from './perf.mjs';
test('perf：按分段聚合次数、总耗时、最大耗时与最慢标识', () => {
    resetPerf();
    recordPerf({ name: 'rpc', detail: 'me', ms: 120.4 });
    recordPerf({ name: 'rpc', detail: 'rpc', ms: 80 });
    recordPerf({ name: 'page', detail: '/accounts', ms: 42 });
    const summary = perfSummary();
    const rpc = summary.find((row) => row.name === 'rpc');
    assert.ok(rpc);
    assert.equal(rpc.count, 2);
    assert.equal(rpc.totalMs, 200.4);
    assert.equal(rpc.maxMs, 120.4);
    assert.equal(rpc.slowestDetail, 'me');
    assert.equal(perfEntries().length, 3);
});
test('perf：采样上限裁剪最旧记录', () => {
    resetPerf();
    for (let i = 0; i < 205; i++)
        recordPerf({ name: 'x', ms: i, detail: String(i) });
    const entries = perfEntries();
    assert.equal(entries.length, 200);
    assert.equal(entries[0].detail, '5');
    resetPerf();
});
