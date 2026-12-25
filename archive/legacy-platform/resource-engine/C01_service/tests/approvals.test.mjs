import test from 'node:test';
import assert from 'node:assert/strict';
import { defineResourceContract } from '#b07';
import { createLocalMemorySource, createLocalOutbox } from './local-fixtures.mjs';
import { createApprovalService, createApprovalDirectory } from '../src/index.mjs';

const contract = defineResourceContract({
  name: 'orders', title: '订单',
  fields: [{ name: 'amount', label: '金额', type: 'number' }],
  approvals: [{
    name: 'large-order', title: '大额订单审批', permission: 'orders:approval:submit',
    guards: ['amountPositive'],
    levels: [
      { name: '销售主管', mode: 'any', roles: ['sales_manager'] },
      { name: '财务会签', mode: 'all', roles: ['finance'], timeoutMs: 1000, timeoutAction: 'autoReject' },
    ],
  }],
});

function memoryVersioned() {
  const raw = createLocalMemorySource({ versioned: true });
  return {
    get: (id) => raw.get(id), list: (q) => raw.list(q), save: (e, o) => raw.save(e, o), remove: (id) => raw.remove(id),
    transaction: (w) => raw.transaction(w),
  };
}

async function setup() {
  let seq = 0;
  let now = 100000;
  const clock = { now: () => now };
  const ids = { newId: () => `ap${++seq}` };
  const source = memoryVersioned();
  const outbox = createLocalOutbox({ source: createLocalMemorySource(), ids, now: () => now });
  const audits = [];
  const urges = [];
  const users = [
    { id: 'u-mgr', role: 'sales_manager', deptId: 'd-sales' },
    { id: 'u-fin1', role: 'finance', deptId: 'd-fin' },
    { id: 'u-fin2', role: 'finance', deptId: 'd-fin' },
    { id: 'u-sales', role: 'sales', deptId: 'd-sales' },
    { id: 'u-mgr2', role: 'sales_manager', deptId: 'd-sales' },
  ];
  const policy = { can: (user, permission) => user.perms.includes('*') || user.perms.includes(permission) };
  const service = createApprovalService({
    contracts: [contract], source, ids, clock, policy,
    directory: createApprovalDirectory({ users }),
    guards: { amountPositive: ({ input }) => (Number(input.amount) > 0 ? null : '金额必须大于 0') },
    audit: { record: (e) => audits.push(e) },
    outbox,
    notify: (msg) => urges.push(msg),
  });
  return {
    service, source, outbox, audits, urges, clock, setNow: (v) => { now = v; },
    admin: { id: 'u-admin', perms: ['*'] },
    applicant: { id: 'u-sales', perms: ['orders:approval:submit'] },
    mgr: { id: 'u-mgr', perms: [] }, mgr2: { id: 'u-mgr2', perms: [] },
    fin1: { id: 'u-fin1', perms: [] }, fin2: { id: 'u-fin2', perms: [] },
    outsider: { id: 'u-sales', perms: [] },
  };
}

