import test from 'node:test';
import assert from 'node:assert/strict';
import { createCrudApplication, createStoreRegistry, defineRoutes } from '../src/index.mjs';
import { defineResourceContract, actionsOf } from '#b07';

function makeContract(name = 'products') {
  return defineResourceContract({
    name,
    title: name === 'products' ? '商品' : '备注',
    fields: [
      { name: 'name', label: '名称', type: 'string', required: true, query: 'like', searchable: true },
      { name: 'sku', label: '编码', type: 'string', unique: true },
      { name: 'price', label: '售价', type: 'number', min: 0 },
      { name: 'ownerId', label: '归属人', type: 'string', query: 'eq' },
      { name: 'deptId', label: '部门', type: 'string' },
      ...(name === 'products' ? [{ name: 'tenantId', label: '租户', type: 'string', readonly: true, list: false, form: false }] : []),
    ],
    timestamps: true,
    audit: true,
    dataScope: { ownerField: 'ownerId', deptField: 'deptId' },
  });
}

function fakeSource(fields) {
  const rows = new Map();
  return {
    rows,
    fields,
    async get(id) { return rows.has(id) ? structuredClone(rows.get(id)) : null; },
    async list(query = {}) {
      let out = [...rows.values()];
      for (const [k, v] of Object.entries(query.where ?? {})) out = out.filter((r) => r[k] === v);
      return { rows: out.map((r) => structuredClone(r)) };
    },
    async save(entity) { rows.set(entity.id, structuredClone(entity)); },
    async remove(id) { rows.delete(id); },
  };
}

function setup() {
  const products = makeContract('products');
  const notes = makeContract('notes');
  const source = fakeSource(['id', 'name', 'sku', 'price', 'ownerId', 'deptId', 'tenantId', 'createdAt', 'updatedAt', 'version']);
  const registry = createStoreRegistry([{ name: 'main', kind: 'primary', engine: 'memory', source }]);
  const routes = defineRoutes({
    products: { store: 'main', tenantKey: 'tenantId' },
    notes: { store: 'main' },
  }, registry);
  let seq = 0;
  const audits = [];
  const app = createCrudApplication({
    contracts: [products, notes],
    registry,
    routes,
    ids: { newId: () => `id${++seq}` },
    clock: { now: () => 5000 },
    policy: {
      can: (user, permission) => user.perms === '*' || user.perms.includes(permission),
      scope: () => ({ allScope: true, userId: null, deptIds: [] }),
    },
    audit: { record: (entry) => audits.push(entry) },
    resolveActor: (req) => (req.headers?.['x-user'] ? { id: req.headers['x-user'], perms: req.headers['x-perms'] ?? '*' } : null),
    resolveTenant: (req) => req.headers?.['x-tenant'],
  });
  return { app, source, audits, products, notes };
}

const h = (tenant, user = 'u1', perms = '*') => ({
  headers: { 'x-user': user, 'x-perms': perms, ...(tenant ? { 'x-tenant': tenant } : {}) },
});

test('装配根：契约→选源→C01→协议，租户自动落章且跨租户拒绝', async () => {
  const { app, audits, products, notes } = setup();
  assert.deepEqual(app.contracts(), ['products', 'notes']);
  assert.deepEqual(app.actions().products, actionsOf(products));

  let r = await app.handle({ action: 'api/products/add', ...h('t1'), body: { name: '铜线', sku: 'CU-1', price: 12.5, ownerId: 'u1' } });
  assert.equal(r.status, 200);
  assert.equal(r.body.id, 'id1');
  assert.equal(r.body.tenantId, 't1');
  assert.equal(audits.at(-1).resource, 'products');

  r = await app.handle({ action: 'api/products/add', ...h('t1'), body: { name: '线卡', sku: 'CU-2', price: 2, ownerId: 'u1', tenantId: 't2' } });
  assert.equal(r.status, 400, '端侧伪造租户字段被只读校验拦截');
  assert.match(r.body.fields.tenantId, /不可修改/);

  r = await app.handle({ action: 'api/products/page', ...h('t1'), body: {} });
  assert.equal(r.status, 200);
  assert.equal(r.body.total, 1);
  r = await app.handle({ action: 'api/products/page', ...h('t2'), body: {} });
  assert.equal(r.status, 200);
  assert.equal(r.body.total, 0);

  r = await app.handle({ action: 'api/products/info', ...h('t2'), body: { id: 'id1' } });
  assert.equal(r.status, 403);
  assert.equal(r.body.code, 'TENANT_FORBIDDEN');

  r = await app.handle({ action: 'api/products/page', body: {} });
  assert.equal(r.status, 401);
  assert.equal(r.body.code, 'UNAUTHORIZED');

  r = await app.handle({ action: 'api/products/page', headers: { 'x-user': 'u1' }, body: {} });
  assert.equal(r.status, 403);
  assert.equal(r.body.code, 'TENANT_REQUIRED');

  r = await app.handle({ action: 'api/unknown/page', ...h('t1'), body: {} });
  assert.equal(r.status, 404);
  assert.equal(r.body.code, 'ACTION_UNKNOWN');

  r = await app.handle({ action: 'api/notes/add', headers: { 'x-user': 'u1' }, body: { name: '通用备注', sku: 'N-1', price: 1, ownerId: 'u1' } });
  assert.equal(r.status, 200, '非租户资源不需要租户头');

  r = await app.handle({ action: 'api/products/page', ...h('t1'), body: { filters: { name: '铜' } } });
  assert.equal(r.status, 200);
  assert.equal(r.body.total, 1);
});

test('装配根：权限不足透传 403，配置错误 fail-fast', async () => {
  const { app } = setup();
  let r = await app.handle({ action: 'api/notes/add', ...h(null, 'u2', 'notes:list'), body: { name: 'x', sku: 'X-1', price: 1, ownerId: 'u2' } });
  assert.equal(r.status, 403);
  assert.equal(r.body.code, 'FORBIDDEN');

  const products = makeContract('products');
  const source = fakeSource(['id', 'name', 'sku', 'price', 'ownerId', 'deptId', 'tenantId', 'createdAt', 'updatedAt']);
  const registry = createStoreRegistry([{ name: 'main', engine: 'memory', source }]);
  const routes = defineRoutes({ products: { store: 'main' } }, registry);
  const base = {
    contracts: [products], registry, routes,
    ids: { newId: () => 'x' },
    clock: { now: () => 1 },
    policy: { can: () => true, scope: () => ({ allScope: true, userId: null, deptIds: [] }) },
    audit: { record: () => {} },
    resolveActor: () => ({ id: 'u1' }),
  };
  assert.throws(() => createCrudApplication({ ...base, contracts: [] }), /资源契约/);
  assert.throws(() => createCrudApplication({ ...base, contracts: [products, products] }), /重复/);
  assert.throws(() => createCrudApplication({ ...base, registry: null }), /StoreRegistry/);
  assert.throws(() => createCrudApplication({ ...base, routes: null }), /defineRoutes/);
  assert.throws(() => createCrudApplication({ ...base, policy: null }), /policy/);
  assert.throws(() => createCrudApplication({ ...base, resolveActor: null }), /resolveActor/);
});