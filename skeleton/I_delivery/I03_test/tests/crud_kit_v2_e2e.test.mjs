import test from 'node:test';
import assert from 'node:assert/strict';
import { defineResourceContract } from '#b07';
import { createMemoryDataSource } from '#e04';
import { createMemoryEventStore } from '#e06';
import { createMemoryAuth, buildSessionCookie } from '#f04';
import {
  createCrudApplication, createStoreRegistry, defineRoutes,
  createSessionActorResolver, createAuthPolicy,
  createCrudEventStoreSink, createCrudSearchBridge, createCrudReadModelBridge, createCrudToolkit,
} from '#c05';
import { CrudClient, CrudRequestError } from '#a06';
import {
  createAppStore, loadCrudPage, createCrudRecord, updateCrudRecord, runCrudAction,
  restoreCrudRecord, exportCrudRecords,
} from '#a03';
import { buildCrudView, renderCrudTable, renderCrudRuntimePage } from '#a01';

const customerContract = defineResourceContract({
  name: 'customers',
  title: '客户',
  fields: [
    { name: 'name', label: '客户名', type: 'string', required: true, query: 'like', searchable: true },
    { name: 'phone', label: '电话', type: 'string', sensitive: true },
    { name: 'ownerId', label: '归属人', type: 'string', default: 'u1', query: 'eq' },
    { name: 'tenantId', label: '租户', type: 'string', readonly: true, list: false, form: false },
  ],
  relations: [{ name: 'orders', type: 'hasMany', target: 'orders', foreignKey: 'customerId', readPermission: 'orders:list' }],
  softDelete: true,
  timestamps: true,
  audit: true,
  dataScope: { ownerField: 'ownerId', deptField: 'ownerId' },
});

const orderContract = defineResourceContract({
  name: 'orders',
  title: '订单',
  fields: [
    { name: 'customerId', label: '客户', type: 'string', required: true, query: 'eq' },
    { name: 'amount', label: '金额', type: 'number', required: true, min: 0, sensitive: true },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'submitted'], default: 'draft', query: 'eq' },
    { name: 'attachment', label: '附件', type: 'file' },
    { name: 'ownerId', label: '归属人', type: 'string', default: 'u1', query: 'eq' },
    { name: 'tenantId', label: '租户', type: 'string', readonly: true, list: false, form: false },
  ],
  relations: [{ name: 'customer', type: 'belongsTo', target: 'customers', foreignKey: 'customerId' }],
  workflow: {
    stateField: 'status',
    actions: { submit: { title: '提交', from: 'draft', to: 'submitted', permission: 'orders:update' } },
  },
  timestamps: true,
  audit: true,
  dataScope: { ownerField: 'ownerId', deptField: 'ownerId' },
});

function sourceWithFields(fields) {
  const raw = createMemoryDataSource({ versioned: true });
  return { fields, get: (id) => raw.get(id), list: (q) => raw.list(q), save: (e, o) => raw.save(e, o), remove: (id) => raw.remove(id) };
}

function makeFetch(app, token) {
  const auth = token ? { cookie: buildSessionCookie(token) } : {};
  return async (url, init) => {
    const res = await app.handle({
      action: url.replace(/^\/+/, ''),
      method: init.method,
      headers: { ...(init.headers ?? {}), 'x-tenant': 't1', ...auth },
      body: init.body,
    });
    return {
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      text: async () => (res.body === undefined ? '' : JSON.stringify(res.body)),
    };
  };
}

