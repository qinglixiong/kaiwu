import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defineCrudModule,
  NotFoundError,
  UnauthorizedError,
  ForbiddenError,
  ValidationError,
  RuleViolationError,
} from '../src/index.mjs';
import { ConflictError } from '#d06';

function contractOf(overrides = {}) {
  return {
    schema: 'resource-contract/1',
    name: 'products',
    collection: 'products',
    title: '商品',
    permissionPrefix: 'products',
    fields: [
      { name: 'name', label: '名称', type: 'string', required: true, readonly: false, unique: false, list: true, form: true, query: 'like', sortable: true, searchable: true, maxLength: 20 },
      { name: 'sku', label: '编码', type: 'string', required: true, readonly: false, unique: true, list: true, form: true, query: 'eq', sortable: true, searchable: false },
      { name: 'price', label: '售价', type: 'number', required: true, readonly: false, unique: false, list: true, form: true, query: false, sortable: true, searchable: false, min: 0 },
      { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'on'], required: false, readonly: false, unique: false, list: true, form: true, query: 'eq', sortable: true, searchable: false, default: 'draft' },
      { name: 'ownerId', label: '归属人', type: 'string', required: true, readonly: false, unique: false, list: true, form: true, query: 'eq', sortable: true, searchable: false },
      { name: 'deptId', label: '部门', type: 'string', required: false, readonly: false, unique: false, list: true, form: true, query: 'eq', sortable: true, searchable: false },
      { name: 'secret', label: '内部备注', type: 'string', required: false, readonly: true, unique: false, list: false, form: false, query: false, sortable: false, searchable: false },
    ],
    guards: ['priceRule'],
    timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
    audit: true,
    pageSize: 2,
    maxPageSize: 10,
    defaultSort: { field: 'id', direction: 'asc' },
    dataScope: { ownerField: 'ownerId', deptField: 'deptId' },
    ...overrides,
  };
}

function createFakeSource({ versioned = true } = {}) {
  const rows = new Map();
  const calls = [];
  return {
    rows,
    calls,
    fields: ['id', 'name', 'sku', 'price', 'status', 'ownerId', 'deptId', 'secret', 'createdAt', 'updatedAt', 'version'],
    async get(id) { calls.push(['get', id]); return rows.has(id) ? structuredClone(rows.get(id)) : null; },
    async list() { calls.push(['list']); return { rows: [...rows.values()].map((r) => structuredClone(r)) }; },
    async save(entity, options = {}) {
      calls.push(['save', entity.id, options.expectVersion]);
      const current = rows.get(entity.id) ?? null;
      const copy = structuredClone(entity);
      if (versioned) {
        if (current) {
          if (options.expectVersion !== undefined && options.expectVersion !== current.version) {
            throw new ConflictError(`期望 ${options.expectVersion} 实际 ${current.version}`, options.expectVersion, current.version);
          }
          copy.version = current.version + 1;
        } else {
          copy.version = 1;
        }
        entity.version = copy.version;
      }
      rows.set(entity.id, copy);
    },
    async remove(id) { calls.push(['remove', id]); rows.delete(id); },
  };
}

function build(overrides = {}, deps = {}) {
  const source = deps.source ?? createFakeSource();
  let now = 1000;
  let seq = 0;
  const audits = [];
  const guards = {
    priceRule: ({ input, action }) => {
      if (action !== 'remove' && input.price !== undefined && input.price > 10000) return '售价不能超过 10000';
      if (action === 'remove' && input?.force !== true && false) return 'x';
      return null;
    },
    ...(deps.guards ?? {}),
  };
  const scopes = {
    admin: { allScope: true, userId: null, deptIds: [] },
    u2: { allScope: false, userId: 'u2', deptIds: ['d1'] },
    u3: { allScope: false, userId: 'u3', deptIds: [] },
  };
  const policy = deps.policy ?? {
    can: (user, permission) => user.perms.includes('*') || user.perms.includes(permission),
    scope: (user) => scopes[user.id] ?? { allScope: false, userId: user.id, deptIds: [] },
  };
  const contract = contractOf(overrides);
  const module = defineCrudModule(contract, {
    source,
    ids: { newId: () => `p${++seq}` },
    clock: { now: () => (now += 10) },
    policy,
    guards,
    audit: { record: (entry) => audits.push(entry) },
    ...deps,
  });
  return { module, source, audits, guards, policy, contract };
}

const admin = { id: 'admin', perms: ['*'] };
const editor = { id: 'u2', perms: ['products:list', 'products:add', 'products:update', 'products:remove'] };
const reader = { id: 'u3', perms: ['products:list'] };

