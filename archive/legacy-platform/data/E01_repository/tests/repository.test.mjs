/**
 * E01 仓储层测试：
 *  1) 复用 E04 DataSource 契约套件，对「经 bindRepositories 绑定的仓储」跑同一契约（memory / sqlite 两种装法）
 *  2) 路由表单一源投影、按聚合绑定、换装、读写分离、租户路由拒绝、能力判空透出、C05 形状互通
 * 运行：node --test data/E01_repository/tests/repository.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RepositoryError,
  bindRepositories,
  createRepository,
  createStoreRegistry,
  defineRepositoryRoutes,
} from '../src/index.mjs';
import {
  createMemoryDataSource,
  createSqlDataSource,
  createSqliteStore,
} from '#e04';
import {
  contractTable,
  createContractTable,
  defineDataSourceContractTests,
  seedNotes,
} from '../../E04_persistence/tests/contract-suite.mjs';
import { createSqliteStore as newSqliteStore } from '#e04';
import { querySource } from '#d04';

// ---------- 1) 契约套件：仓储实现 DataSource 端口形状（换装只换 store 绑定） ----------

defineDataSourceContractTests({
  name: 'E01 仓储(memory)',
  expectedEngine: 'memory',
  supports: { transaction: true, versionedWrites: true },
  createSource: async () => {
    const storeSource = createMemoryDataSource({ table: contractTable });
    const bindings = bindRepositories({
      stores: [{ name: 'main', kind: 'primary', engine: 'memory', source: storeSource }],
      routes: { notes: { store: 'main' } },
    });
    return { source: bindings.repositoryOf('notes') };
  },
});

defineDataSourceContractTests({
  name: 'E01 仓储(sqlite)',
  expectedEngine: 'sql',
  supports: { transaction: true, versionedWrites: true },
  createSource: async () => {
    const sql = createSqliteStore();
    await createContractTable(sql);
    const storeSource = createSqlDataSource({ sql, table: contractTable });
    const bindings = bindRepositories({
      stores: [{ name: 'main', kind: 'primary', engine: 'sqlite', source: storeSource }],
      routes: { notes: { store: 'main' } },
    });
    return { source: bindings.repositoryOf('notes'), close: () => sql.close() };
  },
});

// ---------- 2) 绑定、路由单一源与换装 ----------

test('按聚合绑定：路由表编译一次为只读投影；未登记聚合/stores 直接报错不隐式回退', async () => {
  const mem = createMemoryDataSource({ table: contractTable });
  const bindings = bindRepositories({
    stores: [{ name: 'main', engine: 'memory', source: mem }],
    routes: { notes: { store: 'main' } },
  });
  assert.deepEqual(bindings.aggregates(), ['notes']);
  assert.equal(bindings.repositoryOf('notes'), bindings.repositoryOf('notes'), '同一聚合返回同一仓储实例');
  assert.equal(bindings.repositoryOf('notes').aggregateName, 'notes');
  assert.equal(bindings.routes.names()[0], 'notes');
  assert.equal(bindings.routes.readStoreOf('notes'), 'main');
  assert.equal(bindings.routes.writeStoreOf('notes'), 'main');
  assert.equal(Object.isFrozen(bindings.routes.require('notes')), true);
  assert.throws(() => bindings.repositoryOf('orders'), (e) => e instanceof RepositoryError && e.code === 'REPOSITORY_NOT_BOUND');

  assert.throws(
    () => bindRepositories({ stores: [{ name: 'main', engine: 'memory', source: mem }], routes: { notes: { store: 'ghost' } } }),
    (e) => e instanceof RepositoryError && e.code === 'ROUTE_STORE_UNKNOWN',
  );
});

test('路由/注册表校验：重复 store、非法 kind、坏 source、坏聚合名、缺 store、空 stores', () => {
  const mem = createMemoryDataSource({ table: contractTable });
  assert.throws(() => createStoreRegistry([]), (e) => e.code === 'NO_STORES');
  assert.throws(() => createStoreRegistry([{ name: 'a', source: mem }, { name: 'a', source: mem }]), (e) => e.code === 'STORE_DUPLICATE');
  assert.throws(() => createStoreRegistry([{ name: 'a', kind: 'weird', source: mem }]), (e) => e.code === 'STORE_KIND_INVALID');
  assert.throws(() => createStoreRegistry([{ name: 'a', source: { get() {} } }]), (e) => e.code === 'STORE_SOURCE_INVALID');
  assert.throws(() => defineRepositoryRoutes({ 'bad-name': 'a' }), (e) => e.code === 'ROUTE_KEY_INVALID');
  assert.throws(() => defineRepositoryRoutes({ notes: {} }), (e) => e.code === 'ROUTE_STORE_MISSING');
  assert.throws(() => defineRepositoryRoutes({ notes: { store: 'a', tenantKey: ' ' } }), (e) => e.code === 'ROUTE_TENANT_KEY_INVALID');
  assert.throws(() => bindRepositories({ stores: [{ name: 'a', source: mem }], routes: { notes: 'missing' } }), (e) => e.code === 'ROUTE_STORE_UNKNOWN');
  assert.throws(() => bindRepositories({ stores: 'nope', routes: { notes: 'a' } }), (e) => e.code === 'REGISTRY_INVALID');
  assert.throws(() => createRepository({ aggregate: 'bad-name', source: mem }), (e) => e.code === 'AGGREGATE_INVALID');
  assert.throws(() => createRepository({ aggregate: 'notes', source: { get() {} } }), (e) => e.code === 'SOURCE_INVALID');
});

test('层内换装：同一段业务读写代码，只换 stores 绑定（memory → sqlite），结果一致、下推能力自动切换', async () => {
  const business = async (repo) => {
    await repo.save({ id: 'n1', projectId: 'p1', category: 'a', title: '报价单', at: 100, pinned: true, score: 5 });
    await repo.save({ id: 'n2', projectId: 'p1', category: 'b', title: '铜线', at: 150, pinned: false, score: 3 });
    await repo.save({ id: 'n3', projectId: 'p2', category: 'a', title: '开关', at: 200, pinned: false, score: 4 });
    const page = await querySource(repo, { filters: [{ field: 'category', op: 'eq', value: 'a' }], sort: [{ field: 'at', direction: 'desc' }] });
    return page;
  };
  const memoryPage = await business(bindRepositories({
    stores: [{ name: 'main', engine: 'memory', source: createMemoryDataSource({ table: contractTable }) }],
    routes: { notes: 'main' },
  }).repositoryOf('notes'));

  const sql = createSqliteStore();
  try {
    await createContractTable(sql);
    const sqlitePage = await business(bindRepositories({
      stores: [{ name: 'main', engine: 'sqlite', source: createSqlDataSource({ sql, table: contractTable }) }],
      routes: { notes: 'main' },
    }).repositoryOf('notes'));
    assert.equal(memoryPage.engine, 'memory');
    assert.equal(sqlitePage.engine, 'sql');
    assert.deepEqual(sqlitePage.rows, memoryPage.rows);
    assert.equal(sqlitePage.nextCursor, memoryPage.nextCursor);
  } finally {
    sql.close();
  }
});

// ---------- 3) 读写分离 / 租户路由拒绝 / 能力透出 / C05 形状互通 ----------

test('读写分离：读走 readStore、写走 writeStore；事务内读写都切到写源（读己之写）', async () => {
  const readSource = createMemoryDataSource({ table: contractTable });
  await readSource.save(structuredClone(seedNotes[0]));
  const sql = createSqliteStore();
  try {
    await createContractTable(sql);
    const writeSource = createSqlDataSource({ sql, table: contractTable });
    const bindings = bindRepositories({
      stores: [
        { name: 'primary', engine: 'sqlite', source: writeSource },
        { name: 'replica', kind: 'replica', engine: 'memory', source: readSource },
      ],
      routes: { notes: { readStore: 'replica', writeStore: 'primary' } },
    });
    const repo = bindings.repositoryOf('notes');
    assert.deepEqual((await repo.list()).rows.map((r) => r.id), ['n1']);
    await repo.save(structuredClone(seedNotes[1]));
    assert.equal(await repo.get('n2'), null, '读源尚未同步：跨库读源最终一致');
    assert.equal((await writeSource.get('n2')).id, 'n2', '写已落到写源');

    await assert.rejects(
      () => repo.transaction(async (tx) => {
        await tx.save(structuredClone(seedNotes[2]));
        assert.equal((await tx.get('n3')).id, 'n3', '事务内读己之写');
        throw new Error('撤销');
      }),
      /撤销/,
    );
    assert.equal(await writeSource.get('n3'), null, '事务回滚写源不留数据');
    assert.equal(typeof repo.transaction, 'function');
    assert.equal(repo.fields.includes('projectId'), true);
  } finally {
    sql.close();
  }
});

test('租户路由不旁路：带 tenantKey 的路由拒绝直接绑定（必须走 C05 resolver）', () => {
  const mem = createMemoryDataSource({ table: contractTable });
  assert.throws(
    () => bindRepositories({
      stores: [{ name: 'main', engine: 'memory', source: mem }],
      routes: { notes: { store: 'main', tenantKey: 'tenantId' } },
    }),
    (e) => e instanceof RepositoryError && e.code === 'TENANT_ROUTE_REQUIRES_RESOLVER',
  );
  // 已编译投影（C05 形状）同样拒绝
  const compiledLike = {
    names: () => ['notes'],
    require: () => ({ aggregate: 'notes', store: 'main', readStore: 'main', writeStore: 'main', tenantKey: 'tenantId' }),
  };
  assert.throws(
    () => bindRepositories({ stores: [{ name: 'main', source: mem }], routes: compiledLike }),
    (e) => e.code === 'TENANT_ROUTE_REQUIRES_RESOLVER',
  );
});

test('能力诚实透出：fields/transaction/select 仅当底层确有才挂键；无表声明时可用 tables 补 fields', async () => {
  const memWithTable = createMemoryDataSource({ table: contractTable });
  const repoMem = createRepository({ aggregate: 'notes', source: memWithTable });
  assert.equal(typeof repoMem.transaction, 'function');
  assert.equal(typeof repoMem.select, 'undefined');
  assert.equal(typeof repoMem.selectGrouped, 'undefined');
  assert.equal(typeof repoMem.selectKeys, 'undefined');
  assert.equal(typeof repoMem.aggregate, 'undefined', '内存假面没有下推 aggregate 方法');
  assert.equal(Object.isFrozen(repoMem), true);
  assert.deepEqual(repoMem.fields, ['id', 'projectId', 'category', 'title', 'body', 'at', 'pinned', 'score', 'meta', 'version']);

  // 无事务能力的 sql 通用执行器：仓储不假装具备 transaction，但 select 透出
  const raw = newSqliteStore();
  try {
    const sql = { dialect: 'sqlite', exec: (text, params) => raw.exec(text, params) };
    const source = createSqlDataSource({ sql, table: contractTable });
    const repo = createRepository({ aggregate: 'notes', source });
    assert.equal(typeof repo.transaction, 'undefined');
    assert.equal(typeof repo.select, 'function');
  } finally {
    raw.close();
  }

  // source 不带 fields 时由 tables 提供
  const bare = createMemoryDataSource();
  const bindings = bindRepositories({
    stores: [{ name: 'main', source: bare }],
    routes: { notes: 'main' },
    tables: { notes: contractTable },
  });
  assert.equal(bindings.repositoryOf('notes').fields.includes('pinned'), true);
  await assert.rejects(() => bindings.repositoryOf('notes').transaction(123), /回调 work/);
});

test('与 C05 形状互通：接受鸭子类型的注册表与已编译路由（require/names），不复制路由规则', async () => {
  const mem = createMemoryDataSource({ table: contractTable });
  // 模拟 C05 createStoreRegistry 产物形状（不 import C 域，遵守依赖方向门禁）
  const c05LikeRegistry = {
    has: (name) => name === 'main',
    names: () => ['main'],
    sourceOf: (name) => (name === 'main' ? mem : undefined),
    descriptorOf: (name) => ({ name, kind: 'primary', engine: 'memory', capabilities: ['dataSource'] }),
  };
  let requireCalls = 0;
  const c05LikeRoutes = {
    names: () => ['notes'],
    require: (aggregate) => {
      requireCalls += 1;
      assert.equal(aggregate, 'notes');
      return { collection: 'notes', store: 'main', readStore: 'main', writeStore: 'main' };
    },
  };
  const bindings = bindRepositories({ stores: c05LikeRegistry, routes: c05LikeRoutes });
  assert.equal(bindings.registry, c05LikeRegistry);
  assert.equal(bindings.routes, c05LikeRoutes, '已编译路由原样消费，不二次编译');
  const repo = bindings.repositoryOf('notes');
  await repo.save(structuredClone(seedNotes[0]));
  assert.equal((await repo.get('n1')).title, '报价单 1');
  assert.equal(requireCalls, 1, '已编译路由只在绑定时读取一次，不二次编译');
});

test('多实例路由：按聚合分库绑定，读写分离落到指定主/副本，跨聚合实例互不串写；能力标签如实透出', async () => {
  const ordersPrimary = createMemoryDataSource({ table: contractTable });
  const ordersReplica = createMemoryDataSource({ table: contractTable });
  const productsPrimary = createMemoryDataSource({ table: contractTable });

  const registry = createStoreRegistry([
    { name: 'ordersPrimary', kind: 'primary', engine: 'memory', source: ordersPrimary },
    { name: 'ordersReplica', kind: 'replica', engine: 'memory', source: ordersReplica },
    { name: 'productsPrimary', kind: 'primary', engine: 'memory', source: productsPrimary },
  ]);

  const routes = defineRepositoryRoutes({
    orders: { readStore: 'ordersReplica', writeStore: 'ordersPrimary' },
    products: { store: 'productsPrimary' },
  }, registry);

  const bindings = bindRepositories({ stores: registry, routes });
  assert.deepEqual(bindings.aggregates(), ['orders', 'products']);

  const ordersRepo = bindings.repositoryOf('orders');
  const productsRepo = bindings.repositoryOf('products');

  await ordersRepo.save({ id: 'o1', title: '订单 1', pinned: false });
  // 读写分离语义：写落主库，读来自副本；副本初始为空即读不到，不假装副本已同步
  assert.equal(await ordersReplica.get('o1'), null);
  assert.ok(await ordersPrimary.get('o1'));

  await productsRepo.save({ id: 'p1', title: '产品 1', pinned: false });
  assert.equal(await ordersPrimary.get('p1'), null);
  assert.ok(await productsPrimary.get('p1'));

  // 能力标签如实透出：内存源提供事务；不挂 select（无 pushdown 标签），不伪称下推
  const ordersDescriptor = registry.descriptorOf('ordersPrimary');
  assert.ok(ordersDescriptor.capabilities.includes('transaction'));
  assert.ok(!ordersDescriptor.capabilities.includes('pushdown'));

  // 路由到未注册 store 直接报错，不隐式回退
  assert.throws(
    () => defineRepositoryRoutes({ ghost: { store: 'ghostStore' } }, registry),
    /ROUTE_STORE_UNKNOWN|未注册 store/,
  );
});
