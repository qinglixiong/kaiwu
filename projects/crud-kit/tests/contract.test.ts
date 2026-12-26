/** 项目级单测：契约、RBAC、租户/行级范围、字段加密脱敏、工作流、主从事务与审批。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../build.ts';
import type { CrudService } from '../backend/service.ts';
import type { Role } from '../contracts/types.d.ts';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
await build();
const constants = JSON.parse(await readFile(join(root, 'contracts/constants.json'), 'utf8')) as {
  ORDER_STATUSES: string[];
};
const errorCodes = JSON.parse(await readFile(join(root, 'contracts/error-codes.json'), 'utf8')) as Record<string, string>;
const resources = JSON.parse(await readFile(join(root, 'contracts/resources.schema.json'), 'utf8')) as {
  resources: Array<{ name: string }>;
};
const typesDecl = await readFile(join(root, 'contracts/types.d.ts'), 'utf8');

/** 构建产物（dist/*.mjs）在类型层按对应源码模块取类型，运行期由 Node 直接加载。 */
const loadDist = <T>(specifier: string): Promise<T> => import(specifier) as Promise<T>;
const { createService } = await loadDist<typeof import('../backend/service.ts')>('../backend/dist/service.mjs');
const vm = await loadDist<typeof import('../frontend/view-model.ts')>('../frontend/dist/view-model.mjs');

function as(service: CrudService, _req: unknown, role: Role = 'admin', tenant = 't1', allScope = false) {
  const user = service.state.accounts.find((a) => a.role === role);
  if (!user) throw new Error(`未找到角色账号：${role}`);
  const token = `test-token-${role}`;
  service.state.sessions[token] = user.id;
  return {
    headers: { authorization: `Bearer ${token}`, 'x-tenant': tenant, ...(allScope ? { 'x-all-scope': '1' } : {}) },
  };
}

function stockOf(service: CrudService): number {
  const row = service.state.data.inventory.find((i) => i.sku === 'CU-BV25');
  if (!row) throw new Error('库存行不存在：CU-BV25');
  return Number(row.stock);
}

test('contracts 仅含声明且彼此一致', () => {
  for (const code of Object.values(errorCodes)) assert.ok(typesDecl.includes(`'${code}'`), `ErrorCode 缺少 ${code}`);
  for (const name of ['ErrorCode', 'ResourceContract', 'FieldDef', 'Actor', 'ApiOk', 'ApiErrorBody']) {
    assert.ok(typesDecl.includes(name), `types.d.ts 缺少 ${name}`);
  }
  assert.equal(resources.resources.length, 14);
  assert.deepEqual(resources.resources.map((r) => r.name), [
    'customers', 'orders', 'order-items', 'inventory', 'products', 'organizations', 'departments',
    'dictionaries', 'menus', 'roles', 'users', 'parameters', 'notification-templates', 'audit-logs',
  ]);
  assert.deepEqual(constants.ORDER_STATUSES, ['draft', 'submitted', 'paid', 'cancelled']);
});

test('契约驱动 CRUD：字段加密脱敏、软删除恢复、租户隔离与行级范围', () => {
  const service = createService();
  const admin = as(service, {}, 'admin');
  const sales = as(service, {}, 'sales');
  const viewer = as(service, {}, 'viewer');

  const created = service.add('customers', service.actorOf(admin), 't1', { name: '新客户', phone: '13800009999', level: 'vip' });
  assert.equal(created.phone, '13800009999', 'admin 可读明文');
  const raw = service.state.data.customers.find((c) => c.id === created.id);
  assert.ok(raw);
  assert.ok(String(raw.phone).startsWith('k:v1:') && !JSON.stringify(raw).includes('13800009999'));
  assert.equal(service.info('customers', service.actorOf(sales), 't1', String(created.id)).phone, '***', 'sales 脱敏');
  assert.equal(service.info('customers', service.actorOf(viewer), 't1', String(created.id)).phone, '***', 'viewer 脱敏');
  assert.throws(() => service.add('customers', service.actorOf(viewer), 't1', { name: '越权' }), /缺少权限/);
  assert.throws(() => service.add('customers', service.actorOf(admin), 't1', { name: '' }), /字段校验失败/);
  assert.equal(service.list('customers', service.actorOf(admin), 't2').total, 0, '跨租户不可见');
  assert.equal(service.remove('customers', service.actorOf(admin), 't1', String(created.id)).soft, true);
  assert.equal(service.restore('customers', service.actorOf(admin), 't1', String(created.id)).restored, true);

  const salesOrder = service.state.data.orders.find((o) => o.id === 'o-2');
  assert.ok(salesOrder);
  const own = service.info('orders', service.actorOf(sales), 't1', String(salesOrder.id));
  assert.equal(own.amount, '***', '销售无金额读权限');
  assert.throws(() => service.info('orders', service.actorOf(sales), 't1', 'o-1'), /行级数据范围/);
  assert.equal(service.list('orders', service.actorOf(sales), 't1').total, 1);
  assert.equal(service.list('orders', service.actorOf(sales), 't1', { allScope: '1' }).total, 2);
});

