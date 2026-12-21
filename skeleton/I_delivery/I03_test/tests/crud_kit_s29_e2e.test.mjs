import test from 'node:test';
import assert from 'node:assert/strict';
import { defineResourceContract } from '#b07';
import { contractSuitePlan, isV2Contract } from '#i02';
import { createMemoryDataSource, createOutboxStore } from '#e04';
import { createMemoryBus, createMemoryCursorStore } from '#f01';
import { createMemoryAuth, buildSessionCookie } from '#f04';
import { createNotificationService } from '#f06';
import { createAuthPolicy } from '#c05';
import { createUseCaseRuntime, createApprovalService, createApprovalDirectory } from '#c01';
import { createConnectorRegistry, createAutomationEngine, createOutboxWorker } from '#c05';

const order = defineResourceContract({
  name: 'orders', title: '订单', timestamps: true, audit: true,
  fields: [
    { name: 'customerId', label: '客户', type: 'string', required: true },
    { name: 'amount', label: '金额', type: 'number', required: true },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'submitted', 'paid', 'cancelled'], default: 'draft' },
  ],
  useCases: [
    { name: 'createOrderWithItems', title: '主从下单', permission: 'orders:add' },
    { name: 'payOrder', title: '收款', permission: 'orders:pay' },
  ],
  automations: [{
    name: 'paid-todo', event: 'orders.pay', when: { field: 'amount', op: 'gt', value: 100 },
    actions: [
      { type: 'notify', channel: 'memory', template: 'paid', to: '{{id}}' },
      { type: 'inbox', kind: 'todo', to: 'finance', title: '跟进订单 {{id}}' },
    ],
  }],
  approvals: [{
    name: 'large-order', title: '大额订单审批', permission: 'orders:approval:submit',
    levels: [
      { name: '销售主管', mode: 'any', roles: ['sales_manager'] },
      { name: '财务会签', mode: 'all', roles: ['finance'] },
    ],
  }],
});
const item = defineResourceContract({
  name: 'order-items', title: '订单明细',
  fields: [
    { name: 'orderId', label: '订单', type: 'string', required: true },
    { name: 'sku', label: 'SKU', type: 'string', required: true },
    { name: 'qty', label: '数量', type: 'integer', required: true, min: 1 },
  ],
});
const inventory = defineResourceContract({
  name: 'inventory', title: '库存',
  fields: [{ name: 'sku', label: 'SKU', type: 'string', required: true, unique: true }, { name: 'stock', label: '库存', type: 'integer', required: true, min: 0 }],
});

