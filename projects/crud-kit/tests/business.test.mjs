import test from 'node:test';
import assert from 'node:assert/strict';
import { createBusinessExample, headersFor } from '../shared/business.mjs';
import { createBusinessHttpServer } from '../shared/business-server.mjs';

async function start() {
  const example = await createBusinessExample();
  const server = createBusinessHttpServer(example);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = async (account, password = '123456') => {
    const res = await fetch(`${base}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ account, password }) });
    return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] ?? null };
  };
  const call = async (resource, verb, body, cookie, headers = {}) => {
    const res = await fetch(`${base}/api/${resource}/${verb}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...headers },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  return { example, server, base, login, call, close: () => new Promise((resolve) => server.close(resolve)) };
}

const TENANT = (extra = {}) => ({ 'x-tenant': 't1', 'x-all-scope': '1', ...extra });

test('试点多资源：14 契约（S29 增订单明细/库存）、F04 登录会话、通用运行时页与多租户 API', async () => {
  const ctx = await start();
  try {
    assert.equal(ctx.example.contracts.length, 14);
    assert.deepEqual(ctx.example.contracts.map((c) => c.name), ['customers', 'orders', 'order-items', 'inventory', 'products', 'organizations', 'departments', 'dictionaries', 'menus', 'roles', 'users', 'parameters', 'notification-templates', 'audit-logs']);
    assert.ok(ctx.example.actions.orders.includes('api/orders/pay'));
    assert.ok(ctx.example.actions.customers.includes('api/customers/restore'));

    const anonymousPage = await (await fetch(`${ctx.base}/`)).text();
    assert.match(anonymousPage, /登录/);
    assert.equal((await ctx.login('admin', 'wrong')).status, 401);

    const admin = await ctx.login('admin');
    assert.equal(admin.status, 200);
    assert.ok(admin.cookie.startsWith('better-auth.session_token='));

    const home = await (await fetch(`${ctx.base}/`, { headers: { cookie: admin.cookie } })).text();
    assert.match(home, /遵义铝业/);
    assert.match(home, /data-app-shell/);
    assert.match(home, /data-action="batch-update"/);
    assert.match(home, /href="\.\/\?resource=orders"/);
    const ordersPage = await (await fetch(`${ctx.base}/?resource=orders`, { headers: { cookie: admin.cookie } })).text();
    assert.match(ordersPage, /data-resource="orders"/);
    assert.match(ordersPage, /data-action="workflow" data-verb="submit"/);

    assert.equal((await ctx.call('customers', 'page', {}, null, TENANT())).status, 401, '未登录拒绝');
    assert.equal((await ctx.call('customers', 'page', {}, admin.cookie, {})).status, 403, '缺租户拒绝');
    const t2 = await ctx.call('customers', 'page', {}, admin.cookie, TENANT({ 'x-tenant': 't2' }));
    assert.equal(t2.status, 200);
    assert.equal(t2.body.total, 0, '跨租户不可见');
    assert.equal((await ctx.call('customers', 'info', { id: ctx.example.seedCustomer.id }, admin.cookie, TENANT({ 'x-tenant': 't2' }))).status, 403);

    const sales = await ctx.login('sales');
    const salesOrder = await ctx.call('orders', 'info', { id: ctx.example.seedOrder.id }, sales.cookie, TENANT());
    assert.equal(salesOrder.status, 200);
    assert.equal(salesOrder.body.amount, '***', '销售无金额读权限');
    const salesWithCustomer = await ctx.call('orders', 'info', { id: ctx.example.seedOrder.id, include: ['customer'] }, sales.cookie, TENANT());
    assert.equal(salesWithCustomer.body.customer.phone, '***', '关联展开也脱敏');
    assert.equal(salesWithCustomer.body.customer.name, '遵义铝业');
    const viewer = await ctx.login('viewer');
    assert.equal((await ctx.call('customers', 'add', { name: '越权' }, viewer.cookie, TENANT())).status, 403);
    const viewerPage = await (await fetch(`${ctx.base}/`, { headers: { cookie: viewer.cookie } })).text();
    assert.doesNotMatch(viewerPage, /data-action="batch-delete"/, '通用页按钮按权限投影');
  } finally {
    await ctx.close();
  }
});

test('试点多资源：关系/流程/附件/批量/CSV/软删除恢复/审计/AI工具/事件桥全链', async () => {
  const ctx = await start();
  try {
    const admin = await ctx.login('admin');
    const H = TENANT();
    await ctx.example.objectStore.put('contracts/2.pdf', 'pdf-2', { contentType: 'application/pdf' });

    const customer = await ctx.call('customers', 'add', { name: '贵阳建材', phone: '0851-8888888', level: 'vip', ownerId: 'u-admin', deptId: 'd-root' }, admin.cookie, H);
    assert.equal(customer.status, 200, JSON.stringify(customer.body));
    const cid = customer.body.id;
    const missingRef = await ctx.call('orders', 'add', { customerId: cid, amount: 10, attachment: 'missing.pdf', ownerId: 'u-admin', deptId: 'd-root' }, admin.cookie, H);
    assert.equal(missingRef.status, 400);
    assert.match(missingRef.body.fields.attachment, /文件引用不存在/);
    const order = await ctx.call('orders', 'add', { customerId: cid, amount: 5000, attachment: { key: 'contracts/2.pdf', name: '合同2.pdf' }, remark: '加急', ownerId: 'u-admin', deptId: 'd-root' }, admin.cookie, H);
    assert.equal(order.status, 200, JSON.stringify(order.body));
    const oid = order.body.id;

    const info = await ctx.call('orders', 'info', { id: oid, include: ['customer'] }, admin.cookie, H);
    assert.equal(info.body.customer.name, '贵阳建材');
    const customerWithOrders = await ctx.call('customers', 'info', { id: cid, include: ['orders'] }, admin.cookie, H);
    assert.ok(customerWithOrders.body.orders.some((o) => o.id === oid));

    assert.equal((await ctx.call('orders', 'pay', { id: oid }, admin.cookie, H)).status, 422, '未提交不能收款');
    const submitted = await ctx.call('orders', 'submit', { id: oid }, admin.cookie, H);
    assert.equal(submitted.status, 200);
    assert.equal(submitted.body.status, 'submitted');
    const big = await ctx.call('orders', 'add', { customerId: cid, amount: 20000, ownerId: 'u-admin', deptId: 'd-root' }, admin.cookie, H);
    await ctx.call('orders', 'submit', { id: big.body.id }, admin.cookie, H);
    const overLimit = await ctx.call('orders', 'pay', { id: big.body.id }, admin.cookie, H);
    assert.equal(overLimit.status, 422);
    assert.match(overLimit.body.error, /10000/);
    const paid = await ctx.call('orders', 'pay', { id: oid }, admin.cookie, H);
    assert.equal(paid.status, 200);
    assert.equal(paid.body.status, 'paid');
    assert.equal((await ctx.call('orders', 'submit', { id: oid }, admin.cookie, H)).status, 422);

    const exported = await ctx.call('orders', 'export', {}, admin.cookie, H);
    assert.equal(exported.status, 200);
    assert.match(exported.body.csv, /^customerId,amount,status,attachment,remark/);
    const imported = await ctx.call('customers', 'import', { csv: 'name,phone,level\n安顺门店,0851-7777777,normal\n' }, admin.cookie, H);
    assert.equal(imported.status, 200, JSON.stringify(imported.body));
    assert.equal(imported.body.created, 1);
    const batch = await ctx.call('customers', 'batchUpdate', { ids: [cid, imported.body.ids[0]], values: { level: 'vip' } }, admin.cookie, H);
    assert.equal(batch.status, 200);
    assert.equal(batch.body.affected, 2);

    const beforeRemove = (await ctx.call('customers', 'page', {}, admin.cookie, H)).body.total;
    const removed = await ctx.call('customers', 'remove', { id: cid }, admin.cookie, H);
    assert.equal(removed.status, 200);
    assert.equal(removed.body.softDeleted, true);
    assert.equal((await ctx.call('customers', 'page', {}, admin.cookie, H)).body.total, beforeRemove - 1);
    const restored = await ctx.call('customers', 'restore', { id: cid }, admin.cookie, H);
    assert.equal(restored.status, 200);
    assert.equal(restored.body.deleted, false);
    await ctx.call('customers', 'remove', { id: cid }, admin.cookie, H);
    const purged = await ctx.call('customers', 'purge', { id: cid }, admin.cookie, H);
    assert.equal(purged.status, 200);
    assert.equal(purged.body.purged, true);

    const audit = await ctx.call('audit-logs', 'page', { page: 1, pageSize: 100 }, admin.cookie, H);
    assert.equal(audit.status, 200);
    assert.ok(audit.body.total > 5);
    assert.ok(audit.body.rows.some((r) => r.resource === 'orders' && r.action === 'pay'));
    assert.ok(audit.body.rows.some((r) => r.resource === 'customers' && r.action === 'purge'));

    const tools = ctx.example.toolkit.names();
    assert.ok(tools.includes('customers_list'));
    assert.ok(tools.includes('orders_pay'));
    assert.equal(ctx.example.toolkit.registry.get('orders_pay').requiresApproval, true);
    assert.equal(ctx.example.toolkit.registry.get('orders_export').requiresApproval, false);
    const aiList = await ctx.example.toolkit.execute('customers_list', { payload: {} });
    assert.equal(aiList.status, 200);
    const aiExport = await ctx.example.toolkit.execute('orders_export', { payload: {} });
    assert.equal(aiExport.status, 200);
    assert.match(aiExport.body.csv, /贵阳|安顺|铜线|遵义/);

    const rebuild = await ctx.example.searchBridge.rebuild(ctx.example.sources.customers);
    assert.ok(rebuild.indexed >= 1);
    assert.ok(ctx.example.searchBridge.search('安顺').total >= 1);
    const applied = ctx.example.readModelBridge.applyAllFromStore(ctx.example.eventStore);
    assert.ok(applied.events > 0);
    assert.ok(ctx.example.readModelBridge.rows().every((r) => r.deleted !== true));
    assert.ok(ctx.example.observed.some((o) => o.resource === 'orders' && o.tenant === 't1'));
    assert.ok(ctx.example.eventStore.readAll({ from: 0 }).events.every((e) => e.data.tenant === 't1'));
  } finally {
    await ctx.close();
  }
});
