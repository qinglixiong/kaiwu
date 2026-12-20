/** E01 仓储层：StoreRegistry + 唯一路由表投影 + 按聚合绑 store + 读写分离 + 租户隔离 + allow_relation + 换 store 0 改动。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TenantIsolationError,
  createRepositories,
  createRepository,
  createRouteTable,
  createSourceResolver,
  createStoreRegistry,
  resolveRoute,
} from '../src/index.mjs';
import { MemoryDataSource } from '../../E04_persistence/src/memory.mjs';
import { createMemoryCache } from '../../E03_cache/src/memory-cache.mjs';
import { aggregateSource, groupedQuerySource, querySource } from '../../E02_orm/src/query-model.mjs';

const FIELDS = ['id', 'title', 'tenantId', 'score'];

function makeMemoryStore(seed = {}) {
  const sources = {};
  for (const [collection, rows] of Object.entries(seed)) {
    sources[collection] = new MemoryDataSource({ fields: FIELDS, seed: rows });
  }
  return {
    get(collection) {
      sources[collection] ??= new MemoryDataSource({ fields: FIELDS });
      return sources[collection];
    },
    raw: sources,
  };
}

function setup() {
  const registry = createStoreRegistry();
  const primary = makeMemoryStore({ notes: [{ id: 'n1', title: '既有', tenantId: 't1', score: 1 }] });
  registry.registerDataStore(
    { name: 'primary', kind: 'primary', engine: 'memory', capabilities: ['data-source', 'transaction'] },
    (collection) => primary.get(collection),
  );
  return { registry, primary };
}

test('StoreRegistry：注册校验（重复名/非法 kind/非法能力/缺实现）+ 数据源与端口分离', () => {
  const registry = createStoreRegistry();
  registry.registerDataStore({ name: 'primary', kind: 'primary', engine: 'memory', capabilities: ['data-source'] }, (c) => new MemoryDataSource({ fields: FIELDS }));
  assert.equal(registry.has('primary'), true);
  assert.deepEqual(registry.names(), ['primary']);
  assert.deepEqual(registry.descriptor('primary'), {
    name: 'primary', kind: 'primary', engine: 'memory', capabilities: ['data-source'],
  });
  assert.equal(Object.isFrozen(registry.descriptor('primary')), true);
  assert.equal(registry.hasCapability('primary', 'data-source'), true);
  assert.throws(() => registry.registerDataStore({ name: 'primary', kind: 'primary', engine: 'memory' }, {}), /重复注册/);
  assert.throws(() => registry.registerPort({ name: 'bad', kind: 'magic', engine: 'x' }, {}), /kind 不合法/);
  assert.throws(() => registry.registerPort({ name: 'bad2', kind: 'cache', engine: 'x', capabilities: [''] }, {}), /capabilities/);
  assert.throws(() => registry.registerPort({ name: 'bad3', kind: 'cache', engine: 'x' }, null), /缺实现/);
  assert.throws(() => registry.registerDataStore({ name: 'bad4', kind: 'primary', engine: 'x' }, 'nope'), /sources 不合法/);
  assert.throws(() => registry.source('missing', 'notes'), /store 未注册/);
  registry.registerPort({ name: 'docs', kind: 'object', engine: 'object' }, { put() {} });
  assert.throws(() => registry.source('docs', 'notes'), /不是数据源/);
  assert.equal(typeof registry.port('docs').put, 'function');
  assert.throws(() => registry.port('primary'), /未注册 port/);
  const ds = registry.source('primary', 'notes');
  assert.equal(typeof ds.get, 'function');
  assert.throws(() => registry.source('primary', 'bad-name'), /集合名不合法/);
});

test('路由表：唯一源 + 投影 + 构建期校验（重复/悬空/未知字段/歧义）', () => {
  const { registry } = setup();
  registry.registerDataStore({ name: 'replica', kind: 'replica', engine: 'memory' }, () => new MemoryDataSource({ fields: FIELDS }));
  registry.registerDataStore({ name: 'ordersStore', kind: 'primary', engine: 'memory' }, () => new MemoryDataSource({ fields: FIELDS }));

  const routes = createRouteTable([
    { collection: 'notes', storeName: 'primary', readStore: 'replica', writeStore: 'primary', tenantKey: 'tenantId' },
    { aggregate: 'order', collection: 'orders', storeName: 'ordersStore' },
  ], {
    registry,
    relations: [{ from: 'primary', to: 'replica', name: 'replica-lag' }],
  });

  assert.equal(Object.isFrozen(routes), true);
  assert.equal(routes.entries.length, 2);
  assert.equal(routes.entries[0].storeName, 'primary');
  assert.equal(routes.byCollection.get('notes').tenantKey, 'tenantId');
  assert.equal(routes.byAggregate.get('order').storeName, 'ordersStore');
  assert.equal(routes.entryForCollection('orders')?.aggregate, 'order');
  assert.deepEqual(routes.usedStores(), ['ordersStore', 'primary', 'replica']);
  assert.deepEqual(routes.forStore('replica').map((e) => e.collection), ['notes']);
  assert.deepEqual(routes.targets(routes.entryForCollection('notes')), { readStore: 'replica', writeStore: 'primary' });
  assert.equal(routes.targetFor(routes.entryForCollection('notes'), 'read'), 'replica');
  assert.equal(routes.targetFor(routes.entryForCollection('notes'), 'write'), 'primary');
  assert.equal(resolveRoute(routes.entryForCollection('notes'), undefined).writeStore, 'primary');
  assert.equal(resolveRoute(routes.entryForCollection('notes'), 'write'), 'primary');
  assert.equal(routes.find('notes').storeName, 'primary');
  assert.equal(routes.find('order').storeName, 'ordersStore');
  assert.equal(routes.find({ aggregate: 'order' }).collection, 'orders');
  assert.equal(routes.find('unknown'), null);
  // 投影是拷贝：改返回值不影响路由表
  const copy = routes.byCollection;
  copy.delete('notes');
  assert.ok(routes.entryForCollection('notes'));

  // allow_relation：同库默认允许；跨库默认拒绝；显式声明无向允许且可按名限定
  assert.equal(routes.allowRelation('primary', 'primary'), true);
  assert.equal(routes.allowRelation('primary', 'ordersStore'), false);
  assert.equal(routes.allowRelation('primary', 'replica'), true);
  assert.equal(routes.allowRelation('replica', 'primary'), true);
  assert.equal(routes.allowRelation('primary', 'replica', 'replica-lag'), true);
  assert.equal(routes.allowRelation('primary', 'replica', 'other'), false);

  assert.throws(() => createRouteTable([], { registry }), /至少需要一行/);
  assert.throws(() => createRouteTable([{ collection: 'notes', storeName: 'ghost' }], { registry }), /未注册 store/);
  assert.throws(() => createRouteTable([{ storeName: 'primary' }], { registry }), /collection 或 aggregate/);
  assert.throws(() => createRouteTable([{ collection: 'notes', storeName: 'primary', extra: 1 }], { registry }), /未知字段/);
  assert.throws(() => createRouteTable([
    { collection: 'notes', storeName: 'primary' },
    { collection: 'notes', storeName: 'replica' },
  ], { registry }), /路由重复/);
  assert.throws(() => createRouteTable([{ aggregate: 'order', storeName: 'primary' }], { registry, relations: [{ from: 'primary', to: 'ghost' }] }), /未注册 store/);

  const ambiguous = createRouteTable([
    { collection: 'note', storeName: 'primary' },
    { aggregate: 'note', storeName: 'replica' },
  ], { registry });
  assert.throws(() => ambiguous.find('note'), /路由歧义/);
  assert.equal(ambiguous.find({ collection: 'note' }).storeName, 'primary');
  assert.equal(ambiguous.find({ aggregate: 'note' }).storeName, 'replica');
});

test('单源 + 仓储：业务函数对 store 无感知，换 memory→sqlite 业务 0 改动', async () => {
  async function businessAddAndRead(repo) {
    await repo.save({ id: 'b1', title: '业务写', tenantId: 't1', score: 7 });
    const got = await repo.get('b1');
    const filtered = await repo.select({ filters: [{ field: 'score', op: 'gte', value: 5 }] });
    const grouped = await repo.selectGrouped({ groupBy: ['tenantId'], metrics: [{ kind: 'count', as: 'n' }] });
    const agg = await repo.aggregate({ metrics: [{ kind: 'sum', field: 'score', as: 'sum' }] });
    return { got, ids: filtered.rows.map((r) => r.id), groups: grouped.groups, sum: agg[0].metrics.sum };
  }

  // 实现 A：memory store
  const regA = createStoreRegistry();
  const dsA = new MemoryDataSource({ fields: FIELDS });
  regA.registerDataStore({ name: 'main', kind: 'primary', engine: 'memory' }, { notes: dsA });
  const routesA = createRouteTable([{ collection: 'notes', storeName: 'main' }], { registry: regA });
  const repoA = createRepository({ collection: 'notes', resolver: createSourceResolver({ registry: regA, routes: routesA }) });
  const outA = await businessAddAndRead(repoA);
  assert.equal(outA.got.title, '业务写');
  assert.deepEqual(outA.ids, ['b1']);
  assert.equal(outA.sum, 7);
  assert.equal(repoA.collectionName, 'notes');
  assert.equal(typeof repoA.transaction, 'function');

  // 实现 B：换 sqlite JSON 行 DataSource，业务函数逐字复用
  const { SqliteDataSource } = await import('../../E04_persistence/src/sqlite.mjs');
  const dsB = new SqliteDataSource({ file: ':memory:', table: 'notes', fields: FIELDS });
  await dsB.init();
  const regB = createStoreRegistry();
  regB.registerDataStore({ name: 'main', kind: 'primary', engine: 'sqlite' }, { notes: dsB });
  const routesB = createRouteTable([{ collection: 'notes', storeName: 'main' }], { registry: regB });
  const repoB = createRepository({ collection: 'notes', resolver: createSourceResolver({ registry: regB, routes: routesB }) });
  const outB = await businessAddAndRead(repoB);
  assert.deepEqual(outB, outA, '换存储引擎后业务函数输出完全一致');

  // 仓储事务：可用且可回滚
  await repoB.transaction(async (tx) => {
    await tx.save({ id: 'b2', title: '事务中', tenantId: 't1', score: 1 });
  });
  assert.equal((await repoB.get('b2')).title, '事务中');
  await assert.rejects(() => repoB.transaction(async (tx) => {
    await tx.save({ id: 'b3', title: '回滚', tenantId: 't1', score: 1 });
    throw new Error('rollback');
  }), /rollback/);
  assert.equal(await repoB.get('b3'), null);
});

test('多源并存：同一应用挂 primary + cache + object 三个 store，路由只绑 primary', async () => {
  const registry = createStoreRegistry();
  const cache = createMemoryCache();
  const objectPort = { async put(key, bytes) { return key.length + bytes.length; } };
  registry.registerDataStore(
    { name: 'primary', kind: 'primary', engine: 'memory', capabilities: ['data-source', 'transaction'] },
    () => new MemoryDataSource({ fields: FIELDS }),
  );
  registry.registerPort({ name: 'cache', kind: 'cache', engine: 'memory', capabilities: ['cache'] }, cache);
  registry.registerPort({ name: 'objects', kind: 'object', engine: 'object', capabilities: ['object'] }, objectPort);
  const routes = createRouteTable([{ collection: 'notes', storeName: 'primary' }], { registry });
  const resolver = createSourceResolver({ registry, routes });

  assert.deepEqual(registry.names(), ['primary', 'cache', 'objects']);
  assert.deepEqual(registry.descriptors().map((d) => d.kind), ['primary', 'cache', 'object']);
  assert.equal(resolver.port('cache', 'notes'), cache);
  assert.equal(resolver.port('objects', 'notes'), objectPort);
  assert.throws(() => resolver.port('cache', 'not-routed'), /未登记路由/);
  const notes = resolver.source('notes');
  await notes.save({ id: 'x1', title: '多源', tenantId: 't1', score: 3 });
  assert.equal((await notes.get('x1')).title, '多源');
  assert.throws(() => resolver.source('unmapped'), /未登记路由/);
  assert.throws(() => resolver.source('notes', { intent: 'sideways' }), /未知读写意图/);
});

test('读写分离：写走 writeStore、读走 readStore，意图可强制读写源，事务内读写走写源', async () => {
  const writeDs = new MemoryDataSource({ fields: FIELDS });
  const readDs = new MemoryDataSource({ fields: FIELDS });
  const registry = createStoreRegistry();
  registry.registerDataStore({ name: 'primary', kind: 'primary', engine: 'memory' }, { notes: writeDs });
  registry.registerDataStore({ name: 'replica', kind: 'replica', engine: 'memory' }, { notes: readDs });
  const routes = createRouteTable([{ collection: 'notes', storeName: 'primary', readStore: 'replica', writeStore: 'primary' }], { registry });
  const resolver = createSourceResolver({ registry, routes });

  const split = resolver.source('notes');
  await split.save({ id: 's1', title: '写库新值', tenantId: 't1', score: 1 });
  assert.equal((await writeDs.get('s1')).title, '写库新值');
  assert.equal(await readDs.get('s1'), null);
  assert.equal(await split.get('s1'), null, '默认读走 replica，尚未同步时读不到');

  // 意图强制
  assert.equal((await resolver.source('notes', { intent: 'write' }).get('s1')).title, '写库新值');
  assert.equal(await resolver.source('notes', { intent: 'read' }).get('s1'), null);
  await readDs.save({ id: 's1', title: '副本已同步', tenantId: 't1', score: 1 });
  assert.equal((await split.get('s1')).title, '副本已同步');
  // 查询能力也走读源
  const q = await querySource(split, { filters: [{ field: 'score', op: 'gte', value: 0 }] });
  assert.deepEqual(q.rows.map((r) => r.title), ['副本已同步']);
  // 事务内读写都走写源（读到自己未提交写），提交后查 replica 仍无
  await split.transaction(async (tx) => {
    await tx.save({ id: 's2', title: '事务写', tenantId: 't1', score: 2 });
    assert.equal((await tx.get('s2')).title, '事务写');
  });
  assert.equal((await writeDs.get('s2')).title, '事务写');
  assert.equal(await readDs.get('s2'), null);
});

test('租户路由：tenantKey 强制盖章与过滤，跨租户 get/save/remove/list/查询全部拒绝', async () => {
  const { registry } = setup();
  const routes = createRouteTable([{ collection: 'notes', storeName: 'primary', tenantKey: 'tenantId' }], { registry });
  const resolver = createSourceResolver({ registry, routes });

  assert.throws(() => resolver.source('notes'), TenantIsolationError);
  assert.throws(() => resolver.source('notes', { tenantKey: '' }), TenantIsolationError);

  const t1 = resolver.source('notes', { tenantKey: 't1' });
  const t2 = resolver.source('notes', { tenantKey: 't2' });
  await t1.save({ id: 'a1', title: 'T1 的笔记', score: 5 });
  await t2.save({ id: 'a2', title: 'T2 的笔记', score: 9 });
  assert.equal((await t1.get('a1')).tenantId, 't1', 'save 自动盖租户章');
  assert.equal((await t2.get('a2')).tenantId, 't2');

  await assert.rejects(() => t2.get('a1'), TenantIsolationError);
  await assert.rejects(() => t2.save({ id: 'a1', title: '篡改', tenantId: 't1' }), TenantIsolationError);
  await assert.rejects(() => t2.remove('a1'), TenantIsolationError);
  await assert.rejects(() => t2.list({ where: { tenantId: 't1' } }), TenantIsolationError);
  await assert.rejects(() => t2.select({ filters: [{ field: 'tenantId', op: 'eq', value: 't1' }] }), TenantIsolationError);

  assert.deepEqual((await t1.list()).rows.map((r) => r.id), ['a1', 'n1']);
  assert.deepEqual((await t2.list()).rows.map((r) => r.id), ['a2']);
  assert.deepEqual((await t1.select({})).rows.map((r) => r.id), ['a1', 'n1']);
  assert.deepEqual((await t2.select({ sort: [{ field: 'score', direction: 'desc' }] })).rows.map((r) => r.id), ['a2']);
  assert.deepEqual((await t1.selectGrouped({ groupBy: ['tenantId'], metrics: [{ kind: 'count' }] })).groups.map((g) => g.keys.tenantId), ['t1']);
  assert.equal((await t2.aggregate({ metrics: [{ kind: 'sum', field: 'score' }] }))[0].metrics.sum_score, 9);
  assert.equal((await t2.selectKeys({})).ids[0], 'a2');

  // 删除只能删自己的
  await t2.remove('a2');
  assert.equal(await t2.get('a2'), null);
  assert.equal((await t1.get('a1')).title, 'T1 的笔记');

  // 白名单缺租户字段时构造隔离源立即报错（配置错不静默）
  const loose = new MemoryDataSource({ fields: ['id', 'title'] });
  const reg2 = createStoreRegistry();
  reg2.registerDataStore({ name: 'p', kind: 'primary', engine: 'memory' }, { notes: loose });
  const routes2 = createRouteTable([{ collection: 'notes', storeName: 'p', tenantKey: 'tenantId' }], { registry: reg2 });
  assert.throws(() => createSourceResolver({ registry: reg2, routes: routes2 }).source('notes', { tenantKey: 't1' }), /不在集合 fields 白名单/);
});

test('按聚合绑 store：createRepositories 按聚合名/集合名取仓储，聚合键与集合键落到正确 store', async () => {
  const registry = createStoreRegistry();
  const notesDs = new MemoryDataSource({ fields: FIELDS });
  const ordersDs = new MemoryDataSource({ fields: FIELDS });
  registry.registerDataStore({ name: 'notesStore', kind: 'primary', engine: 'memory' }, { notes: notesDs });
  registry.registerDataStore({ name: 'ordersStore', kind: 'primary', engine: 'memory' }, { orders: ordersDs });
  const routes = createRouteTable([
    { collection: 'notes', aggregate: 'note', storeName: 'notesStore' },
    { aggregate: 'order', collection: 'orders', storeName: 'ordersStore' },
  ], { registry });
  const repos = createRepositories({ registry, routes });

  const noteRepo = repos.repository('note');
  assert.equal(noteRepo.aggregateName, 'note');
  assert.equal(noteRepo.collectionName, 'notes');
  await noteRepo.save({ id: 'n1', title: '笔记', tenantId: 't1', score: 1 });
  assert.equal((await notesDs.get('n1')).title, '笔记');
  assert.equal(await ordersDs.get('n1'), null);

  const orderRepo = repos.repository('orders');
  assert.equal(orderRepo.aggregateName, 'order');
  await orderRepo.save({ id: 'o1', title: '订单', tenantId: 't1', score: 2 });
  assert.equal((await ordersDs.get('o1')).title, '订单');
  assert.equal(await notesDs.get('o1'), null);
  assert.throws(() => repos.repository('ghost'), /未登记路由/);

  // 聚合仓储复用 E02 查询入口，且按聚合 hint 解析
  const viaAggregate = createRepository({ aggregate: 'order', resolver: repos.resolver });
  const got = await viaAggregate.get('o1');
  assert.equal(got.title, '订单');
  const grouped = await groupedQuerySource(orderRepo, { groupBy: ['tenantId'], metrics: [{ kind: 'count' }] });
  assert.equal(grouped.groups[0].count, 1);
  const agg = await aggregateSource(orderRepo, { metrics: [{ kind: 'sum', field: 'score' }] });
  assert.equal(agg[0].metrics.sum_score, 2);
});