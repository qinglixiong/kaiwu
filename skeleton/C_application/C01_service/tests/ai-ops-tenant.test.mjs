import test from 'node:test';
import assert from 'node:assert/strict';
import { defineResourceContract } from '#b07';
import { createAiOperations, AiOperationError, createTenantOperations, TenantOpsError } from '../src/index.mjs';

// 契约工作流需要 status 字段
const order = defineResourceContract({
  name: 'orders', title: '订单',
  fields: [
    { name: 'code', label: '单号', type: 'string', required: true, unique: true },
    { name: 'amount', label: '金额', type: 'number', required: true, sensitive: true },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'paid'], default: 'draft' },
  ],
  workflow: { stateField: 'status', actions: { pay: { from: ['draft'], to: 'paid', title: '收款', permission: 'orders:pay' } } },
});

function setup() {
  const calls = []; const audits = []; const comps = [];
  const ops = createAiOperations({
    contracts: [order],
    clock: { now: () => 5000 },
    audit: { async record(e) { audits.push(e); } },
    executor: async ({ tool, payload }) => { calls.push({ tool: tool.name, payload }); return { id: 'o1', ...payload }; },
    compensationQueue: { async enqueue(task) { const t = { id: `c${comps.length + 1}`, ...task }; comps.push(t); return t; } },
  });
  return { ops, calls, audits, comps };
}
const admin = { id: 'admin', perms: ['*'] };
const writer = { id: 'writer', perms: ['orders:list', 'orders:add', 'orders:pay'] };
const approver = { id: 'approver', perms: ['ai:approve'] };

test('S31 C01 AI 操作：写动作强制审批/幂等/dry-run 差异/审计无明文/补偿任务', async () => {
  const { ops, calls, audits, comps } = setup();
  assert.throws(() => createAiOperations({ contracts: [order], executor: async () => ({}), tools: [{ name: 'unsafe_write', verb: 'update', isWrite: true, requiresApproval: false }] }), (e) => e.code === 'AI_WRITE_APPROVAL_REQUIRED');
  const names = (await ops.listTools({ user: writer })).map((t) => t.name);
  for (const n of ['orders_add', 'orders_list', 'orders_info', 'orders_page', 'orders_export', 'orders_pay']) assert.ok(names.includes(n), n);
  assert.ok(!names.includes('orders_update') && !names.includes('orders_remove'));
  await assert.rejects(() => ops.listTools({ user: { id: '' } }), (e) => e.code === 'UNAUTHORIZED');
  await assert.rejects(() => ops.invoke({ toolName: 'orders_add', user: { id: 'u2', perms: [] }, input: { payload: { code: 'A' } }, idempotencyKey: 'k0' }), (e) => e.code === 'AI_FORBIDDEN');
  // dry-run 不执行、不要求幂等
  const dry = await ops.invoke({ toolName: 'orders_add', user: writer, input: { payload: { code: 'A', amount: 1 } }, dryRun: true });
  assert.equal(dry.status, 'dry_run');
  assert.equal(dry.wouldWrite, true);
  assert.equal(calls.length, 0);
  // 写动作必须幂等键
  await assert.rejects(() => ops.invoke({ toolName: 'orders_add', user: writer, input: { payload: { code: 'A', amount: 1 } } }), (e) => e.code === 'AI_IDEMPOTENCY_REQUIRED');
  // 首次调用进入待审批
  const pending = await ops.invoke({ toolName: 'orders_add', user: writer, input: { payload: { code: 'A', amount: 1 } }, idempotencyKey: 'k1' });
  assert.equal(pending.status, 'pending_approval');
  assert.equal(calls.length, 0);
  // 自批拒绝
  await assert.rejects(() => ops.approve({ approvalId: pending.approvalId, approver: { id: 'writer', perms: ['*'] } }), (e) => e.code === 'AI_SELF_APPROVAL_FORBIDDEN');
  await assert.rejects(() => ops.approve({ approvalId: pending.approvalId, approver: { id: 'nobody', perms: [] } }), (e) => e.code === 'AI_APPROVAL_FORBIDDEN');
  const approved = await ops.approve({ approvalId: pending.approvalId, approver });
  assert.equal(approved.status, 'approved');
  // 审批单绑定工具和参数哈希：换参数拒绝
  await assert.rejects(() => ops.invoke({ toolName: 'orders_add', user: writer, input: { payload: { code: 'B', amount: 1 } }, idempotencyKey: 'k2', approvalId: pending.approvalId }), (e) => e.code === 'AI_APPROVAL_INVALID');
  // 正确参数执行
  const done = await ops.invoke({ toolName: 'orders_add', user: writer, input: { payload: { code: 'A', amount: 1 } }, idempotencyKey: 'k1', approvalId: pending.approvalId });
  assert.equal(done.status, 'ok');
  assert.equal(done.result.code, 'A');
  assert.equal(done.rollback.mode, 'compensation');
  assert.equal(comps.length, 1);
  assert.equal(calls.length, 1);
  // 幂等重放不重复执行
  const replay = await ops.invoke({ toolName: 'orders_add', user: writer, input: { payload: { code: 'A', amount: 1 } }, idempotencyKey: 'k1', approvalId: pending.approvalId });
  assert.equal(replay.idempotentReplay, true);
  assert.equal(calls.length, 1);
  await assert.rejects(() => ops.invoke({ toolName: 'orders_add', user: writer, input: { payload: { code: 'Z', amount: 99 } }, idempotencyKey: 'k1' }), (e) => e.code === 'AI_IDEMPOTENCY_CONFLICT');
  // 工作流动作权限
  assert.ok(ops.tools().some((t) => t.name === 'orders_pay'));
  assert.ok(audits.some((a) => a.action === 'approval_requested') && audits.some((a) => a.action === 'invoke' && a.resultStatus === 'ok'));
  assert.ok(!JSON.stringify(audits).includes('"amount":1'));
  // 非写动作直接执行
  const list = await ops.invoke({ toolName: 'orders_list', user: writer, input: { payload: {} } });
  assert.equal(list.status, 'ok');
  assert.equal(list.rollback, undefined);
});