test('全链 v2：F04 会话→C05 装配→CrudClient→A03→A01，含关联/流程/软删/导入导出/AI 工具/事件桥', async () => {
  const customerSource = sourceWithFields(['id', 'name', 'phone', 'ownerId', 'tenantId', 'deleted', 'deletedAt', 'version', 'createdAt', 'updatedAt']);
  const orderSource = sourceWithFields(['id', 'customerId', 'amount', 'status', 'attachment', 'ownerId', 'tenantId', 'version', 'createdAt', 'updatedAt']);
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
    },
    passwordIterations: 50,
  });
  await auth.initAdmin('admin', '123456');
  const adminToken = (await auth.login('admin', '123456')).token;
  const adminCookie = buildSessionCookie(adminToken);
  await auth.createUser(adminCookie, { account: 'sales', password: '123456', name: '销售' });
  const salesId = (await auth.listUsers(adminCookie)).find((u) => u.account === 'sales').id;
  await auth.accountControl.setUserRole(adminCookie, salesId, 'sales');
  const salesToken = (await auth.login('sales', '123456')).token;

  const eventStore = createMemoryEventStore();
  let seq = 0;
  const files = { exists: async (key) => key === 'contracts/1.pdf' };
  const app = createCrudApplication({
    contracts: [customerContract, orderContract],
    registry,
    routes,
    ids: { newId: () => `x${++seq}` },
    clock: { now: () => 10000 + seq },
    policy: createAuthPolicy({ authService: auth }),
    audit: { record: () => {} },
    events: createCrudEventStoreSink(eventStore),
    files,
    resolveActor: createSessionActorResolver({ authService: auth, userLoader: (id, req) => ({ id, allScope: req.headers?.['x-all-scope'] === '1' }) }),
    resolveTenant: (req) => req.headers?.['x-tenant'],
  });

  const adminCustomers = new CrudClient({ baseUrl: '/api', resource: 'customers', fetchImpl: makeFetch(app, adminToken), getAuthHeaders: () => ({ 'x-all-scope': '1' }) });
  const adminOrders = new CrudClient({ baseUrl: '/api', resource: 'orders', fetchImpl: makeFetch(app, adminToken), getAuthHeaders: () => ({ 'x-all-scope': '1' }) });
  const salesOrders = new CrudClient({ baseUrl: '/api', resource: 'orders', fetchImpl: makeFetch(app, salesToken), getAuthHeaders: () => ({ 'x-all-scope': '1' }) });

  const customer = await adminCustomers.add({ name: '遵义铝业', phone: '0851-1234567', ownerId: 'u1' });
  assert.equal(customer.tenantId, 't1');
  const order = await adminOrders.add({ customerId: customer.id, amount: 88.5, attachment: 'contracts/1.pdf', ownerId: 'u1' });
  assert.equal(order.status, 'draft');
  await assert.rejects(() => adminOrders.add({ customerId: 'missing', amount: 1 }), (e) => e instanceof CrudRequestError && e.status === 400);
  const info = await adminOrders.info(order.id, { include: ['customer'] });
  assert.equal(info.customer.name, '遵义铝业');
  assert.equal(info.customer.phone, '0851-1234567', '管理员可读敏感字段');
  const salesInfo = await salesOrders.info(order.id);
  assert.equal(salesInfo.amount, '***', '销售无金额读权限看到脱敏值');
  const salesWithCustomer = await salesOrders.info(order.id, { include: ['customer'] });
  assert.equal(salesWithCustomer.customer.phone, '***', '关联展开按调用者字段权限脱敏');

  const store = createAppStore();
  await store.dispatch(loadCrudPage({ key: 'orders', client: adminOrders, query: { include: ['customer'] } }));
  assert.equal(store.getState().resources.orders.total, 1);
  assert.equal(store.getState().resources.orders.rows[0].customer.name, '遵义铝业');

  const updated = await store.dispatch(updateCrudRecord({ client: adminOrders, id: order.id, values: { amount: 99 }, version: 1, key: 'orders' }));
  assert.equal(updated.version, 2);
  const submitted = await store.dispatch(runCrudAction({ client: salesOrders, action: 'submit', payload: { id: order.id }, key: 'orders' }));
  assert.equal(submitted.status, 'submitted');
  await assert.rejects(() => salesOrders.runAction('submit', { id: order.id }), (e) => e instanceof CrudRequestError && e.status === 422);

  const exported = await store.dispatch(exportCrudRecords({ client: adminOrders, key: 'orders' }));
  assert.match(exported.csv, /^customerId,amount,status,attachment,ownerId/);
  assert.match(exported.csv, /contracts\/1\.pdf/);

  await adminCustomers.remove(customer.id);
  assert.equal((await adminCustomers.page({})).total, 0);
  const restored = await store.dispatch(restoreCrudRecord({ client: adminCustomers, id: customer.id, key: 'customers' }));
  assert.equal(restored.deleted, false);

  const view = buildCrudView(orderContract, { can: () => true });
  const html = renderCrudTable(view, { status: 'success', rows: store.getState().resources.orders.rows, total: 1, page: 1 });
  assert.match(html, /data-action="export"/);
  assert.match(html, /data-action="batch-update"/);
  assert.doesNotMatch(html, /data-action="workflow"/, '已提交订单不强推提交按钮');
  const runtime = renderCrudRuntimePage({
    app: { title: '开物后台', brand: '开物' },
    menu: [{ key: 'orders', label: '订单', href: '#/orders' }],
    view,
    state: { status: 'success', rows: [{ id: 'o1', customerId: 'c1', amount: 1, status: 'draft', ownerId: 'u1' }], total: 1 },
  });
  assert.match(runtime, /class="skip-link" href="#main"/);
  assert.match(runtime, /data-action="workflow" data-verb="submit" data-id="o1"/);
  assert.doesNotMatch(runtime, /<script|style=|onclick=|onerror=|onload=/i);

  const search = createCrudSearchBridge(customerContract);
  assert.equal((await search.rebuild(customerSource)).indexed, 1);
  assert.equal(search.search('遵义').total, 1);
  const readModel = createCrudReadModelBridge(customerContract);
  readModel.applyAllFromStore(eventStore);
  assert.equal(readModel.rows().length, 1, '恢复后活动视图有 1 条');
  assert.equal(readModel.get(customer.id).deleted, false);

  let actor = { id: 'ai-admin', perms: ['*'], allScope: true };
  const toolkit = createCrudToolkit({ app, contracts: [customerContract, orderContract], resolveActor: () => actor, resolveTenant: () => 't1' });
  let res = await toolkit.execute('customers_list', { payload: {} });
  assert.equal(res.status, 200);
  assert.equal(res.body.rows.length, 1);
  res = await toolkit.execute('orders_submit', { payload: { id: order.id } });
  assert.equal(res.status, 422, 'AI 同样受流程状态机约束');
  actor = { id: 'sales2', perms: ['customers:list'], allScope: true };
  res = await toolkit.execute('customers_restore', { payload: { id: customer.id } });
  assert.equal(res.status, 403, 'AI 不绕过权限');
});
