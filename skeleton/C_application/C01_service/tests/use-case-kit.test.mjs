import test from 'node:test';
import assert from 'node:assert/strict';
import { defineResourceContract } from '#b07';
import { createLocalMemorySource, createLocalOutbox } from './local-fixtures.mjs';
import { createUseCaseRuntime } from '../src/index.mjs';

function memorySource(fields) {
  const raw = createLocalMemorySource({ versioned: true });
  return {
    fields,
    get: (id) => raw.get(id),
    list: (q) => raw.list(q),
    save: (e, o) => raw.save(e, o),
    remove: (id) => raw.remove(id),
    transaction: (work) => raw.transaction(work),
  };
}

const orderContract = defineResourceContract({
  name: 'orders', title: '订单', timestamps: true, audit: true,
  fields: [
    { name: 'customerId', label: '客户', type: 'string', required: true },
    { name: 'amount', label: '金额', type: 'number', required: true },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'paid', 'cancelled'], default: 'draft' },
  ],
  useCases: [
    { name: 'createOrderWithItems', title: '主从创建订单', permission: 'orders:create' },
    { name: 'cancelOrderWithStock', title: '取消订单回补库存', permission: 'orders:cancel' },
    { name: 'changeAmount', title: '改金额（乐观锁）', permission: 'orders:update' },
  ],
});
const itemContract = defineResourceContract({
  name: 'order-items', title: '订单明细', timestamps: true, audit: true,
  fields: [
    { name: 'orderId', label: '订单', type: 'string', required: true },
    { name: 'sku', label: 'SKU', type: 'string', required: true },
    { name: 'qty', label: '数量', type: 'integer', required: true, min: 1 },
    { name: 'price', label: '单价', type: 'number', required: true },
  ],
});
const inventoryContract = defineResourceContract({
  name: 'inventory', title: '库存', timestamps: true, audit: true,
  fields: [
    { name: 'sku', label: 'SKU', type: 'string', required: true, unique: true },
    { name: 'stock', label: '库存', type: 'integer', required: true, min: 0 },
  ],
});

async function setup(handlers = null) {
  const contracts = [orderContract, itemContract, inventoryContract];
  const sources = {
    orders: memorySource(['id', 'customerId', 'amount', 'status', 'tenantId', 'version', 'createdAt', 'updatedAt']),
    'order-items': memorySource(['id', 'orderId', 'sku', 'qty', 'price', 'tenantId', 'version', 'createdAt', 'updatedAt']),
    inventory: memorySource(['id', 'sku', 'stock', 'tenantId', 'version', 'createdAt', 'updatedAt']),
    audits: memorySource(['id', 'resource', 'action', 'id2', 'user', 'tenant', 'before', 'after']),
  };
  sources.audits.save = async (row) => { const { id2, ...rest } = row; return sources.audits.saveRaw ? null : undefined; };
  // 简单审计存储：直接用 memorySource 原语保存
  const auditRaw = createLocalMemorySource();
  sources.audits = {
    fields: ['id', 'resource'],
    get: (id) => auditRaw.get(id), list: (q) => auditRaw.list(q),
    save: (e, o) => auditRaw.save(e, o), remove: (id) => auditRaw.remove(id),
    transaction: (w) => auditRaw.transaction(w),
  };
  let seq = 0;
  const ids = { newId: () => `id${++seq}` };
  const outboxSource = createLocalMemorySource();
  const outbox = createLocalOutbox({ source: outboxSource, ids, now: () => 1700000000000 + seq });
  const audit = {
    async record(entry) {
      await sources.audits.save({ id: `a${++seq}`, ...entry });
    },
  };
  const customHandlers = handlers ?? {
    async createOrderWithItems(ctx) {
      const { customerId, items } = ctx.payload;
      const order = await ctx.addRow('orders', { customerId, amount: items.reduce((s, it) => s + it.qty * it.price, 0) });
      const created = [];
      for (const it of items) {
        created.push(await ctx.addRow('order-items', { orderId: order.id, sku: it.sku, qty: it.qty, price: it.price }));
        const stockRows = (await ctx.list('inventory', { filters: [{ field: 'sku', op: 'eq', value: it.sku }] })).rows;
        const stock = stockRows[0];
        if (!stock || stock.stock < it.qty) throw new Error(`库存不足：${it.sku}`);
        await ctx.updateRow('inventory', stock.id, { stock: stock.stock - it.qty });
      }
      return { order, items: created };
    },
    async cancelOrderWithStock(ctx) {
      const { orderId, version } = ctx.payload;
      const order = await ctx.get('orders', orderId);
      const items = (await ctx.list('order-items', { filters: [{ field: 'orderId', op: 'eq', value: orderId }] })).rows;
      const updated = await ctx.updateRow('orders', orderId, { status: 'cancelled' }, { expectVersion: version, action: 'cancel' });
      for (const it of items) {
        const stock = (await ctx.list('inventory', { filters: [{ field: 'sku', op: 'eq', value: it.sku }] })).rows[0];
        await ctx.updateRow('inventory', stock.id, { stock: stock.stock + it.qty }, { action: 'restock' });
      }
      await ctx.emit('orders.stock-restored', { orderId, count: items.length }, { key: `orders:${orderId}` });
      return { order: updated, restored: items.length };
    },
    async changeAmount(ctx) {
      return ctx.updateRow('orders', ctx.payload.orderId, { amount: ctx.payload.amount }, { expectVersion: ctx.payload.version });
    },
  };
  const runtime = createUseCaseRuntime({
    contracts, sources, handlers: customHandlers, outbox, ids,
    clock: { now: () => 1700000000000 + seq },
    policy: { can: (user, permission) => user.perms.includes('*') || user.perms.includes(permission) },
    guards: {}, audit,
  });
  const admin = { id: 'u-admin', perms: ['*'] };
  const sales = { id: 'u-sales', perms: ['orders:create'] };
  // 种子：SKU-A 库存 10，SKU-B 库存 1
  await sources.inventory.save({ id: 'inv-a', sku: 'SKU-A', stock: 10, tenantId: 't1', version: 1 });
  await sources.inventory.save({ id: 'inv-b', sku: 'SKU-B', stock: 1, tenantId: 't1', version: 1 });
  return { runtime, sources, outbox, outboxSource, admin, sales };
}

