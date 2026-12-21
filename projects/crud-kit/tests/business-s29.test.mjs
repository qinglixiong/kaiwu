import test from 'node:test';
import assert from 'node:assert/strict';
import { createBusinessExample, headersFor } from '../shared/business.mjs';

test('S29 业务闭环：主从下单回滚/幂等/Outbox 自动化/两级审批端到端', async () => {
  const example = await createBusinessExample();
  const { s29, sources, app, tokens, eventStore } = example;
  const admin = s29.adminActor;
  const stockOf = async (sku) => (await sources.inventory.list({})).rows.find((r) => r.sku === sku);
  const counts = async () => ({
    orders: (await sources.orders.list({})).rows.length,
    items: (await sources['order-items'].list({})).rows.length,
    stock: (await stockOf('CU-BV25')).stock,
    outbox: (await s29.outbox.list()).length,
  });
  const before = await counts();
  assert.equal(before.stock, 10);

  // 1) 库存不足：订单/明细/库存/审计/事件整体回滚
  const auditsBefore = (await sources['audit-logs'].list({})).rows.length;
  await assert.rejects(
    () => s29.useCases.run({
      useCase: 'createOrderWithItems', actor: admin, tenant: 't1', idempotencyKey: 'fail-order',
      payload: { customerId: example.seedCustomer.id, items: [{ sku: 'CU-BV25', qty: 4, price: 100 }, { sku: 'NO-SUCH', qty: 1, price: 1 }] },
    }),
    (e) => e.code === 'INSUFFICIENT_STOCK' || /库存不足/.test(e.message),
  );
  assert.deepEqual(await counts(), before, '失败整体回滚：无订单/明细/扣库存/事件');
  assert.equal((await sources['audit-logs'].list({})).rows.length, auditsBefore, '审计也回滚');

  // 2) 主从创建 + 幂等重复提交
  const payload = { customerId: example.seedCustomer.id, items: [{ sku: 'CU-BV25', qty: 4, price: 1500 }], remark: 'S29 大单' };
  const created = await s29.useCases.run({ useCase: 'createOrderWithItems', actor: admin, tenant: 't1', idempotencyKey: 'order-1', payload });
  assert.equal(created.order.amount, 6000);
  assert.equal(created.items.length, 1);
  const afterCreate = await counts();
  assert.equal(afterCreate.orders, before.orders + 1);
  assert.equal(afterCreate.items, 1);
  assert.equal(afterCreate.stock, 6);
  assert.equal(afterCreate.outbox, before.outbox + 3, '订单+明细+库存各一条 outbox 事件');
  const replay = await s29.useCases.run({ useCase: 'createOrderWithItems', actor: admin, tenant: 't1', idempotencyKey: 'order-1', payload });
  assert.equal(replay.order.id, created.order.id);
  assert.deepEqual(await counts(), afterCreate, '幂等重复提交不新增数据与事件');

  // 3) 提交订单（既有状态机）→ 用例收款写状态与 outbox 同事务
  const submitted = await app.handle({
    action: 'api/orders/submit', ...headersFor(tokens.admin),
    body: { id: created.order.id },
  });
  assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
  const paid = await s29.useCases.run({
    useCase: 'payOrder', actor: admin, tenant: 't1', idempotencyKey: 'pay-1',
    payload: { orderId: created.order.id, version: submitted.body.version },
  });
  assert.equal(paid.order.status, 'paid');
  const outboxAfterPay = await s29.outbox.list();
  assert.equal(outboxAfterPay[outboxAfterPay.length - 1].event.type, 'orders.pay');
  assert.ok(outboxAfterPay.every((r, i) => i === 0 || r.position > outboxAfterPay[i - 1].position), 'outbox 按聚合严格保序');

  // 4) Outbox relay → 幂等消费 → 声明式自动化（通知/待办/Webhook 连接器）
  const pumped = await s29.pumpOutbox();
  assert.equal(pumped.relayed.published, afterCreate.outbox + 1);
  assert.equal(pumped.processed, afterCreate.outbox + 1);
  const auto = await s29.runAutomations();
  assert.equal(auto.count, 1);
  const runs = await s29.automationEngine.listRuns();
  assert.equal(runs.length, 1);
  assert.equal(runs[0].status, 'completed');
  assert.deepEqual(runs[0].steps.map((s) => s.type), ['notify', 'inbox', 'webhook']);
  assert.equal(s29.notificationsSent.length, 1);
  assert.match(s29.notificationsSent[0].subject, new RegExp(created.order.id));
  const inboxRows = (await sources['inbox-messages'].list({})).rows;
  assert.equal(inboxRows.length, 1);
  assert.equal(inboxRows[0].kind, 'todo');
  assert.equal(s29.webhookDeliveries.length, 1);
  assert.equal(s29.webhookDeliveries[0].payload.orderId, created.order.id);
  assert.equal(s29.webhookDeliveries[0].payload.amount, '6000');
  // 重复 pump 不重复生效
  await s29.pumpOutbox();
  await s29.runAutomations();
  assert.equal(s29.notificationsSent.length, 1);
  assert.equal(s29.webhookDeliveries.length, 1);
  assert.equal((await sources['inbox-messages'].list({})).rows.length, 1);
  assert.ok(eventStore.readAll({ limit: 100 }).events.some((e) => e.type === 'orders.pay'), '事件已由 outbox 投递并落 E06');

  // 5) 取消回补库存（第二个小单）
  const small = await s29.useCases.run({
    useCase: 'createOrderWithItems', actor: admin, tenant: 't1', payload: { customerId: example.seedCustomer.id, items: [{ sku: 'CU-BV25', qty: 1, price: 100 }] },
  });
  assert.equal((await stockOf('CU-BV25')).stock, 5);
  const cancelled = await s29.useCases.run({
    useCase: 'cancelOrderWithStock', actor: admin, tenant: 't1', payload: { orderId: small.order.id, version: small.order.version },
  });
  assert.equal(cancelled.order.status, 'cancelled');
  assert.equal(cancelled.restored, 1);
  assert.equal((await stockOf('CU-BV25')).stock, 6);

  // 6) 两级审批：销售或签 → 复核会签；越权审批拒绝
  const approval = await s29.approvals.submit({
    resource: 'orders', approval: 'large-order', actor: s29.salesActor, tenant: 't1',
    resourceId: created.order.id, data: { orderId: created.order.id, amount: 6000 },
  });
  assert.equal(approval.status, 'pending');
  assert.equal(approval.currentLevel, 0);
  await assert.rejects(() => s29.approvals.approve({ id: approval.id, actor: s29.adminActor, tenant: 't1' }), (e) => e.status === 403, '非当前审批人越权拒绝');
  const salesTodos = await s29.approvals.todos({ actor: s29.salesActor, tenant: 't1' });
  assert.equal(salesTodos.length, 1);
  const level1 = await s29.approvals.approve({ id: approval.id, actor: s29.salesActor, tenant: 't1', comment: '同意' });
  assert.equal(level1.currentLevel, 1);
  await assert.rejects(() => s29.approvals.approve({ id: approval.id, actor: s29.salesActor, tenant: 't1' }), (e) => e.status === 403, '已过级仍不能越级审批');
  for (const actor of [s29.viewerActor, s29.review1Actor, s29.review2Actor]) {
    await s29.approvals.approve({ id: approval.id, actor, tenant: 't1' });
  }
  const done = await s29.approvals.get(approval.id, { tenant: 't1' });
  assert.equal(done.status, 'approved');
  assert.ok(done.history.filter((h) => h.action === 'approve').length >= 4);
  const auditRows = (await sources['audit-logs'].list({})).rows;
  assert.ok(auditRows.some((a) => a.action === 'approval.submit'));
  assert.ok(auditRows.some((a) => a.action === 'approval.approve'));
  const events = (await s29.outbox.list()).map((r) => r.event.type);
  assert.ok(events.includes('approval.submitted'));
  assert.ok(events.includes('approval.approved'));
});
