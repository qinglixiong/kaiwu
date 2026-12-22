import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCrudApplication, createStoreRegistry, defineRoutes,
  createSessionActorResolver, createAuthPolicy, sessionTokenFromRequest,
  createCrudEventStoreSink, createCrudSearchBridge, createCrudReadModelBridge, createCrudEventFeed,
  syncCrudReplicaSnapshot, syncCrudReplicaFromEvents, createCrudToolkit,
} from '../src/index.mjs';
import { defineResourceContract } from '#b07';
import { createMemoryAuth, buildSessionCookie } from '#f04';
import { createMemoryDataSource } from '#e04';
import { createMemoryEventStore } from '#e06';
import { createMemorySyncCheckpointStore } from '#e09';

function contract(name, extra = {}) {
  const isCustomer = name === 'customers';
  return defineResourceContract({
    name,
    title: isCustomer ? '客户' : '订单',
    fields: [
      ...(isCustomer
        ? [
          { name: 'name', label: '名称', type: 'string', required: true, query: 'like', searchable: true },
          { name: 'phone', label: '电话', type: 'string', sensitive: true },
        ]
        : [
          { name: 'customerId', label: '客户', type: 'string', required: true, query: 'eq' },
          { name: 'amount', label: '金额', type: 'number', required: true, min: 0 },
          { name: 'attachment', label: '附件', type: 'file' },
          { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'submitted'], default: 'draft' },
        ]),
      { name: 'ownerId', label: '归属人', type: 'string', default: 'u1', query: 'eq' },
      { name: 'tenantId', label: '租户', type: 'string', readonly: true, list: false, form: false },
    ],
    ...(isCustomer
      ? { relations: [{ name: 'orders', type: 'hasMany', target: 'orders', foreignKey: 'customerId', readPermission: 'orders:list' }], softDelete: true }
      : {
        relations: [{ name: 'customer', type: 'belongsTo', target: 'customers', foreignKey: 'customerId' }],
        workflow: { stateField: 'status', actions: { submit: { title: '提交', from: 'draft', to: 'submitted', permission: 'orders:update' } } },
      }),
    timestamps: true,
    audit: true,
    dataScope: { ownerField: 'ownerId', deptField: 'ownerId' },
    ...extra,
  });
}

function sourceWithFields(fields) {
  const raw = createMemoryDataSource({ versioned: true });
  return {
    fields,
    get: (id) => raw.get(id),
    list: (q) => raw.list(q),
    save: (e, o) => raw.save(e, o),
    remove: (id) => raw.remove(id),
  };
}