test('新增：校验→守卫→唯一→ID/时间戳→审计；默认值/只读/未知字段', async () => {
  const { module, audits } = build();
  const created = await module.add({ user: admin }, { name: '铜线', sku: 'CU-1', price: '12.5', ownerId: 'u2', deptId: 'd1' });
  assert.equal(created.id, 'p1');
  assert.equal(created.price, 12.5);
  assert.equal(created.status, 'draft');
  assert.equal(created.createdAt, 1010);
  assert.equal(created.updatedAt, 1010);
  assert.equal(created.version, 1);
  assert.equal('secret' in created, false);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].action, 'add');
  assert.equal(audits[0].user, 'admin');
  assert.deepEqual(audits[0].after, created);

  await assert.rejects(() => module.add({ user: admin }, { name: '铜线', price: 1, ownerId: 'u2' }), (e) => e instanceof ValidationError && /编码/.test(e.fields.sku));
  await assert.rejects(() => module.add({ user: admin }, { name: '铜线', sku: 'CU-2', price: 20000, ownerId: 'u2' }), (e) => e instanceof RuleViolationError && e.status === 422 && /10000/.test(e.message));
  await assert.rejects(() => module.add({ user: admin }, { name: '铝线', sku: 'CU-1', price: 2, ownerId: 'u2' }), (e) => e instanceof ValidationError && /已存在/.test(e.fields.sku));
  await assert.rejects(() => module.add({ user: admin }, { name: '铝线', sku: 'CU-3', price: 2, ownerId: 'u2', secret: 'hack' }), (e) => e instanceof ValidationError && /不可修改/.test(e.fields.secret));
  await assert.rejects(() => module.add({ user: admin }, { name: '铝线', sku: 'CU-4', price: 2, ownerId: 'u2', evil: 1 }), (e) => e instanceof ValidationError && /不支持/.test(e.fields.evil));
});

test('查询：分页总数、筛选、关键字、排序、数据范围 OR（本人或部门）', async () => {
  const { module } = build();
  await module.add({ user: admin }, { name: '铜线 1', sku: 'CU-1', price: 10, ownerId: 'u2', deptId: 'd1' });
  await module.add({ user: admin }, { name: '开关 2', sku: 'SW-2', price: 20, ownerId: 'u9', deptId: 'd1' });
  await module.add({ user: admin }, { name: '灯带 3', sku: 'LED-3', price: 30, ownerId: 'u3', deptId: 'd2' });

  const page = await module.page({ user: admin }, { page: 1, pageSize: 2, sort: { field: 'price', direction: 'desc' } });
  assert.equal(page.total, 3);
  assert.equal(page.page, 1);
  assert.equal(page.pageSize, 2);
  assert.deepEqual(page.rows.map((r) => r.sku), ['LED-3', 'SW-2']);

  const filtered = await module.page({ user: admin }, { filters: { status: 'draft', name: '铜' } });
  assert.deepEqual(filtered.rows.map((r) => r.sku), ['CU-1']);
  const keyword = await module.page({ user: admin }, { keyword: '开关' });
  assert.deepEqual(keyword.rows.map((r) => r.sku), ['SW-2']);

  const deptView = await module.page({ user: editor }, { pageSize: 10 });
  assert.equal(deptView.total, 2, 'u2 属于 d1：应看到 d1 两条 + 自己名下，不看到 u3/d2');
  assert.deepEqual(new Set(deptView.rows.map((r) => r.sku)), new Set(['CU-1', 'SW-2']));

  const selfView = await module.page({ user: reader }, {});
  assert.deepEqual(selfView.rows.map((r) => r.sku), ['LED-3']);
  const list = await module.list({ user: reader }, { limit: 10 });
  assert.deepEqual(list.rows.map((r) => r.sku), ['LED-3']);
});

test('权限与范围：未登录 401、无权限 403、范围外记录不可见/不可改删', async () => {
  const { module } = build();
  const p = await module.add({ user: admin }, { name: '灯带', sku: 'LED-1', price: 30, ownerId: 'u3', deptId: 'd2' });
  await assert.rejects(() => module.page({ user: null }, {}), UnauthorizedError);
  await assert.rejects(() => module.add({ user: reader }, { name: 'x', sku: 'X', price: 1, ownerId: 'u3' }), ForbiddenError);
  await assert.rejects(() => module.info({ user: editor }, { id: p.id }), ForbiddenError);
  await assert.rejects(() => module.update({ user: editor }, { id: p.id, values: { price: 1 } }), ForbiddenError);
  await assert.rejects(() => module.remove({ user: editor }, { id: p.id }), ForbiddenError);
  await assert.rejects(() => module.info({ user: admin }, { id: 'nope' }), NotFoundError);
  await assert.rejects(() => module.info({ user: admin }, {}), ValidationError);
  const ok = await module.info({ user: reader }, { id: p.id });
  assert.equal(ok.id, 'p1');
});

