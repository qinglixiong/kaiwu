import test from 'node:test';
import assert from 'node:assert/strict';
import { defineResourceContract } from '#b07';
import { createMemoryDataSource, createSqliteStore, createSqlDataSource } from '#e04';
import { defineTable, tableCreateSql } from '#e02';
import { resolveDataScope } from '#d09';
import { createCrudApplication, createStoreRegistry, defineRoutes } from '#c05';
import { defineCrudModule } from '#c01';
import { CrudClient, CrudRequestError, ConflictError as ClientConflictError } from '#a06';
import {
  createAppStore,
  loadCrudPage,
  createCrudRecord,
  updateCrudRecord,
  deleteCrudRecord,
} from '#a03';
import { buildCrudView, renderCrudTable } from '#a01';
import { tableFromContract } from '#i02';

const contract = defineResourceContract({
  name: 'products',
  title: '商品',
  fields: [
    { name: 'name', label: '名称', type: 'string', required: true, maxLength: 40, query: 'like', searchable: true },
    { name: 'sku', label: '编码', type: 'string', required: true, unique: true, query: 'eq' },
    { name: 'price', label: '售价', type: 'number', required: true, min: 0 },
    { name: 'active', label: '上架', type: 'boolean', default: true },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'on'], default: 'draft', query: 'eq' },
    { name: 'meta', label: '扩展', type: 'json' },
    { name: 'ownerId', label: '归属人', type: 'string', required: true, query: 'eq' },
    { name: 'deptId', label: '部门', type: 'string', query: 'eq' },
  ],
  guards: ['priceCap'],
  timestamps: true,
  audit: true,
  pageSize: 2,
  maxPageSize: 20,
  dataScope: { ownerField: 'ownerId', deptField: 'deptId' },
});

const guards = {
  priceCap: ({ input, action }) => (action !== 'remove' && input.price > 50000 ? '售价不能超过 50000' : null),
};

function buildStack({ source, table, users }) {
  let seq = 0;
  let now = 1000;
  const audits = [];
  const registry = createStoreRegistry([{ name: 'main', kind: 'primary', engine: 'memory', source }]);
  const routes = defineRoutes({ products: { store: 'main' } }, registry);
  const app = createCrudApplication({
    contracts: [contract],
    registry,
    routes,
    ids: { newId: () => `p${++seq}` },
    clock: { now: () => (now += 10) },
    policy: {
      can: (user, permission) => user.perms.includes('*') || user.perms.includes(permission),
      scope: (user) => resolveDataScope({
        user,
        roles: users[user.id]?.roles ?? [],
        depts: users[user.id]?.depts ?? [],
        roleDepts: users[user.id]?.roleDepts ?? [],
      }),
    },
    guards,
    audit: { record: (entry) => audits.push(entry) },
    resolveActor: (req) => {
      const id = req.headers?.['x-user-id'];
      return id && users[id] ? { id, perms: users[id].perms, deptId: users[id].deptId } : null;
    },
  });
  return { app, audits };
}