async function setup() {
  const customers = contract('customers');
  const orders = contract('orders');
  const customerSource = sourceWithFields(['id', 'name', 'phone', 'ownerId', 'tenantId', 'deleted', 'deletedAt', 'version', 'createdAt', 'updatedAt']);
  const orderSource = sourceWithFields(['id', 'customerId', 'amount', 'attachment', 'status', 'ownerId', 'tenantId', 'version', 'createdAt', 'updatedAt']);
  const registry = createStoreRegistry([
    { name: 'customers', engine: 'memory', source: customerSource },
    { name: 'orders', engine: 'memory', source: orderSource },
  ]);
  const routes = defineRoutes({
    customers: { store: 'customers', tenantKey: 'tenantId' },
    orders: { store: 'orders', tenantKey: 'tenantId' },
  }, registry);
  const auth = createMemoryAuth({
    rolePermissions: {
      admin: ['*'],
      sales: ['customers:list', 'customers:add', 'customers:update', 'orders:list', 'orders:add', 'orders:update'],
      viewer: ['customers:list', 'orders:list'],
    },
    passwordIterations: 50,
  });
  await auth.initAdmin('admin', '123456');
  const adminCookie = buildSessionCookie((await auth.login('admin', '123456')).token);
  await auth.createUser(adminCookie, { account: 'sales', password: '123456', name: '销售' });
  await auth.createUser(adminCookie, { account: 'viewer', password: '123456', name: '访客' });
  const users = await auth.listUsers(adminCookie);
  await auth.accountControl.setUserRole(adminCookie, users.find((u) => u.account === 'sales').id, 'sales');
  await auth.accountControl.setUserRole(adminCookie, users.find((u) => u.account === 'viewer').id, 'viewer');
  const tokens = {
    admin: (await auth.login('admin', '123456')).token,
    sales: (await auth.login('sales', '123456')).token,
    viewer: (await auth.login('viewer', '123456')).token,
  };
  const eventStore = createMemoryEventStore();
  const eventsSink = createCrudEventStoreSink(eventStore);
  const files = { exists: async (key) => key === 'ok/1.txt' };
  const observed = [];
  let seq = 0;
  const resolveActor = createSessionActorResolver({
    authService: auth,
    userLoader: (id, req) => ({ id, allScope: req.headers?.['x-all-scope'] === '1', deptIds: [] }),
  });
  const app = createCrudApplication({
    contracts: [customers, orders],
    registry,
    routes,
    ids: { newId: () => `id${++seq}` },
    clock: { now: () => 9000 + seq },
    policy: createAuthPolicy({ authService: auth }),
    audit: { record: () => {} },
    events: eventsSink,
    files,
    resolveActor,
    resolveTenant: (req) => req.headers?.['x-tenant'],
    observe: (info) => observed.push(info),
  });
  return { app, auth, tokens, customers, orders, customerSource, orderSource, eventStore, observed };
}

const headersFor = (token, tenant = 't1', extra = {}) => ({ headers: { cookie: buildSessionCookie(token), 'x-tenant': tenant, 'x-all-scope': '1', ...extra } });

test('会话鉴权：F04 Cookie/Bearer 解析、未登录 401、权限不足 403、数据范围默认失败关闭', async () => {
  const { app, auth, tokens, observed } = await setup();
  assert.equal(sessionTokenFromRequest({ headers: { authorization: 'Bearer abc' } }), 'abc');
  assert.equal(sessionTokenFromRequest({ headers: { cookie: buildSessionCookie(tokens.admin) } }), tokens.admin);
  assert.equal(typeof auth.service.resolveSession, 'function');
  let r = await app.handle({ action: 'api/customers/page', headers: { cookie: 'x=y' }, body: {} });
  assert.equal(r.status, 401);
  r = await app.handle({ action: 'api/customers/add', ...headersFor(tokens.viewer), body: { name: '客户' } });
  assert.equal(r.status, 403);
  r = await app.handle({ action: 'api/customers/add', ...headersFor(tokens.admin), body: { name: '客户甲', phone: '13800000000', ownerId: 'u1' } });
  assert.equal(r.status, 200);
  assert.equal(r.body.tenantId, 't1');
  r = await app.handle({ action: 'api/customers/page', headers: { cookie: buildSessionCookie(tokens.viewer), 'x-tenant': 't1' }, body: {} });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.total, 0, '数据范围默认按 actor.id（不含 u1）失败关闭');
  r = await app.handle({ action: 'api/customers/page', headers: { authorization: `Bearer ${tokens.admin}`, 'x-tenant': 't1', 'x-all-scope': '1' }, body: {} });
  assert.equal(r.status, 200, '同一会话 token 以 Bearer 携带也可解析');
  assert.ok(app.metrics().total >= 4);
  assert.ok(app.metrics().byStatus['200'] >= 1);
  assert.ok(observed.every((o) => typeof o.durationMs === 'number'));
  assert.ok(app.allActions().orders.includes('api/orders/submit'));
  assert.deepEqual(app.actions().orders.length, 6);
});