test('S31 C01 跨租户运营台：仅平台管理员、套餐/开关/用量/审计导出', async () => {
  const entries = [{ tenantId: 't1', action: 'x', actorId: 'a', phone: '13800001111', ok: true }, { tenantId: 't2', action: 'y', actorId: 'b', ok: true }];
  const audit = { entries, async record(e) { entries.push(e); } };
  const ops = createTenantOperations({ tenants: [{ id: 't1', name: '租户一', plan: 'free' }, { id: 't2', name: '租户二', plan: 'pro' }], audit, quotaManager: { used: (t, k) => (t === 't1' && k === 'rows' ? 12 : 0) } });
  const platformAdmin = { id: 'p1', perms: ['platform:admin'] };
  const tenantAdmin = { id: 'a1', perms: ['*'] };
  await assert.rejects(() => ops.listTenants({ user: tenantAdmin }), (e) => e instanceof TenantOpsError && e.code === 'TENANT_OPS_FORBIDDEN');
  await assert.rejects(() => ops.listTenants({ user: null }), (e) => e.code === 'UNAUTHORIZED');
  const list = await ops.listTenants({ user: platformAdmin });
  assert.equal(list.length, 2);
  assert.equal(list[0].quotas.maxRows, 5000);
  const plan = await ops.setPlan({ user: platformAdmin, tenantId: 't1', plan: 'enterprise' });
  assert.equal(plan.quotas.maxRows, 1000000);
  const flag = await ops.setFeatureFlag({ user: platformAdmin, tenantId: 't1', key: 'newUi', value: true });
  assert.equal(flag.value, true);
  assert.equal((await ops.evaluateFlag({ user: platformAdmin, tenantId: 't1', key: 'newUi' })).value, true);
  assert.equal((await ops.evaluateFlag({ user: platformAdmin, tenantId: 't2', key: 'newUi' })).value, false);
  const usage = await ops.getUsage({ user: platformAdmin, tenantId: 't1' });
  assert.equal(usage.usage.rows, 12);
  const exported = await ops.exportAudit({ user: platformAdmin, tenantId: 't1' });
  assert.equal(exported.format, 'csv');
  assert.ok(!exported.csv.includes('13800001111'));
  assert.ok(exported.csv.includes('tenantId'));
  await assert.rejects(() => ops.setTenantStatus({ user: platformAdmin, tenantId: 't1', status: 'bad' }), (e) => e.code === 'TENANT_STATUS_INVALID');
  assert.equal((await ops.setTenantStatus({ user: platformAdmin, tenantId: 't1', status: 'suspended' })).status, 'suspended');
});
