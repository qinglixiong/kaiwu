/** SQL 下推（RelationalSqlDataSource on SQLite）与内存等价求值逐行/逐组/逐指标/逐游标 parity。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RelationalSqlDataSource,
  aggregateSource,
  defineTable,
  groupedQuerySource,
  queryKeysSource,
  querySource,
  runAggregateInMemory,
  runGroupedQueryInMemory,
  runKeyQueryInMemory,
  runQueryInMemory,
  syncTableSchemas,
} from '../src/index.mjs';
import { createSqliteStore } from '../../E04_persistence/src/sqlite.mjs';

const FIELDS = ['id', 'title', 'done', 'priority', 'bucket', 'score', 'category', 'tags'];
const ROWS = [
  { id: 'r1', title: 'Alpha 报告', done: false, priority: 2, bucket: 'work', score: 10, category: 'a', tags: ['x'] },
  { id: 'r2', title: 'Beta 计划', done: true, priority: 1, bucket: 'work', score: 20, category: 'b', tags: [] },
  { id: 'r3', title: 'Gamma 100% 完成', done: false, priority: 1, bucket: 'life', score: 5, category: 'a' },
  { id: 'r4', title: 'delta 50_50', done: true, priority: 3, bucket: 'life', score: 30, category: 'c' },
  { id: 'r5', title: 'Foxtrot', done: true, priority: 2, bucket: 'misc', score: 25 },
  { id: 'r6', title: 'Hotel 计划', done: false, priority: 3, bucket: 'work', score: 40, category: 'c' },
];

function makeSchema() {
  return defineTable({
    collection: 'items',
    schema: {
      table: 'items',
      columns: [
        { field: 'title', col: 'title', type: 'TEXT', filter: true },
        { field: 'done', col: 'done', type: 'INTEGER', filter: true, notNull: true, default: 0 },
        { field: 'priority', col: 'priority', type: 'INTEGER', filter: true },
        { field: 'bucket', col: 'bucket', type: 'TEXT', filter: true },
        { field: 'score', col: 'score', type: 'INTEGER', filter: true },
        { field: 'category', col: 'category', type: 'TEXT', filter: true },
        { field: 'tags', col: 'tags', type: 'TEXT', json: true },
      ],
      ddl: ['CREATE INDEX IF NOT EXISTS idx_items_bucket ON items (bucket)'],
    },
  }).schema;
}

async function build() {
  const sql = createSqliteStore();
  const ds = new RelationalSqlDataSource({
    sql,
    schema: makeSchema(),
    boolFields: ['done'],
    intFields: ['priority', 'score'],
    jsonFields: ['tags'],
  });
  await ds.ensureSchema();
  for (const row of ROWS) await ds.save(structuredClone(row));
  return { sql, ds, rows: ROWS.map((r) => structuredClone(r)) };
}

test('查询 parity：过滤/排序/分页/游标 SQL 与内存逐行一致', async () => {
  const { ds, rows } = await build();
  const specs = [
    {},
    { filters: [{ field: 'done', op: 'eq', value: true }] },
    { filters: [{ field: 'done', op: 'ne', value: true }] },
    { filters: [{ field: 'priority', op: 'in', value: [1, 3] }] },
    { filters: [{ field: 'score', op: 'between', value: [10, 25] }] },
    { filters: [{ field: 'title', op: 'like', value: '报告' }] },
    { filters: [{ field: 'title', op: 'like', value: '100%' }] },
    { filters: [{ field: 'title', op: 'like', value: '50_50' }] },
    { filters: [{ field: 'title', op: 'like', value: 'DELTA' }] },
    { filters: [{ field: 'title', op: 'prefix', value: 'Ho' }] },
    { filters: [{ field: 'category', op: 'isNull' }] },
    { filters: [{ field: 'category', op: 'notNull' }] },
    { filters: [{ field: 'title', op: 'isEmpty' }] },
    { filters: [{ field: 'category', op: 'isNotEmpty' }] },
    {
      filters: [{ field: 'done', op: 'eq', value: false }],
      orFilters: [{ field: 'bucket', op: 'eq', value: 'life' }, { field: 'priority', op: 'eq', value: 3 }],
    },
    { match: { term: '计划', fields: ['title', 'bucket'] } },
    { sort: [{ field: 'priority', direction: 'desc' }, { field: 'score', direction: 'asc' }], limit: 3 },
    { sort: [{ field: 'category', direction: 'asc' }] },
    { sort: [{ field: 'category', direction: 'desc' }], limit: 2, offset: 1 },
    { sort: [{ field: 'score', direction: 'desc' }], limit: 2, offset: 2 },
  ];
  for (const spec of specs) {
    const sqlResult = await querySource(ds, spec);
    const memResult = runQueryInMemory(rows, spec, { fields: FIELDS });
    assert.equal(sqlResult.engine, 'sql');
    assert.equal(memResult.engine, 'memory');
    assert.deepEqual(sqlResult.rows, memResult.rows, `查询结果不一致：${JSON.stringify(spec)}`);
    assert.equal(sqlResult.nextCursor, memResult.nextCursor, `游标不一致：${JSON.stringify(spec)}`);
  }
});

test('查询 parity：多页键集游标逐页一致', async () => {
  const { ds, rows } = await build();
  const base = { sort: [{ field: 'priority', direction: 'desc' }], limit: 2 };
  let sqlCursor;
  let memCursor;
  const sqlPages = [];
  const memPages = [];
  for (let i = 0; i < 5; i += 1) {
    const s = await querySource(ds, { ...base, ...(sqlCursor ? { cursor: sqlCursor } : {}) });
    const m = runQueryInMemory(rows, { ...base, ...(memCursor ? { cursor: memCursor } : {}) }, { fields: FIELDS });
    assert.deepEqual(s.rows, m.rows, `第 ${i + 1} 页内容不一致`);
    assert.equal(s.nextCursor, m.nextCursor, `第 ${i + 1} 页 nextCursor 不一致`);
    sqlPages.push(s.rows.map((r) => r.id));
    memPages.push(m.rows.map((r) => r.id));
    sqlCursor = s.nextCursor;
    memCursor = m.nextCursor;
    if (!sqlCursor) break;
  }
  assert.deepEqual(sqlPages, memPages);
});

test('查询 parity：分组查询（指标/组内行/组游标）一致', async () => {
  const { ds, rows } = await build();
  const spec = {
    groupBy: ['bucket'],
    metrics: [
      { kind: 'count', as: 'total' },
      { kind: 'sum', field: 'score', as: 'sumScore' },
      { kind: 'avg', field: 'score', as: 'avgScore' },
      { kind: 'min', field: 'score', as: 'minScore' },
      { kind: 'max', field: 'score', as: 'maxScore' },
      { kind: 'countDistinct', field: 'category', as: 'cats' },
    ],
    sort: [{ field: 'score', direction: 'desc' }],
    limit: 2,
  };
  const sqlFirst = await groupedQuerySource(ds, spec);
  const memFirst = runGroupedQueryInMemory(rows, spec, { fields: FIELDS });
  assert.deepEqual(sqlFirst.groups, memFirst.groups);
  assert.equal(sqlFirst.nextCursor, memFirst.nextCursor);
  const spec2 = { ...spec, cursor: sqlFirst.nextCursor };
  const sqlSecond = await groupedQuerySource(ds, spec2);
  const memSecond = runGroupedQueryInMemory(rows, spec2, { fields: FIELDS });
  assert.deepEqual(sqlSecond.groups, memSecond.groups);
  assert.equal(sqlSecond.nextCursor, memSecond.nextCursor);
  const filtered = {
    groupBy: ['bucket'],
    filters: [{ field: 'done', op: 'eq', value: false }],
    metrics: [{ kind: 'count', as: 'n' }, { kind: 'sum', field: 'score' }],
  };
  const sqlFiltered = await groupedQuerySource(ds, filtered);
  const memFiltered = runGroupedQueryInMemory(rows, filtered, { fields: FIELDS });
  assert.deepEqual(sqlFiltered.groups, memFiltered.groups);
  assert.equal(sqlFiltered.nextCursor, memFiltered.nextCursor);
});

test('查询 parity：键查询与聚合一致', async () => {
  const { ds, rows } = await build();
  const keySpec = { filters: [{ field: 'done', op: 'eq', value: true }], limit: 2 };
  const sqlKeys = await queryKeysSource(ds, keySpec);
  const memKeys = runKeyQueryInMemory(rows, keySpec, { fields: FIELDS });
  assert.deepEqual(sqlKeys.ids, memKeys.ids);
  assert.equal(sqlKeys.nextCursor, memKeys.nextCursor);
  const sqlKeys2 = await queryKeysSource(ds, { ...keySpec, cursor: sqlKeys.nextCursor });
  const memKeys2 = runKeyQueryInMemory(rows, { ...keySpec, cursor: memKeys.nextCursor }, { fields: FIELDS });
  assert.deepEqual(sqlKeys2.ids, memKeys2.ids);
  assert.equal(sqlKeys2.nextCursor, memKeys2.nextCursor);

  const aggSpecs = [
    { metrics: [{ kind: 'count' }, { kind: 'sum', field: 'score' }, { kind: 'avg', field: 'score' }, { kind: 'min', field: 'score' }, { kind: 'max', field: 'score' }] },
    { groupBy: ['bucket'], metrics: [{ kind: 'count', as: 'n' }, { kind: 'countDistinct', field: 'category', as: 'cats' }, { kind: 'avg', field: 'score', as: 'avg' }] },
    { groupBy: ['bucket'], filters: [{ field: 'score', op: 'gte', value: 20 }], metrics: [{ kind: 'sum', field: 'score', as: 'sum' }] },
  ];
  for (const spec of aggSpecs) {
    const sqlAgg = await aggregateSource(ds, spec);
    const memAgg = runAggregateInMemory(rows, spec, { fields: FIELDS });
    assert.deepEqual(sqlAgg, memAgg, `聚合不一致：${JSON.stringify(spec)}`);
  }
});

test('查询 parity：列表查询（where/orderBy/游标）一致', async () => {
  const { ds, rows } = await build();
  const queries = [
    {},
    { where: { bucket: 'work' } },
    { where: { bucket: 'work', done: false } },
    { orderBy: { field: 'score', direction: 'desc' }, limit: 2 },
    { orderBy: { field: 'priority', direction: 'desc' }, limit: 2, offset: 1 },
    { where: { done: true }, orderBy: { field: 'score', direction: 'asc' } },
  ];
  const memorySource = {
    async list() { return { rows: structuredClone(rows) }; },
    fields: FIELDS,
  };
  for (const query of queries) {
    const sqlPage = await ds.list(query);
    const memPage = await memorySource.list();
    // 用同一纯函数口径对比：SQL 列表 vs 内存列表
    const { runListInMemory } = await import('../src/index.mjs');
    const expected = runListInMemory(memPage.rows, query, { fields: FIELDS });
    assert.deepEqual(sqlPage.rows, expected.rows, `列表不一致：${JSON.stringify(query)}`);
    assert.equal(sqlPage.nextCursor, expected.nextCursor, `列表游标不一致：${JSON.stringify(query)}`);
  }
  const p1 = await ds.list({ orderBy: { field: 'score', direction: 'desc' }, limit: 2 });
  const p2 = await ds.list({ orderBy: { field: 'score', direction: 'desc' }, limit: 2, cursor: p1.nextCursor });
  const expectedP2 = (await import('../src/index.mjs')).runListInMemory(rows, { orderBy: { field: 'score', direction: 'desc' }, limit: 2, cursor: p1.nextCursor }, { fields: FIELDS });
  assert.deepEqual(p2.rows, expectedP2.rows);
});

test('syncTableSchemas：幂等建表 + 补缺列 + 补索引（旧表升级）', async () => {
  const sql = createSqliteStore();
  await sql.exec('CREATE TABLE legacy (id TEXT PRIMARY KEY, title TEXT)');
  const table = defineTable({
    collection: 'legacy',
    schema: {
      table: 'legacy',
      columns: [
        { field: 'title', col: 'title', type: 'TEXT' },
        { field: 'score', col: 'score', type: 'INTEGER', filter: true },
      ],
      ddl: ['CREATE INDEX IF NOT EXISTS idx_legacy_score ON legacy (score)'],
    },
  });
  await syncTableSchemas(sql, [table]);
  await syncTableSchemas(sql, [table]);
  const cols = (await sql.exec('PRAGMA table_info(legacy)')).map((r) => r.name).sort();
  assert.deepEqual(cols, ['id', 'score', 'title']);
  const indexes = (await sql.exec('PRAGMA index_list(legacy)')).map((r) => r.name);
  assert.ok(indexes.includes('idx_legacy_score'));
  assert.throws(() => defineTable({ schema: { table: 'bad-name', columns: [] } }), /表名不合法/);
});