test('更新：部分更新、唯一排除自身、乐观锁 409、时间戳与审计', async () => {
  const { module, audits } = build();
  const a = await module.add({ user: admin }, { name: '铜线', sku: 'CU-1', price: 10, ownerId: 'u2' });
  const b = await module.add({ user: admin }, { name: '开关', sku: 'SW-2', price: 20, ownerId: 'u2' });
  const updated = await module.update({ user: admin }, { id: a.id, values: { price: 15.5, status: 'on' }, version: 1 });
  assert.equal(updated.price, 15.5);
  assert.equal(updated.status, 'on');
  assert.equal(updated.version, 2);
  assert.ok(updated.updatedAt > a.updatedAt);
  assert.equal(audits.at(-1).action, 'update');
  assert.equal(audits.at(-1).before.version, 1);

  await assert.rejects(() => module.update({ user: admin }, { id: a.id, values: { price: 1 }, version: 1 }), ConflictError);
  await assert.rejects(() => module.update({ user: admin }, { id: a.id, values: { sku: 'SW-2' } }), (e) => e instanceof ValidationError && /已存在/.test(e.fields.sku));
  const sameSku = await module.update({ user: admin }, { id: a.id, values: { sku: 'CU-1', name: '铜线 新版' } });
  assert.equal(sameSku.sku, 'CU-1');
  await assert.rejects(() => module.update({ user: admin }, { id: a.id, values: { name: '' } }), (e) => e instanceof ValidationError && /必填/.test(e.fields.name));
  await assert.rejects(() => module.update({ user: admin }, { id: a.id, values: {} }), ValidationError);
  await assert.rejects(() => module.update({ user: admin }, { id: b.id, values: { price: 99999 } }), RuleViolationError);
});

test('删除：权限/范围/版本/守卫/审计；未版本化源也可用', async () => {
  const { module, audits } = build();
  const a = await module.add({ user: admin }, { name: '铜线', sku: 'CU-1', price: 10, ownerId: 'u2' });
  await assert.rejects(() => module.remove({ user: admin }, { id: a.id, version: 9 }), ConflictError);
  const result = await module.remove({ user: admin }, { id: a.id, version: 1 });
  assert.deepEqual(result, { ok: true, id: a.id });
  assert.equal(audits.at(-1).action, 'remove');
  assert.equal(audits.at(-1).after, null);
  await assert.rejects(() => module.info({ user: admin }, { id: a.id }), NotFoundError);

  const unversioned = build({}, { source: createFakeSource({ versioned: false }) });
  const row = await unversioned.module.add({ user: admin }, { name: '无版本', sku: 'NV-1', price: 1, ownerId: 'u2' });
  const up = await unversioned.module.update({ user: admin }, { id: row.id, values: { price: 2 }, version: 5 });
  assert.equal(up.price, 2);
  await unversioned.module.remove({ user: admin }, { id: row.id, version: 99 });
  assert.equal(await unversioned.source.get(row.id), null);
});

test('装配 fail-fast 与无可用范围分支时 fail-closed', async () => {
  const contract = contractOf();
  const source = createFakeSource();
  const base = {
    source,
    ids: { newId: () => 'x' },
    policy: { can: () => true, scope: () => ({ allScope: true, userId: null, deptIds: [] }) },
    guards: { priceRule: () => null },
    clock: { now: () => 1 },
    audit: { record: () => {} },
  };
  assert.throws(() => defineCrudModule(null, base), /契约/);
  assert.throws(() => defineCrudModule(contract, { ...base, source: null }), /DataSource/);
  assert.throws(() => defineCrudModule(contract, { ...base, ids: null }), /ids/);
  assert.throws(() => defineCrudModule(contract, { ...base, policy: { can: () => true } }), /scope/);
  assert.throws(() => defineCrudModule(contract, { ...base, audit: null }), /audit/);
  assert.throws(() => defineCrudModule(contract, { ...base, clock: null }), /clock/);
  assert.throws(() => defineCrudModule(contract, { ...base, guards: {} }), /守卫/);

  const noScopeFields = contractOf({ dataScope: { ownerField: 'missingOwner', deptField: 'missingDept' } });
  const module = defineCrudModule(noScopeFields, {
    ...base,
    policy: { can: () => true, scope: () => ({ allScope: false, userId: 'u1', deptIds: ['d1'] }) },
  });
  await module.add({ user: admin }, { name: '孤岛', sku: 'A-1', price: 1, ownerId: 'u1' });
  const page = await module.page({ user: admin }, {});
  assert.equal(page.rows.length, 0, '无法表达数据范围时返回空集，不泄露');
  assert.equal(page.engine, 'empty');
  const list = await module.list({ user: admin }, {});
  assert.equal(list.rows.length, 0);
});