test('多租户关联：关联展开自动按租户隔离并字段脱敏；跨租户不可见', async () => {
  const { app, tokens, observed } = await setup();
  let r = await app.handle({ action: 'api/customers/add', ...headersFor(tokens.admin, 't1'), body: { name: '甲', phone: '111', ownerId: 'u1' } });
  const customer = r.body;
  r = await app.handle({ action: 'api/orders/add', ...headersFor(tokens.admin, 't1'), body: { customerId: customer.id, amount: 10, attachment: 'ok/1.txt', ownerId: 'u1' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const order = r.body;
  r = await app.handle({ action: 'api/customers/add', ...headersFor(tokens.admin, 't2'), body: { name: '乙', phone: '222', ownerId: 'u1' } });
  const c2 = r.body;
  r = await app.handle({ action: 'api/orders/add', ...headersFor(tokens.admin, 't2'), body: { customerId: c2.id, amount: 20, ownerId: 'u1' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  r = await app.handle({ action: 'api/orders/add', ...headersFor(tokens.admin, 't2'), body: { customerId: customer.id, amount: 20, ownerId: 'u1' } });
  assert.equal(r.status, 400);
  r = await app.handle({ action: 'api/orders/info', ...headersFor(tokens.sales, 't1'), body: { id: order.id, include: ['customer'] } });
  assert.equal(r.status, 200);
  assert.equal(r.body.customer.name, '甲');
  assert.equal(r.body.customer.phone, '***');
  r = await app.handle({ action: 'api/orders/info', ...headersFor(tokens.viewer, 't1'), body: { id: order.id, include: ['customer'] } });
  assert.equal(r.status, 200);
  assert.equal(r.body.customer.name, '甲');
  r = await app.handle({ action: 'api/customers/info', ...headersFor(tokens.viewer, 't1'), body: { id: customer.id, include: ['orders'] } });
  assert.equal(r.status, 200);
  assert.equal(r.body.orders.length, 1);
  r = await app.handle({ action: 'api/customers/page', ...headersFor(tokens.admin, 't2'), body: {} });
  assert.equal(r.body.total, 1);
  const observedTenant = observed.filter((o) => o.resource === 'orders' && o.tenant === 't1');
  assert.ok(observedTenant.length >= 2);
});

test('流程与软删除经装配根：submit / remove / restore / purge', async () => {
  const { app, tokens } = await setup();
  let r = await app.handle({ action: 'api/customers/add', ...headersFor(tokens.admin), body: { name: '甲', ownerId: 'u1' } });
  const id = r.body.id;
  r = await app.handle({ action: 'api/orders/add', ...headersFor(tokens.admin), body: { customerId: id, amount: 5, ownerId: 'u1' } });
  const oid = r.body.id;
  r = await app.handle({ action: 'api/orders/submit', ...headersFor(tokens.sales), body: { id: oid } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, 'submitted');
  r = await app.handle({ action: 'api/orders/submit', ...headersFor(tokens.sales), body: { id: oid } });
  assert.equal(r.status, 422);
  r = await app.handle({ action: 'api/customers/remove', ...headersFor(tokens.admin), body: { id } });
  assert.equal(r.status, 200);
  assert.equal(r.body.softDeleted, true);
  r = await app.handle({ action: 'api/customers/restore', ...headersFor(tokens.admin), body: { id } });
  assert.equal(r.status, 200);
  assert.equal(r.body.deleted, false);
  r = await app.handle({ action: 'api/customers/purge', ...headersFor(tokens.admin), body: { id } });
  assert.equal(r.status, 400, '未软删记录不能 purge');
});

test('事件/搜索/读模型/E09 复制桥：E06→E07/E05/E09 全链', async () => {
  const { app, tokens, customerSource, orders, eventStore, customers } = await setup();
  let r = await app.handle({ action: 'api/customers/add', ...headersFor(tokens.admin), body: { name: '铝型材客户', phone: '138', ownerId: 'u1' } });
  const id = r.body.id;
  r = await app.handle({ action: 'api/customers/update', ...headersFor(tokens.admin), body: { id, values: { name: '铝型材客户二' } } });
  assert.equal(r.status, 200);
  r = await app.handle({ action: 'api/orders/add', ...headersFor(tokens.admin), body: { customerId: id, amount: 9, ownerId: 'u1' } });
  const stored = eventStore.readAll({ from: 0 });
  assert.ok(stored.events.length >= 3);
  const events = eventStore.readAll({ from: 0 }).events.map((e) => e.data);
  assert.ok(events.every((e) => e.tenant === 't1'));

  const search = createCrudSearchBridge(customers);
  assert.deepEqual(search.fields, ['name']);
  const rebuilt = await search.rebuild(customerSource);
  assert.equal(rebuilt.indexed, 1);
  assert.equal(search.search('铝型材').results.length, 1, JSON.stringify(search.search('铝型材')));
  const removedEvent = events.find((e) => e.action === 'remove');
  assert.equal(removedEvent, undefined);
  const fakeRemove = { resource: 'customers', id, action: 'remove', after: { ...events[0].after, deleted: true } };
  assert.equal(search.applyEvent(fakeRemove).removed, id);
  assert.equal(search.search('铝型材').total, 0);
  search.applyEvent(events[1]);

  const readModel = createCrudReadModelBridge(customers);
  const applied = readModel.applyAllFromStore(eventStore);
  assert.ok(applied.events >= 2);
  assert.equal(readModel.rows().length, 1);
  assert.equal(readModel.get(id).name, '铝型材客户二');

  const target1 = createMemoryDataSource();
  const snap = await syncCrudReplicaSnapshot({ source: customerSource, target: target1 });
  assert.equal(snap.consistency.ok, true, JSON.stringify(snap.consistency));
  const target2 = createMemoryDataSource();
  const checkpoints = createMemorySyncCheckpointStore();
  const inc = await syncCrudReplicaFromEvents({ eventStore, resource: 'customers', target: target2, checkpointStore: checkpoints });
  assert.ok(inc.applied.upsert >= 2, JSON.stringify(inc));
  assert.equal((await target2.get(id)).name, '铝型材客户二');
  const feed = createCrudEventFeed(eventStore, { resource: 'customers' });
  const page1 = await feed.readChanges({ since: 0, limit: 1 });
  assert.equal(page1.changes.length, 1);
  const page2 = await feed.readChanges({ since: page1.nextPosition, limit: 1 });
  assert.equal(page2.changes.length, 1);
  assert.ok(page2.changes[0].position > page1.changes[0].position);
  assert.ok(eventStore.readAll({ from: 0 }).events.some((e) => e.data?.resource === 'orders'));
});

test('AI 工具入口：G06 注册、requiresApproval、权限不绕过、未登录 401', async () => {
  const { app, tokens, customers, orders } = await setup();
  let actor = null;
  const toolkit = createCrudToolkit({
    app,
    contracts: [customers, orders],
    resolveActor: () => actor,
    resolveTenant: () => 't1',
  });
  const defs = toolkit.definitions();
  assert.ok(defs.some((d) => d.function.name === 'customers_list'));
  assert.ok(defs.some((d) => d.function.name === 'orders_submit'));
  const submitTool = toolkit.registry.get('orders_submit');
  assert.equal(submitTool.requiresApproval, true);
  assert.equal(Object.isFrozen(toolkit), true);
  let res = await toolkit.execute('customers_list', { payload: {} });
  assert.equal(res.status, 401);
  actor = { id: 'u-view', perms: ['customers:list'] };
  res = await toolkit.execute('customers_add', { payload: { name: '越权' } });
  assert.equal(res.status, 403);
  actor = { id: 'u-admin', perms: ['*'], allScope: true };
  res = await toolkit.execute('customers_add', { payload: { name: 'AI 客户', ownerId: 'u1' } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  res = await toolkit.execute('customers_list', { payload: {} });
  assert.equal(res.status, 200);
  assert.equal(res.body.rows.length, 1, JSON.stringify(res.body));
  const r = await app.handle({ action: 'api/orders/info', ...headersFor(tokens.admin), body: { id: 'nope' } });
  assert.equal(r.status, 404);
});