test('S29 C01 用例：主从创建遇库存不足，订单/明细/库存/审计/Outbox 全部回滚', async () => {
  const { runtime, sources, outbox, admin } = await setup();
  await assert.rejects(
    () => runtime.run({ useCase: 'createOrderWithItems', actor: admin, tenant: 't1', payload: { customerId: 'c1', items: [{ sku: 'SKU-A', qty: 2, price: 10 }, { sku: 'SKU-B', qty: 2, price: 5 }] } }),
    /库存不足/,
  );
  assert.equal((await sources.orders.list({})).rows.length, 0, '订单回滚');
  assert.equal((await sources['order-items'].list({})).rows.length, 0, '明细回滚');
  assert.equal((await sources.inventory.get('inv-a')).stock, 10, '库存回滚');
  assert.equal((await sources.audits.list({})).rows.length, 0, '审计回滚');
  assert.equal((await outbox.read({ since: 0, limit: 50 })).messages.length, 0, '回滚不发事件');

  // 重复提交返回同一结果：同幂等键只落一套数据与事件
  const payload = { customerId: 'c1', items: [{ sku: 'SKU-A', qty: 3, price: 10 }] };
  const first = await runtime.run({ useCase: 'createOrderWithItems', actor: admin, tenant: 't1', payload, idempotencyKey: 'submit-1' });
  const again = await runtime.run({ useCase: 'createOrderWithItems', actor: admin, tenant: 't1', payload, idempotencyKey: 'submit-1' });
  assert.deepEqual(again, first, '幂等重复提交返回同一结果');
  assert.equal((await sources.orders.list({})).rows.length, 1);
  assert.equal((await sources['order-items'].list({})).rows.length, 1);
  assert.equal((await sources.inventory.get('inv-a')).stock, 7);
  const out1 = await outbox.read({ since: 0, limit: 50 });
  assert.equal(out1.messages.length, 3, '订单+明细+库存各一条 outbox 事件');
  assert.deepEqual(out1.messages.map((m) => m.event.type), ['orders.add', 'order-items.add', 'inventory.update']);
  await assert.rejects(
    () => runtime.run({ useCase: 'createOrderWithItems', actor: admin, tenant: 't1', payload: { customerId: 'c2', items: [] }, idempotencyKey: 'submit-1' }),
    /幂等键/,
  );
});

test('S29 C01 用例：取消回补库存、乐观锁版本冲突回滚、权限拒绝', async () => {
  const { runtime, sources, outbox, admin, sales } = await setup();
  const created = await runtime.run({ useCase: 'createOrderWithItems', actor: sales, tenant: 't1', payload: { customerId: 'c1', items: [{ sku: 'SKU-A', qty: 4, price: 10 }] } });
  const orderId = created.order.id;
  const beforeOutbox = (await outbox.read({ since: 0, limit: 50 })).messages.length;

  await assert.rejects(
    () => runtime.run({ useCase: 'cancelOrderWithStock', actor: admin, tenant: 't1', payload: { orderId, version: 99 } }),
    (err) => err.status === 409 || err.name === 'ConflictError',
  );
  assert.equal((await sources.orders.get(orderId)).status, 'draft', '状态未变');
  assert.equal((await sources.inventory.get('inv-a')).stock, 6, '库存未被回补');
  assert.equal((await outbox.read({ since: 0, limit: 50 })).messages.length, beforeOutbox, '冲突不产生新事件');

  await assert.rejects(
    () => runtime.run({ useCase: 'createOrderWithItems', actor: { id: 'viewer', perms: ['orders:list'] }, tenant: 't1', payload: { customerId: 'c1', items: [] } }),
    (err) => err.status === 403,
    '无权限用例拒绝',
  );
  await assert.rejects(
    () => runtime.run({ useCase: 'cancelOrderWithStock', actor: sales, tenant: 't1', payload: { orderId, version: 1 } }),
    (err) => err.status === 403,
  );

  const cancelled = await runtime.run({ useCase: 'cancelOrderWithStock', actor: admin, tenant: 't1', payload: { orderId, version: 1 } });
  assert.equal(cancelled.order.status, 'cancelled');
  assert.equal(cancelled.restored, 1);
  assert.equal((await sources.inventory.get('inv-a')).stock, 10);
  const messages = (await outbox.read({ since: 0, limit: 100 })).messages;
  assert.equal(messages[messages.length - 1].event.type, 'orders.stock-restored');
  assert.ok(messages.every((m, i) => i === 0 || m.position > messages[i - 1].position), 'outbox 位点严格递增');
});
