/**
 * E08 迁移层测试：
 *  - validateMigrations / runSchemaMigrations：顺序、校验和、事务回滚不记账、已应用跳过、坏清单拒绝
 *  - ensureSchema：幂等建表补列建索引、保留旧数据、非空无默认值防呆、Postgres 方言信息模式探测（替身）
 *  - migrateStores：按写 store 路由（不碰读副本）、allowMigrate 逐条跳过、非 SQL store 跳过记录、全局迁移、已编译路由兼容
 * 运行：node --test data/E08_migration/tests/migration.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MigrationError,
  ensureSchema,
  migrateStores,
  runSchemaMigrations,
  validateMigrations,
} from '../src/index.mjs';
import { createSqliteStore } from '#e04';
import { defineTable } from '#e02';

async function tableExists(sql, name) {
  const rows = await sql.exec(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`, [name]);
  return rows.length > 0;
}

async function columnNames(sql, table) {
  const rows = await sql.exec(`PRAGMA table_info(${table})`, []);
  return rows.map((row) => String(row.name));
}

function notesTable({ extraColumns = [], ddl = [] } = {}) {
  return defineTable({
    collection: 'notes',
    schema: {
      table: 'c_notes',
      columns: [
        { field: 'title', col: 'title', type: 'TEXT' },
        ...extraColumns,
      ],
      ddl,
    },
  });
}

function ordersTable() {
  return defineTable({
    collection: 'orders',
    schema: { table: 'c_orders', columns: [{ field: 'total', col: 'total', type: 'INTEGER' }] },
  });
}

function profileTable() {
  return defineTable({
    collection: 'profile',
    schema: { table: 'c_profile', columns: [{ field: 'name', col: 'name', type: 'TEXT' }] },
  });
}

test('validateMigrations：id 白名单、重复、升序、up 必须是函数', () => {
  assert.throws(() => validateMigrations('nope'), (e) => e instanceof MigrationError && e.code === 'MIGRATIONS_INVALID');
  assert.throws(() => validateMigrations([{ id: '001 bad', up() {} }]), (e) => e.code === 'MIGRATION_ID_INVALID');
  assert.throws(() => validateMigrations([{ id: '001', up() {} }, { id: '001', up() {} }]), (e) => e.code === 'MIGRATION_ID_DUPLICATE');
  assert.throws(() => validateMigrations([{ id: '002', up() {} }, { id: '001', up() {} }]), (e) => e.code === 'MIGRATION_ORDER_INVALID');
  assert.throws(() => validateMigrations([{ id: '001' }]), (e) => e.code === 'MIGRATION_UP_INVALID');
  assert.equal(validateMigrations([{ id: '001', up() {} }, { id: '002-add', up() {} }]).length, 2);
});

test('runSchemaMigrations：首次执行记账、再跑跳过、校验和篡改拒绝、失败整体回滚不记账', async () => {
  const sql = createSqliteStore();
  try {
    let upCalls = 0;
    const migrations = [
      { id: '001_init', up: async (tx) => { upCalls += 1; await tx.exec('CREATE TABLE todos (id TEXT PRIMARY KEY, title TEXT)', []); } },
      { id: '002_status', checksum: 'sha-abc', up: async (tx) => { upCalls += 1; await tx.exec('ALTER TABLE todos ADD COLUMN status TEXT', []); } },
    ];
    const first = await runSchemaMigrations(sql, { migrations, now: () => 1700000000000 });
    assert.deepEqual(first, { applied: ['001_init', '002_status'], skipped: [] });
    assert.equal(upCalls, 2);
    assert.equal(await tableExists(sql, 'todos'), true);
    assert.deepEqual(await columnNames(sql, 'todos'), ['id', 'title', 'status']);
    const history = await sql.exec('SELECT id, checksum, applied_at FROM schema_migrations ORDER BY id ASC', []);
    assert.deepEqual(history.map((r) => [r.id, r.checksum, Number(r.applied_at)]), [['001_init', '001_init', 1700000000000], ['002_status', 'sha-abc', 1700000000000]]);

    const second = await runSchemaMigrations(sql, { migrations, now: () => 1700000000000 });
    assert.deepEqual(second, { applied: [], skipped: ['001_init', '002_status'] });
    assert.equal(upCalls, 2, '已应用迁移不得重复执行');

    // 校验和篡改：历史迁移不可静默改写
    const tampered = [{ id: '001_init', checksum: 'changed', up: migrations[0].up }, migrations[1]];
    await assert.rejects(() => runSchemaMigrations(sql, { migrations: tampered }), (e) => e instanceof MigrationError && e.code === 'MIGRATION_CHECKSUM_MISMATCH');

    // 失败迁移：up 内的建表与记账在同一事务，回滚后都不留
    const failing = [
      ...migrations,
      {
        id: '003_bad',
        up: async (tx) => {
          await tx.exec('CREATE TABLE half_done (id TEXT PRIMARY KEY)', []);
          throw new Error('故意中途失败');
        },
      },
    ];
    await assert.rejects(() => runSchemaMigrations(sql, { migrations: failing }), /故意中途失败/);
    assert.equal(await tableExists(sql, 'half_done'), false, '失败迁移的 DDL 必须回滚');
    const histAfterFail = await sql.exec(`SELECT id FROM schema_migrations WHERE id = ?`, ['003_bad']);
    assert.equal(histAfterFail.length, 0, '失败迁移不得记账');

    // 修正后同 id 重新执行成功
    const fixed = [
      ...migrations,
      { id: '003_bad', up: async (tx) => { await tx.exec('CREATE TABLE half_done (id TEXT PRIMARY KEY)', []); } },
    ];
    const third = await runSchemaMigrations(sql, { migrations: fixed });
    assert.deepEqual(third, { applied: ['003_bad'], skipped: ['001_init', '002_status'] });
    assert.equal(await tableExists(sql, 'half_done'), true);
  } finally {
    sql.close();
  }
});

test('runSchemaMigrations：无事务能力的 store 仍保证失败不写记录；自定义历史表；坏历史表名拒绝', async () => {
  const raw = createSqliteStore();
  try {
    const sql = { dialect: 'sqlite', exec: (text, params) => raw.exec(text, params) };
    await assert.rejects(
      () => runSchemaMigrations(sql, { migrations: [{ id: '001', up: async (tx) => { await tx.exec('CREATE TABLE t1 (id TEXT)', []); throw new Error('半截'); } }] }),
      /半截/,
    );
    const hist = await raw.exec('SELECT id FROM schema_migrations', []);
    assert.equal(hist.length, 0);
    assert.equal(await tableExists(raw, 't1'), true, '无事务时 DDL 不能回滚（明示限制），但绝不记账');
    const ok = await runSchemaMigrations(raw, {
      historyTable: 'my_migrations',
      migrations: [{ id: '001', up: async (tx) => { await tx.exec('CREATE TABLE t2 (id TEXT)', []); } }],
    });
    assert.deepEqual(ok, { applied: ['001'], skipped: [] });
    assert.equal(await tableExists(raw, 'my_migrations'), true);
    await assert.rejects(() => runSchemaMigrations(raw, { historyTable: 'bad-name; drop', migrations: [] }), (e) => e.code === 'HISTORY_TABLE_INVALID');
  } finally {
    raw.close();
  }
});

test('ensureSchema：幂等建表、保留旧数据补列、补列后建索引（引用新列）、非空无默认值防呆', async () => {
  const sql = createSqliteStore();
  try {
    // v1：建表（带一行旧数据）
    const v1 = notesTable();
    const r1 = await ensureSchema(sql, [v1]);
    assert.deepEqual(r1, { tables: ['c_notes'], addedColumns: 0 });
    await sql.exec('INSERT INTO c_notes (id, title) VALUES (?, ?)', ['n1', '旧数据']);
    const again = await ensureSchema(sql, [v1]);
    assert.deepEqual(again, { tables: ['c_notes'], addedColumns: 0 });
    assert.equal((await sql.exec('SELECT title FROM c_notes WHERE id = ?', ['n1']))[0].title, '旧数据');

    // v2：新增可为空列 status / score 与带默认值的非空列 pinned；索引引用新列 status（必须在补列之后建）
    const v2 = notesTable({
      extraColumns: [
        { field: 'status', col: 'status', type: 'TEXT' },
        { field: 'pinned', col: 'pinned', type: 'INTEGER', notNull: true, default: '0' },
      ],
      ddl: ['CREATE INDEX IF NOT EXISTS idx_c_notes_status ON c_notes (status)'],
    });
    const r2 = await ensureSchema(sql, [v2]);
    assert.deepEqual(r2, { tables: ['c_notes'], addedColumns: 2 });
    assert.deepEqual(await columnNames(sql, 'c_notes'), ['id', 'title', 'status', 'pinned']);
    const row = (await sql.exec('SELECT title, status, pinned FROM c_notes WHERE id = ?', ['n1']))[0];
    assert.equal(row.title, '旧数据', '补列不丢旧数据');
    assert.equal(row.status, null);
    assert.equal(Number(row.pinned), 0, '旧行取默认值');
    const idx = await sql.exec(`SELECT name FROM sqlite_master WHERE type = 'index' AND name = ?`, ['idx_c_notes_status']);
    assert.equal(idx.length, 1);

    // v3：给已有表补 NOT NULL 且无默认值 → 拒绝（破坏性变更走版本化迁移）
    const v3 = notesTable({
      extraColumns: [{ field: 'urgent', col: 'urgent', type: 'INTEGER', notNull: true }],
    });
    await assert.rejects(() => ensureSchema(sql, [v3]), (e) => e instanceof MigrationError && e.code === 'COLUMN_NOT_NULL_WITHOUT_DEFAULT');
    assert.equal((await columnNames(sql, 'c_notes')).includes('urgent'), false);

    // 不支持的方言
    await assert.rejects(() => ensureSchema(sql, [v1], { dialect: 'mysql' }), (e) => e.code === 'DIALECT_UNSUPPORTED');
  } finally {
    sql.close();
  }
});

test('ensureSchema：Postgres 方言走 information_schema 探测（替身验证 SQL 与方言分派）', async () => {
  const executed = [];
  const postgresLike = {
    dialect: 'postgres',
    async exec(text, params = []) {
      executed.push([text, params]);
      if (text.startsWith('SELECT column_name FROM information_schema.columns')) {
        assert.deepEqual(params, ['c_notes']);
        return [{ column_name: 'id' }, { column_name: 'title' }];
      }
      return [];
    },
    async batch(statements) {
      for (const item of statements) await this.exec(item.text, []);
    },
  };
  const table = notesTable({
    extraColumns: [{ field: 'status', col: 'status', type: 'TEXT' }],
    ddl: ['CREATE INDEX IF NOT EXISTS idx_c_notes_status ON c_notes (status)'],
  });
  const result = await ensureSchema(postgresLike, [table]);
  assert.equal(result.addedColumns, 1);
  const sqls = executed.map(([text]) => text);
  assert.equal(sqls[0], 'CREATE TABLE IF NOT EXISTS c_notes (id TEXT PRIMARY KEY, title TEXT, status TEXT)');
  assert.equal(sqls[1], 'SELECT column_name FROM information_schema.columns WHERE table_name = ?');
  assert.equal(sqls[2], 'ALTER TABLE c_notes ADD COLUMN status TEXT');
  assert.equal(sqls[3], 'CREATE INDEX IF NOT EXISTS idx_c_notes_status ON c_notes (status)');
  assert.equal(sqls.some((s) => s.startsWith('PRAGMA')), false, 'Postgres 方言不得使用 SQLite PRAGMA');
});

test('migrateStores：按写 store 路由（不碰读副本）、全局迁移逐 SQL store、非 SQL store 跳过记录、二次执行跳过', async () => {
  const primary = createSqliteStore();
  const archive = createSqliteStore();
  try {
    const report = await migrateStores({
      stores: [
        { name: 'primary', sql: primary },
        { name: 'archive', sql: archive },
        { name: 'replica', kind: 'replica' },
        { name: 'kv', kind: 'cache' },
      ],
      routes: {
        notes: { readStore: 'replica', writeStore: 'primary' },
        orders: { store: 'archive' },
        profile: { store: 'kv' },
      },
      tables: [notesTable(), ordersTable(), profileTable()],
      migrations: [
        { id: '001_note_ext', collection: 'notes', up: async (tx) => { await tx.exec('CREATE TABLE note_extras (id TEXT PRIMARY KEY)', []); } },
        { id: '002_order_ext', collection: 'orders', up: async (tx) => { await tx.exec('CREATE TABLE order_extras (id TEXT PRIMARY KEY)', []); } },
        { id: '003_global', up: async (tx) => { await tx.exec('CREATE TABLE global_marker (id TEXT PRIMARY KEY)', []); } },
        { id: '004_profile_ext', collection: 'profile', up: async () => { throw new Error('非 SQL store 不应执行'); } },
      ],
      now: () => 42,
    });

    const byStore = Object.fromEntries(report.stores.map((s) => [s.store, s]));
    assert.deepEqual(Object.keys(byStore).sort(), ['archive', 'primary']);
    assert.deepEqual(byStore.primary, {
      store: 'primary',
      dialect: 'sqlite',
      tables: { ensured: ['notes'], skippedByPolicy: [] },
      migrations: { applied: ['001_note_ext', '003_global'], skipped: [], skippedByPolicy: [] },
    });
    assert.deepEqual(byStore.archive, {
      store: 'archive',
      dialect: 'sqlite',
      tables: { ensured: ['orders'], skippedByPolicy: [] },
      migrations: { applied: ['002_order_ext', '003_global'], skipped: [], skippedByPolicy: [] },
    });
    assert.deepEqual(report.nonSqlStores, [{ store: 'kv', tables: ['profile'], migrations: ['004_profile_ext'] }]);

    // 写 store 生效、读副本不建表、各自只拿到自己的迁移
    assert.equal(await tableExists(primary, 'c_notes'), true);
    assert.equal(await tableExists(primary, 'c_orders'), false);
    assert.equal(await tableExists(primary, 'note_extras'), true);
    assert.equal(await tableExists(primary, 'order_extras'), false);
    assert.equal(await tableExists(primary, 'global_marker'), true);
    assert.equal(await tableExists(archive, 'c_orders'), true);
    assert.equal(await tableExists(archive, 'c_notes'), false);
    assert.equal(await tableExists(archive, 'order_extras'), true);
    assert.equal(await tableExists(archive, 'note_extras'), false);
    assert.equal(await tableExists(archive, 'global_marker'), true);
    assert.equal(await tableExists(archive, 'c_profile'), false);
    const histPrimary = await primary.exec('SELECT id FROM schema_migrations ORDER BY id ASC', []);
    assert.deepEqual(histPrimary.map((r) => r.id), ['001_note_ext', '003_global']);
    assert.equal(Number((await primary.exec('SELECT applied_at FROM schema_migrations WHERE id = ?', ['001_note_ext']))[0].applied_at), 42);

    // 再来一次：表同步幂等、迁移全部跳过
    const again = await migrateStores({
      stores: [{ name: 'primary', sql: primary }, { name: 'archive', sql: archive }],
      routes: { notes: { store: 'primary' }, orders: 'archive' },
      tables: [notesTable(), ordersTable()],
      migrations: [
        { id: '001_note_ext', collection: 'notes', up: async () => { throw new Error('不应重复执行'); } },
        { id: '002_order_ext', collection: 'orders', up: async () => { throw new Error('不应重复执行'); } },
        { id: '003_global', up: async () => { throw new Error('不应重复执行'); } },
      ],
    });
    const p2 = again.stores.find((s) => s.store === 'primary');
    const a2 = again.stores.find((s) => s.store === 'archive');
    assert.deepEqual(p2.migrations, { applied: [], skipped: ['001_note_ext', '003_global'], skippedByPolicy: [] });
    assert.deepEqual(a2.migrations, { applied: [], skipped: ['002_order_ext', '003_global'], skippedByPolicy: [] });
    assert.deepEqual(p2.tables, { ensured: ['notes'], skippedByPolicy: [] });
  } finally {
    primary.close();
    archive.close();
  }
});

test('migrateStores：allowMigrate（async）逐条跳过表与迁移，跳过项不执行、不建表、记入 skippedByPolicy', async () => {
  const sql = createSqliteStore();
  try {
    const decided = [];
    const report = await migrateStores({
      stores: [{ name: 'primary', sql }],
      routes: { notes: 'primary', orders: 'primary' },
      tables: [notesTable(), ordersTable()],
      migrations: [
        { id: '001_note_ext', collection: 'notes', up: async (tx) => { await tx.exec('CREATE TABLE note_extras (id TEXT PRIMARY KEY)', []); } },
        { id: '002_order_ext', collection: 'orders', up: async (tx) => { await tx.exec('CREATE TABLE order_extras (id TEXT PRIMARY KEY)', []); } },
        { id: '003_global', up: async (tx) => { await tx.exec('CREATE TABLE global_marker (id TEXT PRIMARY KEY)', []); } },
      ],
      async allowMigrate(store, target) {
        decided.push([store, target.kind, target.collection ?? target.migration.id]);
        if (target.kind === 'table' && target.collection === 'orders') return false;
        if (target.kind === 'migration' && target.migration.id === '002_order_ext') return false;
        if (target.kind === 'migration' && target.migration.id === '003_global') return false;
        return true;
      },
    });
    assert.deepEqual(report.stores, [{
      store: 'primary',
      dialect: 'sqlite',
      tables: { ensured: ['notes'], skippedByPolicy: ['orders'] },
      migrations: { applied: ['001_note_ext'], skipped: [], skippedByPolicy: ['002_order_ext', '003_global'] },
    }]);
    assert.equal(await tableExists(sql, 'c_notes'), true);
    assert.equal(await tableExists(sql, 'c_orders'), false, '被策略跳过的表不建');
    assert.equal(await tableExists(sql, 'note_extras'), true);
    assert.equal(await tableExists(sql, 'order_extras'), false, '被策略跳过的迁移不执行');
    assert.equal(await tableExists(sql, 'global_marker'), false, '全局迁移被跳过不执行');
    assert.equal(decided.some(([store, kind]) => store === 'primary' && kind === 'table'), true);
  } finally {
    sql.close();
  }
});

test('migrateStores：路由/参数错误显式报错（缺 collection、未登记路由、重复 store、坏迁移全局先校验）', async () => {
  const sql = createSqliteStore();
  try {
    const stores = [{ name: 'primary', sql }];
    const noCollection = defineTable({ schema: { table: 'c_x', columns: [{ field: 'a', col: 'a', type: 'TEXT' }] } });
    await assert.rejects(() => migrateStores({ stores, routes: { notes: 'primary' }, tables: [noCollection] }), (e) => e.code === 'TABLE_COLLECTION_MISSING');
    await assert.rejects(
      () => migrateStores({ stores, routes: { notes: 'primary' }, tables: [ordersTable()] }),
      (e) => e.code === 'TABLE_ROUTE_MISSING',
    );
    await assert.rejects(
      () => migrateStores({
        stores,
        routes: { notes: 'primary' },
        migrations: [{ id: '001', collection: 'orders', up: async () => {} }],
      }),
      (e) => e.code === 'MIGRATION_ROUTE_MISSING',
    );
    await assert.rejects(
      () => migrateStores({ stores: [{ name: 'a', sql }, { name: 'a', sql }], routes: { notes: 'a' } }),
      (e) => e.code === 'STORE_DUPLICATE',
    );
    await assert.rejects(() => migrateStores({ stores: [], routes: {} }), (e) => e.code === 'STORES_REQUIRED');
    await assert.rejects(() => migrateStores({ stores: [{ name: 'a', sql: { nope: 1 } }], routes: {} }), (e) => e.code === 'STORE_SQL_INVALID');
    // 全局先校验：两条迁移分属不同 store 但整体乱序，也必须在分派前拒绝
    await assert.rejects(
      () => migrateStores({
        stores,
        routes: { notes: 'primary', orders: 'primary' },
        migrations: [
          { id: '002', collection: 'orders', up: async () => {} },
          { id: '001', collection: 'notes', up: async () => {} },
        ],
      }),
      (e) => e.code === 'MIGRATION_ORDER_INVALID',
    );
    await assert.rejects(() => migrateStores({ stores, routes: 'bad' }), (e) => e.code === 'ROUTES_REQUIRED');

    // 已编译路由投影（C05/E01 形状）可直接消费
    const compiled = {
      names: () => ['notes'],
      require: (collection) => ({ collection, store: 'primary', readStore: 'primary', writeStore: 'primary' }),
      writeStoreOf: () => 'primary',
    };
    const ok = await migrateStores({ stores, routes: compiled, tables: [notesTable()] });
    assert.deepEqual(ok.stores[0].tables, { ensured: ['notes'], skippedByPolicy: [] });
    assert.equal(await tableExists(sql, 'c_notes'), true);
  } finally {
    sql.close();
  }
});

test('migrateStores：多存储生命周期（空库首跑→上一版跳过→重复幂等；校验和篡改拒绝）', async () => {
  const primary = createSqliteStore();
  const archive = createSqliteStore();
  try {
    const routes = { notes: { store: 'primary' }, orders: { store: 'archive' } };
    const tables = [notesTable(), ordersTable()];
    const migrations = [
      { id: '001_note_ext', collection: 'notes', up: async (tx) => { await tx.exec('CREATE TABLE note_extras (id TEXT PRIMARY KEY)', []); } },
      { id: '002_order_ext', collection: 'orders', up: async (tx) => { await tx.exec('CREATE TABLE order_extras (id TEXT PRIMARY KEY)', []); } },
      { id: '003_global', up: async (tx) => { await tx.exec('CREATE TABLE global_marker (id TEXT PRIMARY KEY)', []); } },
    ];

    // 空库：首跑前迁移历史表不存在
    await assert.rejects(() => primary.exec('SELECT id FROM schema_migrations', []), /no such table/);

    // 首跑：各写 store 只拿到归属迁移，全局迁移逐个 SQL store 各跑一次
    const first = await migrateStores({
      stores: [{ name: 'primary', sql: primary }, { name: 'archive', sql: archive }],
      routes,
      tables,
      migrations,
      now: () => 42,
    });
    const p1 = first.stores.find((s) => s.store === 'primary');
    const a1 = first.stores.find((s) => s.store === 'archive');
    assert.deepEqual(p1.migrations.applied, ['001_note_ext', '003_global']);
    assert.deepEqual(a1.migrations.applied, ['002_order_ext', '003_global']);
    assert.deepEqual(p1.tables.ensured, ['notes']);
    assert.deepEqual(a1.tables.ensured, ['orders']);
    const histPrimary = await primary.exec('SELECT id, applied_at FROM schema_migrations ORDER BY id ASC', []);
    assert.deepEqual(histPrimary.map((r) => [r.id, Number(r.applied_at)]), [['001_note_ext', 42], ['003_global', 42]]);

    // 上一版：第二跑全部跳过；up 换成必炸函数也不得重复执行
    const replay = [
      { id: '001_note_ext', collection: 'notes', up: async () => { throw new Error('不应重复执行'); } },
      { id: '002_order_ext', collection: 'orders', up: async () => { throw new Error('不应重复执行'); } },
      { id: '003_global', up: async () => { throw new Error('不应重复执行'); } },
    ];
    const second = await migrateStores({
      stores: [{ name: 'primary', sql: primary }, { name: 'archive', sql: archive }],
      routes,
      tables,
      migrations: replay,
    });
    const p2 = second.stores.find((s) => s.store === 'primary');
    const a2 = second.stores.find((s) => s.store === 'archive');
    assert.deepEqual(p2.migrations, { applied: [], skipped: ['001_note_ext', '003_global'], skippedByPolicy: [] });
    assert.deepEqual(a2.migrations, { applied: [], skipped: ['002_order_ext', '003_global'], skippedByPolicy: [] });

    // 重复幂等：第三跑仍全部跳过，历史表不新增记录
    const third = await migrateStores({
      stores: [{ name: 'primary', sql: primary }, { name: 'archive', sql: archive }],
      routes,
      tables,
      migrations: replay,
    });
    assert.deepEqual(third.stores.find((s) => s.store === 'primary').migrations.skipped, ['001_note_ext', '003_global']);
    const histAfterThird = await primary.exec('SELECT id FROM schema_migrations ORDER BY id ASC', []);
    assert.deepEqual(histAfterThird.map((r) => r.id), ['001_note_ext', '003_global']);

    // 反例：校验和篡改 → 拒绝，历史迁移不可静默改写
    const tampered = [
      { id: '001_note_ext', collection: 'notes', checksum: 'changed', up: migrations[0].up },
      migrations[2],
    ];
    await assert.rejects(
      () => migrateStores({
        stores: [{ name: 'primary', sql: primary }],
        routes: { notes: 'primary' },
        tables: [notesTable()],
        migrations: tampered,
      }),
      (e) => e instanceof MigrationError && e.code === 'MIGRATION_CHECKSUM_MISMATCH',
    );
  } finally {
    primary.close();
    archive.close();
  }
});