test('S29 I03 验收：生成计划投影 S29 声明；用例/outbox/自动化/两级审批全链回归', async () => {
  assert.equal(isV2Contract(order), true);
  const plan = contractSuitePlan([order])[0];
  assert.deepEqual(plan.useCases.map((u) => u.name), ['createOrderWithItems', 'payOrder']);
  assert.equal(plan.automations[0].event, 'orders.pay');
  assert.equal(plan.approvals[0].levels, 2);

  const auth = createMemoryAuth({
    rolePermissions: {
      admin: ['*'],
      sales: ['orders:add', 'orders:pay', 'orders:approval:submit'],
      sales_manager: [], finance: [],
    },
    passwordIterations: 20,
  });
  await auth.initAdmin('admin', '123456');
  const adminCookie = buildSessionCookie((await auth.login('admin', '123456')).token);
  for (const [account, role] of [['sales', 'sales'], ['mgr', 'sales_manager'], ['fin1', 'finance'], ['fin2', 'finance']]) {
    await auth.createUser(adminCookie, { account, password: '123456', name: account });
    const id = (await auth.listUsers(adminCookie)).find((u) => u.account === account).id;
    await auth.accountControl.setUserRole(adminCookie, id, role);
  }
  const users = await auth.listUsers(adminCookie);
  const idOf = Object.fromEntries(users.map((u) => [u.account, u.id]));
  const policy = createAuthPolicy({ authService: auth });
  const seqIds = (() => { let n = 0; return { newId: () => `s${++n}` }; })();
  const now = () => 2000000000000;
  const sources = {
    orders: createMemoryDataSource({ versioned: true }),
    'order-items': createMemoryDataSource({ versioned: true }),
    inventory: createMemoryDataSource({ versioned: true }),
  };
  await sources.inventory.save({ id: 'inv1', sku: 'SKU-A', stock: 5 });
  const outbox = createOutboxStore({ source: createMemoryDataSource(), ids: seqIds, now });
  const audits = [];
  const runtime = createUseCaseRuntime({
    contracts: [order, item, inventory], sources,
    handlers: {
      async createOrderWithItems(ctx) {
        const orderRow = await ctx.addRow('orders', { customerId: ctx.payload.customerId, amount: ctx.payload.amount });
        for (const it of ctx.payload.items) {
          const stock = (await ctx.list('inventory', { filters: [{ field: 'sku', op: 'eq', value: it.sku }] })).rows[0];
          if (!stock || stock.stock < it.qty) throw Object.assign(new Error(`库存不足：${it.sku}`), { status: 422 });
          await ctx.addRow('order-items', { orderId: orderRow.id, sku: it.sku, qty: it.qty });
          await ctx.updateRow('inventory', stock.id, { stock: stock.stock - it.qty }, { action: 'deduct' });
        }
        return { order: orderRow };
      },
      async payOrder(ctx) {
        const cur = await ctx.get('orders', ctx.payload.orderId);
        return { order: await ctx.updateRow('orders', cur.id, { status: 'paid' }, { action: 'pay', expectVersion: cur.version }) };
      },
    },
    outbox, ids: seqIds, clock: { now }, policy, audit: { record: (e) => audits.push(e) },
  });
  const admin = { id: idOf.admin, perms: ['*'] };
  // 回滚负例
  await assert.rejects(() => runtime.run({ useCase: 'createOrderWithItems', actor: admin, tenant: 't1', payload: { customerId: 'c1', amount: 50, items: [{ sku: 'SKU-A', qty: 9 }] } }), /库存不足/);
  assert.equal((await sources.orders.list({})).rows.length, 0);
  assert.equal((await sources.inventory.get('inv1')).stock, 5);
  assert.equal((await outbox.list()).length, 0);
  // 正常 + 幂等
  const payload = { customerId: 'c1', amount: 150, items: [{ sku: 'SKU-A', qty: 2 }] };
  const created = await runtime.run({ useCase: 'createOrderWithItems', actor: admin, tenant: 't1', idempotencyKey: 'k1', payload });
  const again = await runtime.run({ useCase: 'createOrderWithItems', actor: admin, tenant: 't1', idempotencyKey: 'k1', payload });
  assert.equal(again.order.id, created.order.id);
  assert.equal((await sources.inventory.get('inv1')).stock, 3);

  // outbox relay → worker 幂等消费 → 自动化通知/待办
  const notifications = [];
  const notificationService = createNotificationService({ channels: { memory: { send: async (m) => { notifications.push(m); } } }, now });
  notificationService.registerTemplate('paid', { subject: '订单 {{id}} 已收款', text: '金额 {{amount}}' });
  const inboxSource = createMemoryDataSource();
  const engine = createAutomationEngine({
    contracts: [order], source: createMemoryDataSource(), ids: seqIds, clock: { now },
    connectors: createConnectorRegistry(), notificationService, inboxSource, audit: { record: () => {} },
  });
  const seen = new Set();
  const seenStore = { async has(k) { return seen.has(k); }, async mark(k) { seen.add(k); } };
  const bus = createMemoryBus();
  const cursorStore = createMemoryCursorStore();
  const worker = createOutboxWorker({
    outbox, bus, cursorStore, seenStore, group: 'i03',
    handler: async (event) => { if (event.type === 'orders.pay') await engine.handleEvent(event); },
  });
  await runtime.run({ useCase: 'payOrder', actor: admin, tenant: 't1', payload: { orderId: created.order.id } });
  await worker.pump();
  await engine.runOnce({ now: now() });
  await worker.pump();
  await engine.runOnce({ now: now() });
  assert.equal(notifications.length, 1);
  assert.equal((await inboxSource.list({})).rows.length, 1);
  assert.equal((await inboxSource.list({})).rows[0].kind, 'todo');

  // 两级审批（销售或签 → 财务会签）
  const approvalService = createApprovalService({
    contracts: [order], source: createMemoryDataSource({ versioned: true }), ids: seqIds, clock: { now }, policy,
    directory: createApprovalDirectory({ users: users.map((u) => ({ id: u.id, role: u.role })) }),
    audit: { record: (e) => audits.push(e) }, outbox,
  });
  const ap = await approvalService.submit({ resource: 'orders', approval: 'large-order', actor: { id: idOf.sales, perms: [] }, tenant: 't1', resourceId: created.order.id, data: { amount: 150 } });
  await assert.rejects(() => approvalService.approve({ id: ap.id, actor: { id: idOf.fin1, perms: [] }, tenant: 't1' }), (e) => e.status === 403);
  await approvalService.approve({ id: ap.id, actor: { id: idOf.mgr, perms: [] }, tenant: 't1' });
  await approvalService.approve({ id: ap.id, actor: { id: idOf.fin1, perms: [] }, tenant: 't1' });
  const waiting = await approvalService.get(ap.id, { tenant: 't1' });
  assert.equal(waiting.status, 'pending');
  await approvalService.approve({ id: ap.id, actor: { id: idOf.fin2, perms: [] }, tenant: 't1' });
  assert.equal((await approvalService.get(ap.id, { tenant: 't1' })).status, 'approved');
  assert.ok(audits.some((a) => a.action === 'approval.submit'));
  assert.ok(audits.some((a) => a.action === 'approval.approve'));
  assert.ok((await outbox.list()).some((r) => r.event.type === 'approval.approved'));
});
