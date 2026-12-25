import test from 'node:test';
import assert from 'node:assert/strict';
import { defineResourceContract } from '#b07';
import { buildContractToolDefinitions, createContractToolOrchestrator } from '#g06';

test('S31 G06 契约工具编排：定义投影、权限过滤、调用转 AI 操作桥、批量错误截断与注册表', async () => {
  const c = defineResourceContract({ name: 'orders', title: '订单', fields: [{ name: 'code', label: '单号', type: 'string', required: true }] });
  const defs = buildContractToolDefinitions([c]);
  const add = defs.find((d) => d.function.name === 'orders_add');
  assert.equal(add['x-requiresApproval'], true);
  assert.equal(add.function.parameters.type, 'object');
  const calls = [];
  const aiOps = {
    async listTools() { return [{ name: 'orders_list' }, { name: 'orders_add' }]; },
    async invoke(opts) { calls.push(opts); if (opts.toolName === 'orders_remove') throw Object.assign(new Error('no'), { code: 'AI_FORBIDDEN', status: 403 }); return { status: 'ok', toolName: opts.toolName }; },
  };
  const orch = createContractToolOrchestrator({ aiOps, contracts: [c] });
  assert.equal((await orch.listTools({ id: 'u' })).length, 2);
  assert.equal(orch.approvalRequired('orders_add'), true);
  const one = await orch.execute({ name: 'orders_add', args: { payload: { code: 'A' } }, user: { id: 'u' }, idempotencyKey: 'k1' });
  assert.equal(one.status, 'ok');
  await assert.rejects(() => orch.execute({ name: 'unknown_tool', args: {}, user: { id: 'u' } }), (e) => e.code === 'TOOL_NOT_FOUND');
  const run = await orch.runCalls({ calls: [{ name: 'orders_list', args: { payload: {} } }, { name: 'orders_remove', args: { payload: { id: '1' } } }, { name: 'orders_add', args: {} }], user: { id: 'u' } });
  assert.equal(run.length, 2);
  assert.equal(run[1].ok, false);
  assert.equal(run[1].error.code, 'AI_FORBIDDEN');
  const registry = orch.toRegistry({ user: { id: 'u' }, keyGen: (n) => `key-${n}` });
  assert.ok(registry.names().includes('orders_add'));
  await registry.execute('orders_list', { payload: {} });
  assert.ok(calls.length >= 3);
});