test('工作流、收款守卫与 Outbox 自动化', () => {
  const service = createService();
  const admin = service.actorOf(as(service, {}, 'admin'));
  assert.throws(() => service.workflow('pay', admin, 't1', { id: 'o-1' }), /不能执行 pay/);
  assert.equal(service.workflow('submit', admin, 't1', { id: 'o-1' }).status, 'submitted');
  assert.equal(service.workflow('pay', admin, 't1', { id: 'o-1' }).status, 'paid');
  assert.equal(service.state.notifications.length, 1, '大额订单触发 notify');
  assert.equal(service.state.inbox.length, 1, '触发 inbox');
  assert.equal(service.state.webhooks.length, 1, '触发 webhook');
  assert.ok(service.state.outbox.some((r) => r.event.type === 'orders.pay'));
  const small = service.add('orders', admin, 't1', { customerId: 'c-1', amount: 100 });
  service.workflow('submit', admin, 't1', { id: small.id });
  assert.equal(service.workflow('pay', admin, 't1', { id: small.id }).status, 'paid');
  assert.equal(service.state.notifications.length, 1, '小额订单不触发自动化');
});

test('主从下单事务、回滚、幂等与取消回补库存', () => {
  const service = createService();
  const admin = service.actorOf(as(service, {}, 'admin'));
  const stockBefore = stockOf(service);
  const payload = { customerId: 'c-1', items: [{ sku: 'CU-BV25', qty: 4, price: 1500 }] };
  const created = service.createOrderWithItems(admin, 't1', payload, 'idem-1');
  assert.equal(created.order.amount, 6000);
  assert.equal(created.items.length, 1);
  assert.equal(created.stock, stockBefore - 4);
  const replay = service.createOrderWithItems(admin, 't1', payload, 'idem-1');
  assert.equal(replay.idempotentReplay, true);
  assert.equal(replay.order.id, created.order.id);
  assert.equal(stockOf(service), stockBefore - 4);

  const before = JSON.stringify(service.snapshot());
  assert.throws(() => service.createOrderWithItems(admin, 't1', { customerId: 'c-1', items: [{ sku: 'CU-BV25', qty: 999, price: 1500 }] }), /库存不足/);
  assert.equal(JSON.stringify(service.snapshot()), before, '失败整单回滚');

  const cancelled = service.cancelOrderWithStock(admin, 't1', String(created.order.id));
  assert.equal(cancelled.order.status, 'cancelled');
  assert.equal(cancelled.restored, 1);
  assert.equal(stockOf(service), stockBefore);
});

test('审批、报表、模块清单与前端视图模型', () => {
  const service = createService();
  const sales = service.actorOf(as(service, {}, 'sales'));
  const approval = service.approvals(sales, 't1', { orderId: 'o-1' });
  assert.equal(approval.status, 'pending');
  assert.equal(approval.currentLevel, 0);
  assert.equal(approval.levels.length, 2);
  const admin = service.actorOf(as(service, {}, 'admin'));
  const report = service.report(admin, 't1', 'orderByStatus');
  assert.equal(report.rows.length, 2);
  const modules = service.modulesDigest();
  assert.deepEqual(modules.order, ['crud-pilot', 'retail-purchase']);
  assert.ok(modules.digest.startsWith('m-'));
  assert.equal(vm.can(['*'], 'any:perm'), true);
  assert.equal(vm.can(['orders:list'], 'orders:add'), false);
  assert.equal(vm.statusBadge('paid'), 'paid');
});
