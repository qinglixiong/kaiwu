/**
 * C05 路由层单测：StoreRegistry / 路由表投影 / 读写分离 / 多租户隔离 / 跨库约束（全用假端口，不启数据库）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STORE_KINDS,
  createCrossStorePolicy,
  createSourceResolver,
  createStoreRegistry,
  defineRoutes,
} from '../src/routing.mjs';
import { isCompositionError } from '../src/errors.mjs';
import { runQueryInMemory } from '../../../D_domain/D04_value_object/src/query-kernel.mjs';

function createFakeSource(label, seed = []) {
  const rows = new Map(seed.map((r) => [r.id, { ...r }]));
  const calls = [];
  const source = {
    fields: ['id', 'title', 'tenantId', 'dept'],
    calls,
    rows,
    async get(id) { calls.push([label, 'get', id]); return rows.has(id) ? { ...rows.get(id) } : null; },
    async list(query = {}) {
      calls.push([label, 'list', query.where]);
      let out = [...rows.values()];
      for (const [k, v] of Object.entries(query.where ?? {})) out = out.filter((r) => r[k] === v);
      return { rows: out.map((r) => ({ ...r })) };
    },
    async save(entity, options) { calls.push([label, 'save', entity.id, options?.expectVersion]); rows.set(entity.id, { ...entity }); },
    async remove(id) { calls.push([label, 'remove', id]); rows.delete(id); },
    async select(spec) {
      calls.push([label, 'select', spec.filters]);
      const { rows: matched } = runQueryInMemory([...rows.values()], { ...spec, limit: 1000 });
      return { rows: matched, engine: 'sql' };
    },
    async transaction(work) {
      calls.push([label, 'transaction']);
      return work(source);
    },
  };
  return source;
}

test('StoreRegistry：命名唯一、kind 受控、engine 必填、落实 Capacity 与端口判空', () => {
  assert.deepEqual([...STORE_KINDS], ['primary', 'cache', 'search', 'event', 'object', 'archive', 'replica']);
  assert.throws(() => createStoreRegistry([]), (e) => isCompositionError(e) && e.code === 'NO_STORES');
  const src = createFakeSource('primary');
  assert.throws(() => createStoreRegistry([{ name: 'p', kind: 'primary', engine: 'mem', source: src }, { name: 'p', kind: 'primary', engine: 'mem', source: src }]), (e) => e.code === 'STORE_DUPLICATE');
  assert.throws(() => createStoreRegistry([{ name: 'p', kind: 'nope', engine: 'mem', source: src }]), (e) => e.code === 'STORE_KIND_INVALID');
  assert.throws(() => createStoreRegistry([{ name: 'p', kind: 'primary', engine: '', source: src }]), (e) => e.code === 'STORE_ENGINE_INVALID');
  assert.throws(() => createStoreRegistry([{ name: 'p', kind: 'primary', engine: 'mem', source: { get() {} } }]), (e) => e.code === 'STORE_SOURCE_INVALID');
  assert.throws(() => createStoreRegistry([{ name: 'p', kind: 'primary', engine: 'mem' }]), (e) => e.code === 'STORE_EMPTY');

  const cache = { get: () => null, set: () => {}, invalidate: () => {} };
  const registry = createStoreRegistry([
    { name: 'primary', kind: 'primary', engine: 'sqlite', source: src },
    { name: 'cache', kind: 'cache', engine: 'memory', ports: { cache } },
  ]);
  assert.deepEqual(registry.names(), ['primary', 'cache']);
  assert.equal(registry.has('primary'), true);
  assert.equal(registry.has('ghost'), false);
  assert.equal(registry.kindOf('cache'), 'cache');
  assert.equal(registry.engineOf('primary'), 'sqlite');
  assert.deepEqual(registry.descriptorOf('primary').capabilities, ['dataSource']);
  assert.deepEqual(registry.descriptorOf('cache').capabilities, ['cache']);
  assert.equal(Object.isFrozen(registry.descriptorOf('primary')), true);
  assert.equal(registry.portOf('cache', 'cache'), cache);
  assert.equal(registry.portOf('primary', 'cache'), undefined, '未启用端口判空为 undefined');
  assert.equal(registry.sourceOf('cache'), undefined, '非数据源 store 没有 DataSource，调用方判空');
  assert.throws(() => registry.sourceOf('ghost'), (e) => e.code === 'STORE_NOT_FOUND');
});

test('路由表：校验后编译只读投影，未知 store / 未知集合一律拒绝（不做隐式回退）', () => {
  const src = createFakeSource('primary');
  const registry = createStoreRegistry([{ name: 'primary', kind: 'primary', engine: 'mem', source: src }]);
  assert.throws(() => defineRoutes(null, registry), (e) => e.code === 'ROUTES_INVALID');
  assert.throws(() => defineRoutes({ a: {} }, registry), (e) => e.code === 'ROUTE_STORE_MISSING');
  assert.throws(() => defineRoutes({ a: { store: 'ghost' } }, registry), (e) => e.code === 'ROUTE_STORE_UNKNOWN');
  assert.throws(() => defineRoutes({ a: { store: 'primary', tenantKey: '  ' } }, registry), (e) => e.code === 'ROUTE_TENANT_KEY_INVALID');

  const routes = defineRoutes({ notes: 'primary', audit: { readStore: 'primary', writeStore: 'primary', tenantKey: 'tenantId' } }, registry);
  assert.deepEqual(routes.names(), ['notes', 'audit']);
  assert.equal(routes.has('notes'), true);
  assert.equal(routes.readStoreOf('notes'), 'primary');
  assert.equal(routes.writeStoreOf('notes'), 'primary');
  assert.equal(routes.tenantKeyOf('audit'), 'tenantId');
  assert.equal(routes.readStoreOf('audit'), 'primary');
  assert.equal(routes.writeStoreOf('audit'), 'primary');
  assert.throws(() => routes.require('ghost'), (e) => e.code === 'ROUTE_NOT_FOUND');
});

test('解析器：按路由选 store；读写分离未指定意图时返回分流门面；未知集合报错', async () => {
  const primary = createFakeSource('primary', [{ id: 'n1', title: '主库旧值', tenantId: 't1' }]);
  const replica = createFakeSource('replica', [{ id: 'n1', title: '从库读值', tenantId: 't1' }]);
  const registry = createStoreRegistry([
    { name: 'primary', kind: 'primary', engine: 'sql', source: primary },
    { name: 'replica', kind: 'replica', engine: 'sql-replica', source: replica },
  ]);
  const routes = defineRoutes({ notes: { readStore: 'replica', writeStore: 'primary' }, simple: 'primary' }, registry);
  const source = createSourceResolver({ registry, routes });

  assert.throws(() => source('ghost'), (e) => e.code === 'ROUTE_NOT_FOUND');
  assert.throws(() => source('simple', { intent: 'sideways' }), (e) => e.code === 'ROUTE_HINT_INVALID');
  assert.throws(() => source(''), (e) => e.code === 'COLLECTION_INVALID');

  const split = source('notes');
  assert.equal((await split.get('n1')).title, '从库读值', '读走 readStore');
  await split.save({ id: 'n2', title: '新值', tenantId: 't1' });
  assert.equal(primary.calls.some(([s, op]) => s === 'primary' && op === 'save'), true, '写走 writeStore');
  assert.equal(replica.rows.has('n2'), false, '写没有落到 readStore');
  await split.remove('n2');
  assert.equal(replica.rows.has('n2'), false);
  assert.equal(primary.calls.filter(([s, op]) => s === 'primary' && op === 'remove').length, 1, '删除走 writeStore');

  const readOnly = source('notes', { intent: 'read' });
  assert.equal((await readOnly.get('n1')).title, '从库读值', '明确读意图直返 readStore 源');
  const writeOnly = source('notes', { intent: 'write' });
  await writeOnly.save({ id: 'n3', title: '直写', tenantId: 't1' });
  assert.equal(primary.rows.has('n3'), true, '明确写意图直返 writeStore 源');

  const direct = source('simple');
  assert.equal((await direct.get('n1')).title, '主库旧值', '读写同 store 直返该源');
});

test('多租户路由：缺租户拒绝；读/写/查询/删除均带租户边界，跨租户访问显式拒绝', async () => {
  const seed = [
    { id: 'a1', title: '甲的1', tenantId: 'tA', dept: 'eng' },
    { id: 'a2', title: '甲的2', tenantId: 'tA', dept: 'ops' },
    { id: 'b1', title: '乙的1', tenantId: 'tB', dept: 'eng' },
  ];
  const src = createFakeSource('shared', seed);
  const registry = createStoreRegistry([{ name: 'primary', kind: 'primary', engine: 'mem', source: src }]);
  const routes = defineRoutes({ notes: { store: 'primary', tenantKey: 'tenantId' } }, registry);
  const source = createSourceResolver({ registry, routes });

  assert.throws(() => source('notes'), (e) => e.code === 'TENANT_REQUIRED');
  assert.throws(() => source('notes', { tenant: '   ' }), (e) => e.code === 'TENANT_REQUIRED');

  const tenantA = source('notes', { tenant: 'tA' });
  const listed = await tenantA.list();
  assert.deepEqual(listed.rows.map((r) => r.id).sort(), ['a1', 'a2'], '列表只返回本租户数据');

  assert.equal((await tenantA.get('a1')).title, '甲的1', '本租户可按 id 读');
  assert.equal(await tenantA.get('missing'), null, '不存在返回 null');
  await assert.rejects(() => tenantA.get('b1'), (e) => e.code === 'TENANT_FORBIDDEN', '跨租户按 id 读被拒绝');

  await tenantA.save({ id: 'a3', title: '甲的新', tenantId: 'tA' });
  assert.equal(src.rows.get('a3').tenantId, 'tA');
  await assert.rejects(() => tenantA.save({ id: 'x', title: '冒充乙', tenantId: 'tB' }), (e) => e.code === 'TENANT_FORBIDDEN', '冒用他租户写入被拒绝');

  await tenantA.remove('a1');
  assert.equal(src.rows.has('a1'), false, '本租户可删本租户数据');
  await assert.rejects(() => tenantA.remove('b1'), (e) => e.code === 'TENANT_FORBIDDEN', '跨租户删除被拒绝');
  assert.equal(src.rows.has('b1'), true, '被拒绝的跨租户删除没有生效');

  const selected = await tenantA.select({ filters: [{ field: 'dept', op: 'eq', value: 'eng' }] });
  assert.deepEqual(selected.rows, [], '查询按租户过滤后再筛选（原甲的 eng 行已删，新行无 dept）');
  const selectCall = src.calls.find(([s, op]) => s === 'shared' && op === 'select');
  assert.ok(selectCall, '可选 select 能力透传到 store');
  assert.ok(selectCall[2].some((f) => f.field === 'tenantId' && f.op === 'eq' && f.value === 'tA'), '查询已注入租户过滤');
  assert.ok(selectCall[2].some((f) => f.field === 'dept' && f.value === 'eng'), '原查询条件保留');

  const noTenantField = createStoreRegistry([{ name: 'primary', kind: 'primary', engine: 'mem', source: { ...createFakeSource('x'), fields: ['id', 'title'] } }]);
  const noTenantRoutes = defineRoutes({ notes: { store: 'primary', tenantKey: 'tenantId' } }, noTenantField);
  assert.throws(() => createSourceResolver({ registry: noTenantField, routes: noTenantRoutes })('notes', { tenant: 'tA' }), (e) => e.code === 'TENANT_KEY_NOT_QUERYABLE');
});

test('跨库约束：allow_relation 默认禁止、显式成对放行；allow_migrate 按写 store 路由', () => {
  const src = createFakeSource('primary');
  const registry = createStoreRegistry([
    { name: 'primary', kind: 'primary', engine: 'sql', source: src },
    { name: 'archive', kind: 'archive', engine: 'sql', source: createFakeSource('archive') },
  ]);
  const routes = defineRoutes({ notes: 'primary', archived_notes: { readStore: 'primary', writeStore: 'archive' } }, registry);
  const strict = createCrossStorePolicy({ routes });
  assert.equal(strict.allowRelation('primary', 'primary'), true, '同 store 关系允许');
  assert.equal(strict.allowRelation('primary', 'archive'), false, '跨 store 关系默认禁止');
  assert.equal(strict.migrateStoreOf('archived_notes'), 'archive', '迁移按写 store 路由');
  assert.equal(strict.migrateStoreOf('notes'), 'primary');
  const relaxed = createCrossStorePolicy({ routes, allowedRelations: [['primary', 'archive']] });
  assert.equal(relaxed.allowRelation('primary', 'archive'), true, '显式声明后放行');
  assert.equal(relaxed.allowRelation('archive', 'primary'), true, '成对双向放行');
  assert.equal(relaxed.allowRelation('primary', 'object'), false, '未声明关系仍禁止');
  assert.throws(() => createCrossStorePolicy({ routes, allowedRelations: [['only-one']] }), (e) => e.code === 'RELATION_PAIR_INVALID');
});

test('组合场景：读写分离 + 多租户同时生效（读走从库带租户边界、写走主库带租户校验、事务内同样隔离）', async () => {
  const primary = createFakeSource('primary', [
    { id: 'p1', title: '主库-甲', tenantId: 'tA' },
    { id: 'p2', title: '主库-乙', tenantId: 'tB' },
  ]);
  const replica = createFakeSource('replica', [
    { id: 'p1', title: '从库-甲', tenantId: 'tA' },
    { id: 'p2', title: '从库-乙', tenantId: 'tB' },
  ]);
  const registry = createStoreRegistry([
    { name: 'primary', kind: 'primary', engine: 'sql', source: primary },
    { name: 'replica', kind: 'replica', engine: 'sql-read', source: replica },
  ]);
  const routes = defineRoutes({ notes: { readStore: 'replica', writeStore: 'primary', tenantKey: 'tenantId' } }, registry);
  const source = createSourceResolver({ registry, routes });
  assert.throws(() => source('notes'), (e) => e.code === 'TENANT_REQUIRED', '读写分离路由同样要求租户');

  const tenantA = source('notes', { tenant: 'tA' });
  assert.equal((await tenantA.get('p1')).title, '从库-甲', '读走 readStore 且只见本租户');
  await assert.rejects(() => tenantA.get('p2'), (e) => e.code === 'TENANT_FORBIDDEN', '从库跨租户读被拒绝');
  assert.deepEqual((await tenantA.list()).rows.map((r) => r.id), ['p1'], '从库列表只返回本租户');

  await tenantA.save({ id: 'p3', title: '甲新写', tenantId: 'tA' });
  assert.equal(primary.rows.get('p3').tenantId, 'tA', '写入落 writeStore 且带本租户');
  assert.equal(replica.rows.has('p3'), false, '写入不落 readStore');
  await assert.rejects(() => tenantA.save({ id: 'x', title: '冒充', tenantId: 'tB' }), (e) => e.code === 'TENANT_FORBIDDEN', '写侧冒用他租户被拒绝');

  await tenantA.transaction(async (tx) => {
    await assert.rejects(() => tx.get('p2'), (e) => e.code === 'TENANT_FORBIDDEN', '事务内跨租户读同样被拒绝');
    await tx.save({ id: 'p4', title: '事务内甲写', tenantId: 'tA' });
  });
  assert.equal(primary.rows.get('p4')?.tenantId, 'tA', '事务走 writeStore 且带租户边界');
  assert.equal(replica.calls.some(([s, op]) => s === 'replica' && op === 'transaction'), false, '事务不在从库上开');
});