test('S29 审批：两级（或签→会签）端到端、越权拒绝、待办中心与审计', async () => {
  const ctx = await setup();
  await assert.rejects(
    () => ctx.service.submit({ resource: 'orders', approval: 'large-order', actor: ctx.applicant, tenant: 't1', resourceId: 'o1', data: { amount: 0 } }),
    (err) => err.status === 422,
    '守卫拦截',
  );
  const row = await ctx.service.submit({ resource: 'orders', approval: 'large-order', actor: ctx.applicant, tenant: 't1', resourceId: 'o1', data: { amount: 5000 } });
  assert.equal(row.status, 'pending');
  assert.deepEqual(row.levels[0].approvers, ['u-mgr', 'u-mgr2']);
  assert.equal((await ctx.service.todos({ actor: ctx.mgr, tenant: 't1' })).length, 1, '主管有待办');
  assert.equal((await ctx.service.todos({ actor: ctx.fin1, tenant: 't1' })).length, 0, '财务尚不可审');

  await assert.rejects(
    () => ctx.service.approve({ id: row.id, actor: ctx.fin1, tenant: 't1' }),
    (err) => err.status === 403,
    '越级审批被拒',
  );
  await assert.rejects(
    () => ctx.service.approve({ id: row.id, actor: ctx.applicant, tenant: 't1' }),
    (err) => err.status === 403,
    '申请人越权审批被拒',
  );

  const afterMgr = await ctx.service.approve({ id: row.id, actor: ctx.mgr, tenant: 't1', comment: '同意' });
  assert.equal(afterMgr.currentLevel, 1, '或签一级通过进入二级');
  assert.equal(afterMgr.levels[1].status, 'pending');
  assert.equal((await ctx.service.todos({ actor: ctx.mgr, tenant: 't1' })).length, 0);
  assert.equal((await ctx.service.todos({ actor: ctx.fin1, tenant: 't1' })).length, 1);
  assert.equal((await ctx.service.todos({ actor: ctx.fin2, tenant: 't1' })).length, 1);

  const afterFin1 = await ctx.service.approve({ id: row.id, actor: ctx.fin1, tenant: 't1' });
  assert.equal(afterFin1.status, 'pending', '会签需两人都通过');
  await assert.rejects(() => ctx.service.approve({ id: row.id, actor: ctx.fin1, tenant: 't1' }), (err) => err.status === 409, '同人重复审批拒');
  const done = await ctx.service.approve({ id: row.id, actor: ctx.fin2, tenant: 't1' });
  assert.equal(done.status, 'approved');
  assert.ok(ctx.audits.some((a) => a.action === 'approval.submit'));
  assert.ok(ctx.audits.some((a) => a.action === 'approval.approve'));
  const events = await ctx.outbox.read({ since: 0, limit: 50 });
  assert.ok(events.messages.some((m) => m.event.type === 'approval.approved'));
  await assert.rejects(() => ctx.service.approve({ id: row.id, actor: ctx.fin1, tenant: 't1' }), (err) => err.status === 409);
});

test('S29 审批：转办/撤回/催办/超时/驳回/租户隔离', async () => {
  const ctx = await setup();
  const row = await ctx.service.submit({ resource: 'orders', approval: 'large-order', actor: ctx.applicant, tenant: 't1', resourceId: 'o1', data: { amount: 100 } });
  // 越权撤回 & 转办
  await assert.rejects(() => ctx.service.withdraw({ id: row.id, actor: ctx.mgr, tenant: 't1' }), (err) => err.status === 403);
  await assert.rejects(() => ctx.service.transfer({ id: row.id, actor: ctx.fin1, tenant: 't1', toUserId: 'u-mgr2' }), (err) => err.status === 403);
  // 转办给另一主管后原主管不再有权限
  const transferred = await ctx.service.transfer({ id: row.id, actor: ctx.mgr, tenant: 't1', toUserId: 'u-mgr2' });
  assert.deepEqual(transferred.levels[0].approvers, ['u-mgr2'], '转办后目标审批人取代原审批人');
  await assert.rejects(() => ctx.service.approve({ id: row.id, actor: ctx.mgr, tenant: 't1' }), (err) => err.status === 403, '转办后原审批人不可再审');

  // 催办
  const urged = await ctx.service.urge({ id: row.id, actor: ctx.applicant, tenant: 't1' });
  assert.ok(urged.urged.length >= 1);
  assert.ok(ctx.urges.length >= 1);

  // 租户隔离
  await assert.rejects(() => ctx.service.get(row.id, { tenant: 't2' }), (err) => err.status === 404);

  // 撤回
  const withdrawn = await ctx.service.withdraw({ id: row.id, actor: ctx.applicant, tenant: 't1' });
  assert.equal(withdrawn.status, 'withdrawn');
  await assert.rejects(() => ctx.service.approve({ id: row.id, actor: ctx.mgr2, tenant: 't1' }), (err) => err.status === 409);

  // 驳回流程
  const row2 = await ctx.service.submit({ resource: 'orders', approval: 'large-order', actor: ctx.applicant, tenant: 't1', resourceId: 'o2', data: { amount: 200 } });
  const rejected = await ctx.service.reject({ id: row2.id, actor: ctx.mgr2, tenant: 't1', comment: '不合规' });
  assert.equal(rejected.status, 'rejected');

  // 超时：进入二级后推进 1000ms，自动驳回
  const row3 = await ctx.service.submit({ resource: 'orders', approval: 'large-order', actor: ctx.applicant, tenant: 't1', resourceId: 'o3', data: { amount: 300 } });
  await ctx.service.approve({ id: row3.id, actor: ctx.mgr, tenant: 't1' });
  ctx.setNow(102000);
  const swept = await ctx.service.sweepTimeouts({ tenant: 't1' });
  assert.equal(swept.length, 1);
  assert.equal(swept[0].status, 'rejected');
  assert.ok(swept[0].history.some((h) => h.action === 'timeout'));
});
