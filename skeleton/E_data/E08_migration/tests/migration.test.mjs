/** E08 迁移层：单库幂等/校验和/失败回滚/可回滚 down + 多 store allow_migrate 路由（各记各账、跳过不建表）。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMigrationRouter,
  defineMigration,
  planMigrations,
  rollbackMigrations,
  runMigrations,
  runMigrationsAcrossStores,
  validateMigrations,
} from '../src/index.mjs';
import { createSqliteStore } from '../../E04_persistence/src/sqlite.mjs';
import { createStoreRegistry, createRouteTable } from '../../E01_repository/src/index.mjs';
import { MemoryDataSource } from '../../E04_persistence/src/memory.mjs';

function baseMigrations() {
  return [
    defineMigration({
      id: '001-init',
      checksum: 'sha-init',
      up: (tx) => tx.exec('CREATE TABLE notes (id TEXT PRIMARY KEY, title TEXT NOT NULL)'),
      down: (tx) => tx.exec('DROP TABLE notes'),
    }),
    defineMigration({
      id: '002-score',
      checksum: 'sha-score',
      up: (tx) => tx.exec('ALTER TABLE notes ADD COLUMN score INTEGER'),
      down: (tx) => tx.exec('ALTER TABLE notes DROP COLUMN score'),
    }),
  ];
}

async function tables(sql) {
  return (await sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")).map((r) => r.name);
}

test('defineMigration / validateMigrations：注册前一次性校验 id/重复/乱序/up/down', () => {
  assert.throws(() => defineMigration({ id: 'bad id', up: () => {} }), /迁移 id 不合法/);
  assert.throws(() => defineMigration({ id: 'x' }), /缺 up/);
  assert.throws(() => defineMigration({ id: 'x', up: () => {}, down: 1 }), /down 必须是函数/);
  assert.throws(() => defineMigration({ id: 'x', up: () => {}, checksum: '' }), /checksum/);
  assert.throws(() => defineMigration({ id: 'x', up: () => {}, stores: 'main' }), /stores 必须是/);
  const m = defineMigration({ id: '001', up: () => {} });
  assert.equal(m.checksum, '001');
  assert.equal(m.description, '001');
  assert.equal(Object.isFrozen(m), true);
  assert.throws(() => validateMigrations([m, defineMigration({ id: '001', up: () => {} })]), /重复/);
  assert.throws(() => validateMigrations([
    defineMigration({ id: '002', up: () => {} }),
    defineMigration({ id: '001', up: () => {} }),
  ]), /升序/);
  assert.throws(() => validateMigrations('nope'), /必须是数组/);
});

test('单库迁移：按序执行 → 幂等重跑 skipped → 校验和改动拒绝', async () => {
  const sql = createSqliteStore();
  let ts = 1000;
  const migrations = baseMigrations();
  const first = await runMigrations(sql, { migrations, now: () => (ts += 1) });
  assert.deepEqual(first, { applied: ['001-init', '002-score'], skipped: [] });
  assert.ok((await tables(sql)).includes('notes'));
  assert.ok((await sql.exec('PRAGMA table_info(notes)')).some((c) => c.name === 'score'));

  const second = await runMigrations(sql, { migrations, now: () => (ts += 1) });
  assert.deepEqual(second, { applied: [], skipped: ['001-init', '002-score'] });
  const history = await sql.exec('SELECT id, checksum, applied_at FROM schema_migrations ORDER BY id');
  assert.deepEqual(history, [
    { id: '001-init', checksum: 'sha-init', applied_at: 1001 },
    { id: '002-score', checksum: 'sha-score', applied_at: 1002 },
  ]);

  const tampered = baseMigrations();
  tampered[0] = defineMigration({ id: '001-init', checksum: 'sha-CHANGED', up: tampered[0].up });
  await assert.rejects(() => runMigrations(sql, { migrations: tampered }), /校验和不一致/);

  const plan = await planMigrations(sql, { migrations });
  assert.deepEqual(plan.pending, []);
  assert.deepEqual(plan.applied.map((a) => a.id), ['001-init', '002-score']);
  assert.deepEqual(plan.unknown, []);
  const plan2 = await planMigrations(sql, { migrations: [
    ...migrations,
    defineMigration({ id: '003-new', up: (tx) => tx.exec('CREATE TABLE extra (id TEXT PRIMARY KEY)') }),
  ] });
  assert.deepEqual(plan2.pending, ['003-new']);
});

test('单库迁移：失败整步回滚（无半写、不写历史记录），修复后可继续', async () => {
  const sql = createSqliteStore();
  const migrations = [
    ...baseMigrations(),
    defineMigration({
      id: '003-broken',
      up: async (tx) => {
        await tx.exec("INSERT INTO notes (id, title) VALUES ('half', '半写')");
        throw new Error('boom in 003');
      },
    }),
  ];
  await assert.rejects(() => runMigrations(sql, { migrations }), /迁移 003-broken 执行失败：boom in 003/);
  const applied = await sql.exec('SELECT id FROM schema_migrations ORDER BY id');
  assert.deepEqual(applied.map((r) => r.id), ['001-init', '002-score'], '失败迁移不得写历史记录');
  assert.equal((await sql.exec("SELECT COUNT(*) AS n FROM notes WHERE id = 'half'"))[0].n, 0, '失败迁移内写入必须回滚');

  const fixed = [...baseMigrations(), defineMigration({
    id: '003-broken',
    up: (tx) => tx.exec('CREATE TABLE extra (id TEXT PRIMARY KEY)'),
  })];
  const retry = await runMigrations(sql, { migrations: fixed });
  assert.deepEqual(retry, { applied: ['003-broken'], skipped: ['001-init', '002-score'] });
  assert.ok((await tables(sql)).includes('extra'));
});

test('单库回滚：最新 down 恢复并删记录；缺 down/未知迁移拒绝', async () => {
  const sql = createSqliteStore();
  const migrations = baseMigrations();
  await runMigrations(sql, { migrations });
  const r1 = await rollbackMigrations(sql, { migrations, count: 1 });
  assert.deepEqual(r1, { rolledBack: ['002-score'] });
  assert.ok(!(await sql.exec('PRAGMA table_info(notes)')).some((c) => c.name === 'score'), '列已回滚');
  assert.deepEqual((await sql.exec('SELECT id FROM schema_migrations')).map((r) => r.id), ['001-init']);

  // 再回滚 001（表删除）
  const r2 = await rollbackMigrations(sql, { migrations, to: '000' });
  assert.deepEqual(r2, { rolledBack: ['001-init'] });
  assert.ok(!(await tables(sql)).includes('notes'));
  assert.equal((await sql.exec('SELECT COUNT(*) AS n FROM schema_migrations'))[0].n, 0);

  // 缺 down 拒绝
  const noDown = [defineMigration({ id: '001-only-up', up: (tx) => tx.exec('CREATE TABLE t (id TEXT)') })];
  await runMigrations(sql, { migrations: noDown });
  await assert.rejects(() => rollbackMigrations(sql, { migrations: noDown }), /未提供 down/);
  // 未知迁移（脚本清单缺失）拒绝回滚
  await assert.rejects(() => rollbackMigrations(sql, { migrations: [] }), /未知迁移/);

  // 回滚失败整步回滚（down 抛错不改历史）
  const badDown = [defineMigration({
    id: '001-bad-down',
    up: (tx) => tx.exec('CREATE TABLE t2 (id TEXT)'),
    down: async (tx) => { await tx.exec('DROP TABLE t2'); throw new Error('down failed'); },
  })];
  const sql2 = createSqliteStore();
  await runMigrations(sql2, { migrations: badDown });
  await assert.rejects(() => rollbackMigrations(sql2, { migrations: badDown }), /回滚失败：down failed/);
  assert.ok((await tables(sql2)).includes('t2'), 'down 失败必须回滚 DDL');
  assert.equal((await sql2.exec('SELECT COUNT(*) AS n FROM schema_migrations'))[0].n, 1, 'down 失败不得删历史记录');
});

function makeMultiEnv() {
  const sqlA = createSqliteStore();
  const sqlB = createSqliteStore();
  const registry = createStoreRegistry();
  registry.registerDataStore(
    { name: 'main', kind: 'primary', engine: 'sqlite', capabilities: ['data-source', 'sql', 'migrate'] },
    { events: new MemoryDataSource() },
    { sqlStore: sqlA },
  );
  registry.registerDataStore(
    { name: 'archive', kind: 'archive', engine: 'sqlite', capabilities: ['sql', 'migrate'] },
    { events: new MemoryDataSource() },
    { sqlStore: sqlB },
  );
  registry.registerDataStore(
    { name: 'no-capability', kind: 'primary', engine: 'sqlite', capabilities: ['data-source'] },
    { events: new MemoryDataSource() },
    { sqlStore: createSqliteStore() },
  );
  registry.registerPort({ name: 'cache', kind: 'cache', engine: 'memory', capabilities: ['cache'] }, {});
  const routes = createRouteTable([
    { collection: 'notes', storeName: 'main' },
    { aggregate: 'order', storeName: 'archive' },
  ], { registry });
  return { sqlA, sqlB, registry, routes };
}

test('多库迁移：按路由表默认只迁写库，各 store 独立 schema_migrations，无 sql 能力的 store 被忽略', async () => {
  const { sqlA, sqlB, registry, routes } = makeMultiEnv();
  const migrations = [
    defineMigration({ id: '001-init', stores: ['main', 'archive'], up: (tx) => tx.exec('CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY)') }),
    defineMigration({ id: '002-notes', collection: 'notes', up: (tx) => tx.exec('CREATE TABLE notes (id TEXT PRIMARY KEY)') }),
    defineMigration({ id: '003-orders', aggregate: 'order', up: (tx) => tx.exec('CREATE TABLE orders (id TEXT PRIMARY KEY)') }),
    defineMigration({ id: '004-archive', stores: ['archive'], up: (tx) => tx.exec('CREATE TABLE archive_meta (id TEXT PRIMARY KEY)') }),
  ];
  const report = await runMigrationsAcrossStores({ registry, routes, migrations, now: () => 42 });
  assert.deepEqual(Object.keys(report.stores).sort(), ['archive', 'main'], '只含声明 sql/migrate 能力且有 sqlStore 的 store');
  assert.deepEqual(report.stores.main, {
    applied: ['001-init', '002-notes'],
    skipped: [],
    skippedByRouter: ['003-orders', '004-archive'],
  });
  assert.deepEqual(report.stores.archive, {
    applied: ['001-init', '003-orders', '004-archive'],
    skipped: [],
    skippedByRouter: ['002-notes'],
  });

  assert.deepEqual((await sqlA.exec('SELECT id FROM schema_migrations ORDER BY id')).map((r) => r.id), ['001-init', '002-notes']);
  assert.deepEqual((await sqlB.exec('SELECT id FROM schema_migrations ORDER BY id')).map((r) => r.id), ['001-init', '003-orders', '004-archive']);
  assert.ok((await tables(sqlA)).includes('notes'));
  assert.ok(!(await tables(sqlA)).includes('orders'));
  assert.ok((await tables(sqlB)).includes('orders'));
  assert.ok((await tables(sqlB)).includes('archive_meta'));
  assert.ok(!(await tables(sqlB)).includes('notes'));

  // 重跑幂等：各 store 各自 skipped
  const again = await runMigrationsAcrossStores({ registry, routes, migrations });
  assert.deepEqual(again.stores.main.applied, []);
  assert.deepEqual(again.stores.main.skipped, ['001-init', '002-notes']);
  assert.deepEqual(again.stores.archive.applied, []);
  assert.deepEqual(again.stores.archive.skipped, ['001-init', '003-orders', '004-archive']);
});

test('多库迁移：显式 allowMigrate 优先于 stores 与路由表；全被拒绝的 store 不建历史表', async () => {
  const { sqlA, sqlB, registry, routes } = makeMultiEnv();
  const migrations = [
    defineMigration({ id: '010-default', up: (tx) => tx.exec('CREATE TABLE t10 (id TEXT)') }),
    defineMigration({ id: '011-main-only', stores: ['main'], up: (tx) => tx.exec('CREATE TABLE t11 (id TEXT)') }),
  ];
  const router = createMigrationRouter({
    routes,
    allowMigrate(store, migration) {
      if (migration.id === '010-default') return store.name === 'archive';
      if (migration.id === '011-main-only') return store.name === 'archive' ? true : undefined; // archive 显式 true 覆盖 stores 白名单
      return undefined;
    },
  });
  const report = await runMigrationsAcrossStores({ registry, routes, migrations, router });
  assert.deepEqual(report.stores.main, { applied: ['011-main-only'], skipped: [], skippedByRouter: ['010-default'] });
  assert.deepEqual(report.stores.archive, { applied: ['010-default', '011-main-only'], skipped: [], skippedByRouter: [] });
  assert.ok((await tables(sqlA)).includes('t11'));
  assert.ok(!(await tables(sqlA)).includes('t10'));
  assert.ok((await tables(sqlB)).includes('t10'));

  // 全被拒绝：store 不动库（不建 schema_migrations）
  const sqlC = createSqliteStore();
  const registry2 = createStoreRegistry();
  registry2.registerDataStore(
    { name: 'main', kind: 'primary', engine: 'sqlite', capabilities: ['sql'] },
    { events: new MemoryDataSource() },
    { sqlStore: sqlC },
  );
  const denyAll = createMigrationRouter({ allowMigrate: () => false });
  const report2 = await runMigrationsAcrossStores({
    registry: registry2,
    migrations: [defineMigration({ id: '001-x', up: (tx) => tx.exec('CREATE TABLE x (id TEXT)') })],
    router: denyAll,
  });
  assert.deepEqual(report2.stores.main, { applied: [], skipped: [], skippedByRouter: ['001-x'] });
  assert.deepEqual(await tables(sqlC), [], '被路由全部跳过的 store 不得建任何表');
});

test('多库迁移：失败带 store 归因，continueOnError 时可隔离继续', async () => {
  const { sqlA, sqlB, registry, routes } = makeMultiEnv();
  const makeBoom = (failingStore) => [defineMigration({
    id: '005-boom',
    up: async (tx) => {
      if (tx === failingStore) throw new Error('main 库炸了');
      await tx.exec('CREATE TABLE t5 (id TEXT)');
    },
  })];
  const migrations = makeBoom(sqlA);
  await assert.rejects(
    () => runMigrationsAcrossStores({ registry, routes, migrations }),
    (error) => {
      assert.match(error.message, /main 库炸了/);
      assert.equal(error.store, 'main');
      assert.ok(error.report.stores.main);
      return true;
    },
  );
  assert.ok(!(await tables(sqlA)).includes('t5'), '失败的 store 回滚干净');

  // 新环境 + continueOnError：main 记录错误，archive 继续成功
  const env2 = makeMultiEnv();
  const report = await runMigrationsAcrossStores({
    registry: env2.registry,
    routes: env2.routes,
    migrations: makeBoom(env2.sqlA),
    continueOnError: true,
  });
  assert.match(report.stores.main.error, /main 库炸了/);
  assert.deepEqual(report.stores.archive.applied, ['005-boom']);
  assert.ok((await tables(env2.sqlB)).includes('t5'));
});

test('多库迁移：migration 引用未登记路由时配置错误显式报错', async () => {
  const { registry, routes } = makeMultiEnv();
  const router = createMigrationRouter({ routes });
  assert.throws(() => router.allowMigrate(registry.descriptor('main'), defineMigration({
    id: '009-unknown-route',
    collection: 'ghost',
    up: () => {},
  })), /路由未登记/);
});