import test from 'node:test';
import assert from 'node:assert/strict';
import { defineResourceContract } from '#b07';
import { buildContractEvalCases, runToolEval, replayToolEval, evalDigest } from '#g08';

test('S31 G08 AI 工具评测：契约用例派生、权限/审批/幂等/删除/schema 断言、基线与重放确定性', async () => {
  const order = defineResourceContract({ name: 'orders', title: '订单', fields: [{ name: 'code', label: '单号', type: 'string', required: true }] });
  const dataset = buildContractEvalCases([order]);
  assert.ok(dataset.some((d) => d.category === 'approval') && dataset.some((d) => d.category === 'mcp'));
  const calls = []; const approvals = new Set();
  const aiOps = {
    async invoke(opts) {
      calls.push(opts);
      if (opts.toolName === 'orders_list') return { status: 'ok' };
      if (opts.toolName === 'orders_add') {
        if (opts.dryRun) return { status: 'dry_run' };
        if (!opts.idempotencyKey) throw Object.assign(new Error('need key'), { code: 'AI_IDEMPOTENCY_REQUIRED' });
        const ap = `ap-${opts.input.payload.__eval}`;
        if (!opts.approvalId) { approvals.add(ap); return { status: 'pending_approval', approvalId: ap }; }
        return { status: 'ok' };
      }
      if (opts.toolName === 'orders_remove') throw Object.assign(new Error('disabled'), { code: 'AI_DELETE_DISABLED' });
      throw new Error('unknown');
    },
  };
  const user = { id: 'u', perms: ['*'] };
  const report = await runToolEval({ dataset, aiOps, user, threshold: 1 });
  assert.equal(report.total, dataset.length);
  assert.equal(report.passRate, 1, JSON.stringify(report.failures));
  assert.ok(report.digest.startsWith('ev-'));
  assert.ok(calls.length >= dataset.length - 1); // mcp.schemaOps 由适配器直接判权
  const baseline = { meanScore: report.meanScore, passRate: report.passRate };
  const again = await runToolEval({ dataset, aiOps, user, baseline, threshold: 1 });
  assert.equal(again.regressionPass, true);
  assert.equal(again.digest, report.digest);
  const replay = await replayToolEval({ report, aiOps, user });
  assert.equal(replay.deterministic, true);
  assert.equal(replay.digestBefore, evalDigest(report));
  // 失败样本也能形成报告
  const bad = await runToolEval({ dataset: [{ id: 'x', tool: 'orders_list', input: {}, expected: { status: 'nope' } }], aiOps, user, threshold: 1 });
  assert.equal(bad.passRate, 0);
  assert.equal(bad.failures.length, 1);
});