function makeFetch(app, userId) {
  return async (url, init) => {
    const res = await app.handle({
      action: url.replace(/^\//, ''),
      method: init.method,
      headers: { ...(init.headers ?? {}), ...(userId ? { 'x-user-id': userId } : {}) },
      body: init.body,
    });
    return {
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      text: async () => (res.body === undefined ? '' : JSON.stringify(res.body)),
    };
  };
}

const users = {
  admin: { perms: ['*'], roles: [{ id: 'r0', dataScope: 'ALL' }] },
  u2: { perms: ['products:list', 'products:add', 'products:update', 'products:remove'], roles: [{ id: 'r1', dataScope: 'DEPT' }] },
  u3: { perms: ['products:list'], roles: [{ id: 'r2', dataScope: 'SELF' }] },
};

test('全链：契约→表→C05 装配→CrudClient→A03→A01，六动作/权限/数据范围/错误/审计', async () => {
  const table = defineTable(tableFromContract(contract));
  const source = createMemoryDataSource({ table });
  const { app, audits } = buildStack({ source, table, users: { ...users, u2: { ...users.u2, deptId: 'd1', depts: [{ id: 'd1', ancestors: '' }, { id: 'd2', ancestors: 'd1' }] } } });
  const admin = new CrudClient({ baseUrl: '/api', resource: 'products', fetchImpl: makeFetch(app, 'admin') });
  const deptUser = new CrudClient({ baseUrl: '/api', resource: 'products', fetchImpl: makeFetch(app, 'u2') });
  const selfUser = new CrudClient({ baseUrl: '/api', resource: 'products', fetchImpl: makeFetch(app, 'u3') });

  const created = await admin.add({ name: '铜线', sku: 'CU-1', price: '12.5', active: false, meta: { tags: ['a'] }, ownerId: 'u2', deptId: 'd1' });
  assert.equal(created.id, 'p1');
  assert.equal(created.price, 12.5);
  assert.equal(created.active, false);
  assert.deepEqual(created.meta, { tags: ['a'] });
  assert.equal(created.version, 1);
  assert.equal(created.status, 'draft');
  assert.equal(audits.at(-1).action, 'add');

  await admin.add({ name: '开关', sku: 'SW-2', price: 30, ownerId: 'u9', deptId: 'd1' });
  await admin.add({ name: '灯带', sku: 'LED-3', price: 40, ownerId: 'u3', deptId: 'd2' });

  const page = await deptUser.page({ page: 1, pageSize: 10 });
  assert.equal(page.total, 2, 'DEPT 角色看到 d1 两条，不看到 d2');
  assert.deepEqual(new Set(page.rows.map((r) => r.sku)), new Set(['CU-1', 'SW-2']));
  const selfPage = await selfUser.page({});
  assert.equal(selfPage.total, 1, 'SELF 只看自己');
  assert.equal(selfPage.rows[0].sku, 'LED-3');
  await assert.rejects(() => deptUser.info('p3'), (e) => e instanceof CrudRequestError && e.status === 403);
  await assert.rejects(() => selfUser.add({ name: 'x', sku: 'X-9', price: 1, ownerId: 'u3' }), (e) => e instanceof CrudRequestError && e.status === 403);

  const info = await admin.info('p1');
  assert.equal(info.sku, 'CU-1');
  await assert.rejects(() => admin.add({ name: '重复', sku: 'CU-1', price: 1, ownerId: 'u2' }), (e) => e instanceof CrudRequestError && e.status === 400 && /已存在/.test(e.fields.sku));
  await assert.rejects(() => admin.add({ name: '天价', sku: 'T-1', price: 60000, ownerId: 'u2' }), (e) => e instanceof CrudRequestError && e.status === 422 && e.code === 'RULE_VIOLATION');
  await assert.rejects(() => admin.info('missing'), (e) => e instanceof CrudRequestError && e.status === 404);

  const updated = await admin.update('p1', { price: 22.5, status: 'on' }, { version: 1 });
  assert.equal(updated.version, 2);
  assert.equal(updated.price, 22.5);
  await assert.rejects(() => admin.update('p1', { price: 99 }, { version: 1 }), (e) => e instanceof ClientConflictError && e.status === 409);

  // A03 通用状态：加载分页 + 新增表单错误回填 + 更新/删除失效
  const store = createAppStore();
  await store.dispatch(loadCrudPage({ key: 'products', client: admin, query: { page: 1, pageSize: 10 } }));
  assert.equal(store.getState().resources.products.total, 3);
  assert.equal(store.getState().resources.products.rows.length, 3);
  await assert.rejects(() => store.dispatch(createCrudRecord({ client: admin, values: { name: '坏', sku: 'CU-1', price: 1, ownerId: 'u2' }, key: 'products' })));
  assert.match(store.getState().form.fields.sku.error, /已存在/);
  const createdViaStore = await store.dispatch(createCrudRecord({ client: admin, values: { name: '插座', sku: 'SK-4', price: 8, ownerId: 'u2' }, key: 'products' }));
  assert.equal(createdViaStore.id, 'p4');
  assert.equal(store.getState().resources.products.status, 'idle');
  await store.dispatch(updateCrudRecord({ client: admin, id: 'p4', values: { price: 9 }, version: 1, key: 'products' }));
  await store.dispatch(deleteCrudRecord({ client: admin, id: 'p4', version: 2, key: 'products' }));
  await assert.rejects(() => admin.info('p4'), (e) => e instanceof CrudRequestError && e.status === 404);

  // A01：按契约与权限投影/渲染
  const view = buildCrudView(contract, { can: (permission) => permission === 'products:list' || permission === 'products:add' });
  const html = renderCrudTable(view, { status: 'success', rows: page.rows, total: page.total });
  assert.match(html, /铜线/);
  assert.match(html, /data-action="create"/);
  assert.doesNotMatch(html, /data-action="delete"/);
  assert.doesNotMatch(html, /<script|style=|on[a-z]+=/i);
});

test('双存储等价：同一契约+用例，内存与 SQLite(REAL/布尔/JSON/乐观锁) 行为一致', async () => {
  const def = tableFromContract(contract);
  const table = defineTable(def);
  const memory = createMemoryDataSource({ table });
  const sql = createSqliteStore();
  await sql.exec(tableCreateSql(table), []);
  const sqlite = createSqlDataSource({ sql, table });
  try {
    const run = async (source) => {
      let seq = 0;
      let now = 2000;
      const module = defineCrudModule(contract, {
        source,
        ids: { newId: () => `k${++seq}` },
        clock: { now: () => (now += 10) },
        policy: {
          can: () => true,
          scope: () => ({ allScope: true, userId: null, deptIds: [] }),
        },
        guards,
        audit: { record: () => {} },
      });
      const ctx = { user: { id: 'admin' } };
      await module.add(ctx, { name: '铜线', sku: 'K-1', price: 12.5, active: false, meta: { a: 1 }, ownerId: 'u1', deptId: 'd1' });
      await module.add(ctx, { name: '开关', sku: 'K-2', price: 20, active: true, ownerId: 'u1', deptId: 'd1' });
      await module.add(ctx, { name: '灯带', sku: 'K-3', price: 30, active: true, ownerId: 'u9', deptId: 'd2' });
      const page = await module.page(ctx, { page: 1, pageSize: 2, sort: { field: 'price', direction: 'desc' } });
      const keyword = await module.page(ctx, { keyword: '开关' });
      const updated = await module.update(ctx, { id: 'k1', values: { price: 13.75, active: true, meta: { a: 2 } }, version: 1 });
      let conflict = null;
      try { await module.update(ctx, { id: 'k1', values: { price: 14 }, version: 1 }); } catch (e) { conflict = e.name; }
      let dup = null;
      try { await module.add(ctx, { name: '重复', sku: 'K-2', price: 1, ownerId: 'u1' }); } catch (e) { dup = e.status; }
      const removed = await module.remove(ctx, { id: 'k3', version: 1 });
      const after = await module.page(ctx, { pageSize: 10 });
      return {
        page: { rows: page.rows, total: page.total, page: page.page, pageSize: page.pageSize },
        keyword: keyword.rows.map((r) => r.sku),
        updated,
        conflict,
        dup,
        removed,
        after: after.rows.map((r) => ({ id: r.id, sku: r.sku, price: r.price, active: r.active, meta: r.meta, version: r.version, createdAt: r.createdAt, updatedAt: r.updatedAt })),
      };
    };
    const memResult = await run(memory);
    const sqlResult = await run(sqlite);
    assert.equal(sqlResult.after.find((r) => r.sku === 'K-1').price, 13.75, 'REAL 列保留小数');
    assert.equal(sqlResult.page.rows.find((r) => r.sku === 'K-2').price, 20, 'REAL 列整数价格');
    assert.equal(sqlResult.updated.active, true, '布尔列往返');
    assert.deepEqual(sqlResult.updated.meta, { a: 2 }, 'JSON 列往返');
    assert.equal(sqlResult.conflict, 'ConflictError');
    assert.equal(sqlResult.dup, 400);
    assert.deepEqual(sqlResult, memResult);
  } finally {
    sql.close();
  }
});