// I03 跨层测试 · SQL 下推 vs 内存等价求值 parity（同一 QuerySpec 两条路径逐行一致）
// 口径来源：D_domain/D08_port/contracts/data-source.md；SQL 侧同时覆盖：I03 内置 node:sqlite 基准适配器（独立参照）+ E02/E04 真实关系适配器（生产下推路径）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryDataSource, QueryError } from '../../../A_client/A06_data_access/src/index.mjs';
import { defineTable } from '../../../E_data/E02_orm/src/index.mjs';
import { createSqlDataSource } from '../../../E_data/E04_persistence/src/index.mjs';
import { ensureSchema } from '../../../E_data/E08_migration/src/index.mjs';
import { createSqliteStore } from '../../../E_data/E04_persistence/src/sqlite.mjs';
import { createSqliteDataSource } from './sqlite_baseline_source.mjs';

const NOTES = [
  { id: 'n1', projectId: 'p1', category: 'a', title: 'Alpha 报价', body: '铜线 2.5 平方', at: 100, pinned: true, score: 5 },
  { id: 'n2', projectId: 'p1', category: 'b', title: 'Beta 施工', body: '墙面找平', at: 200, pinned: false, score: 3 },
  { id: 'n3', projectId: 'p2', category: 'a', title: 'Gamma 报价', body: '开关面板', at: 300, pinned: false, score: null },
  { id: 'n4', projectId: 'p1', category: 'a', title: 'Delta 10% 折扣', body: '下划线_测试', at: 150, pinned: true, score: 8 },
  { id: 'n5', projectId: 'p2', category: 'c', title: 'Epsilon', body: '无状态', at: 250, pinned: false, score: 1 },
  { id: 'n7', projectId: 'p9', category: null, title: 'Zeta 未分类', body: '空分类测试', at: 50, pinned: false, score: null },
  { id: 'n8', projectId: 'p1', category: 'b', title: 'Lambda 100% 满', body: '铜线_测试', at: 120, pinned: false, score: 6 },
];

const FIELDS = ['id', 'projectId', 'category', 'title', 'body', 'at', 'pinned', 'score'];

function makePair() {
  const mem = createMemoryDataSource({ rows: NOTES, fields: FIELDS });
  const sql = createSqliteDataSource({
    table: 'q_notes',
    columns: [
      { field: 'id', type: 'TEXT' },
      { field: 'projectId', type: 'TEXT' },
      { field: 'category', type: 'TEXT' },
      { field: 'title', type: 'TEXT' },
      { field: 'body', type: 'TEXT' },
      { field: 'at', type: 'INTEGER' },
      { field: 'pinned', type: 'INTEGER', bool: true },
      { field: 'score', type: 'INTEGER' },
    ],
    rows: NOTES,
  });
  return { mem, sql };
}

function stripEngine(page) {
  const { engine, ...rest } = page;
  return rest;
}

const QUERY_CASES = [
  { name: '无条件默认分页', spec: {} },
  { name: '等值过滤 + 数值倒序 + 截断', spec: { filters: [{ field: 'projectId', op: 'eq', value: 'p1' }], sort: [{ field: 'at', direction: 'desc' }], limit: 2 } },
  { name: 'in + 布尔过滤', spec: { filters: [{ field: 'pinned', op: 'eq', value: true }, { field: 'category', op: 'in', value: ['a', 'b'] }], sort: [{ field: 'at', direction: 'desc' }] } },
  { name: 'ne + 非空 + 区间', spec: { filters: [{ field: 'category', op: 'ne', value: 'a' }, { field: 'score', op: 'notNull' }, { field: 'at', op: 'between', value: [100, 250] }], sort: [{ field: 'at', direction: 'asc' }] } },
  { name: '关键字跨字段匹配（大小写不敏感）', spec: { match: { fields: ['title', 'body'], term: '报价' }, sort: [{ field: 'at', direction: 'desc' }] } },
  { name: '关键字英文大小写不敏感', spec: { match: { fields: ['title'], term: 'gamma' } } },
  { name: 'LIKE 转义 %（按字面）', spec: { filters: [{ field: 'title', op: 'like', value: '10% 折' }] } },
  { name: 'LIKE 转义 _（按字面）', spec: { filters: [{ field: 'body', op: 'like', value: '_测试' }], sort: [{ field: 'at', direction: 'asc' }] } },
  { name: 'notLike', spec: { filters: [{ field: 'body', op: 'notLike', value: '铜线' }], sort: [{ field: 'at', direction: 'asc' }] } },
  { name: '前缀匹配', spec: { filters: [{ field: 'title', op: 'prefix', value: 'Gamma' }] } },
  { name: '空值 isNull', spec: { filters: [{ field: 'category', op: 'isNull' }] } },
  { name: '空串/空值 isEmpty', spec: { filters: [{ field: 'category', op: 'isEmpty' }] } },
  { name: '非空 isNotEmpty', spec: { filters: [{ field: 'category', op: 'isNotEmpty' }, { field: 'projectId', op: 'eq', value: 'p1' }], sort: [{ field: 'at', direction: 'asc' }] } },
  { name: '数值比较 gt/lt', spec: { filters: [{ field: 'at', op: 'gt', value: 100 }, { field: 'at', op: 'lt', value: 300 }], sort: [{ field: 'at', direction: 'desc' }] } },
  { name: 'gte/lte', spec: { filters: [{ field: 'at', op: 'gte', value: 100 }, { field: 'at', op: 'lte', value: 150 }], sort: [{ field: 'at', direction: 'asc' }] } },
  { name: '条件组 OR（与 filters 叠加）', spec: { filters: [{ field: 'projectId', op: 'eq', value: 'p1' }], orFilters: [{ field: 'category', op: 'eq', value: 'b' }, { field: 'at', op: 'gte', value: 150 }], sort: [{ field: 'at', direction: 'asc' }] } },
  { name: '多字段排序 + NULL 最小 + id 兜底', spec: { sort: [{ field: 'category', direction: 'asc' }, { field: 'at', direction: 'desc' }] } },
  { name: '多字段排序 NULL 位置（倒序）', spec: { sort: [{ field: 'category', direction: 'desc' }, { field: 'at', direction: 'asc' }] } },
  { name: '偏移分页', spec: { sort: [{ field: 'at', direction: 'asc' }], limit: 2, offset: 2 } },
  { name: '空结果', spec: { filters: [{ field: 'projectId', op: 'eq', value: '不存在' }] } },
];

test('parity · QuerySpec：SQL 下推与内存求值结果逐行一致（engine 各自如实标注）', async () => {
  const { mem, sql } = makePair();
  for (const { name, spec } of QUERY_CASES) {
    const viaSql = await sql.select(spec);
    const viaMem = await mem.select(spec);
    assert.equal(viaSql.engine, 'sql', `SQL 路径 engine 标注：${name}`);
    assert.equal(viaMem.engine, 'memory', `内存路径 engine 标注：${name}`);
    assert.deepEqual(stripEngine(viaSql), stripEngine(viaMem), `结果不一致：${name}`);
  }
});

test('parity · 键集游标翻页：连续翻页不重不漏，两条路径逐页一致', async () => {
  const { mem, sql } = makePair();
  for (const sort of [
    [{ field: 'at', direction: 'asc' }],
    [{ field: 'at', direction: 'desc' }],
    [{ field: 'category', direction: 'asc' }, { field: 'at', direction: 'desc' }],
  ]) {
    let expected = null;
    for (const [label, src] of [['memory', mem], ['sql', sql]]) {
      const seen = [];
      const engines = new Set();
      let cursor = null;
      let guard = 0;
      do {
        const page = await src.select({ sort, limit: 2, ...(cursor ? { cursor } : {}) });
        engines.add(page.engine);
        seen.push(...page.rows.map((r) => r.id));
        cursor = page.nextCursor ?? null;
        guard += 1;
      } while (cursor && guard < 20);
      assert.deepEqual([...engines], [label === 'memory' ? 'memory' : 'sql'], 'engine 如实标注');
      assert.equal(new Set(seen).size, seen.length, '不重复');
      if (expected === null) expected = seen;
      else assert.deepEqual(seen, expected, `翻页不一致：${JSON.stringify(sort)}`);
    }
    assert.equal(expected.length, NOTES.length, '不遗漏');
  }
});

test('parity · 分组查询：组键升序、组内排序、指标、组游标逐组一致', async () => {
  const { mem, sql } = makePair();
  const specs = [
    { groupBy: ['projectId'], metrics: [{ kind: 'count' }, { kind: 'countDistinct', field: 'category' }, { kind: 'sum', field: 'score' }, { kind: 'avg', field: 'score' }, { kind: 'min', field: 'score' }, { kind: 'max', field: 'score' }], sort: [{ field: 'at', direction: 'desc' }] },
    { groupBy: ['projectId', 'category'], metrics: [{ kind: 'count' }], sort: [{ field: 'at', direction: 'asc' }] },
    { groupBy: ['category'], metrics: [], sort: [{ field: 'title', direction: 'asc' }] },
  ];
  for (const spec of specs) {
    const viaSql = await sql.selectGrouped(spec);
    const viaMem = await mem.selectGrouped(spec);
    assert.equal(viaSql.engine, 'sql');
    assert.equal(viaMem.engine, 'memory');
    assert.deepEqual(stripEngine(viaSql), stripEngine(viaMem), `分组不一致：${JSON.stringify(spec)}`);
  }
  // 组游标分页（limit=2 组）
  const spec = { groupBy: ['projectId'], metrics: [{ kind: 'count' }], limit: 2 };
  const s1 = await sql.selectGrouped(spec);
  const m1 = await mem.selectGrouped(spec);
  assert.deepEqual(stripEngine(s1), stripEngine(m1));
  assert.ok(s1.nextCursor);
  const s2 = await sql.selectGrouped({ ...spec, cursor: s1.nextCursor });
  const m2 = await mem.selectGrouped({ ...spec, cursor: m1.nextCursor });
  assert.deepEqual(stripEngine(s2), stripEngine(m2));
  assert.equal(s1.groups.length + s2.groups.length, 3, '3 个项目组全部覆盖且不重复');
  // 组内排序兜底 id
  assert.deepEqual(s1.groups[0].rows.map((r) => r.id), ['n1', 'n2', 'n4', 'n8']);
});

test('parity · 匹配键查询：按 id 升序键集游标一致', async () => {
  const { mem, sql } = makePair();
  const spec = { filters: [{ field: 'projectId', op: 'eq', value: 'p1' }], limit: 2 };
  const s1 = await sql.selectKeys(spec);
  const m1 = await mem.selectKeys(spec);
  assert.equal(s1.engine, 'sql');
  assert.equal(m1.engine, 'memory');
  assert.deepEqual(stripEngine(s1), stripEngine(m1));
  assert.ok(s1.nextCursor);
  const s2 = await sql.selectKeys({ ...spec, cursor: s1.nextCursor });
  const m2 = await mem.selectKeys({ ...spec, cursor: m1.nextCursor });
  assert.deepEqual(stripEngine(s2), stripEngine(m2));
  assert.deepEqual([...s1.ids, ...s2.ids], ['n1', 'n2', 'n4', 'n8']);
});

test('parity · 分组聚合：组键升序、空值/平均值/去重计数一致', async () => {
  const { mem, sql } = makePair();
  const specs = [
    { groupBy: ['projectId'], metrics: [{ kind: 'count' }, { kind: 'sum', field: 'score' }, { kind: 'avg', field: 'score' }, { kind: 'countDistinct', field: 'category' }, { kind: 'min', field: 'at' }, { kind: 'max', field: 'at' }] },
    { metrics: [{ kind: 'count' }, { kind: 'sum', field: 'score' }, { kind: 'avg', field: 'score' }] },
    { filters: [{ field: 'projectId', op: 'eq', value: '不存在' }], metrics: [{ kind: 'count' }, { kind: 'sum', field: 'score' }] },
    { groupBy: ['category'], filters: [{ field: 'pinned', op: 'eq', value: true }], metrics: [{ kind: 'count' }] },
  ];
  for (const spec of specs) {
    assert.deepEqual(await sql.aggregate(spec), await mem.aggregate(spec), `聚合不一致：${JSON.stringify(spec)}`);
  }
});

test('parity · 负向：未声明字段/非法游标/非法 between 两条路径都报错且文案一致', async () => {
  const { mem, sql } = makePair();
  for (const src of [mem, sql]) {
    await assert.rejects(src.select({ filters: [{ field: 'nope', op: 'eq', value: 1 }] }), (e) => e instanceof QueryError && e.message === '字段不支持查询：nope');
    await assert.rejects(src.select({ cursor: '@@bad@@' }), (e) => e instanceof QueryError && /游标不合法/.test(e.message));
    await assert.rejects(src.select({ filters: [{ field: 'at', op: 'between', value: [1] }] }), (e) => e instanceof QueryError && /between 需要两个值/.test(e.message));
  }
});

test('parity · list 简单查询（where/orderBy/limit/offset/cursor）与基础读写一致', async () => {
  const { mem, sql } = makePair();
  const q = { where: { projectId: 'p1' }, orderBy: { field: 'at', direction: 'desc' }, limit: 2 };
  const a = await sql.list(q);
  const b = await mem.list(q);
  assert.deepEqual(a, b);
  const page2a = await sql.list({ ...q, cursor: a.nextCursor });
  const page2b = await mem.list({ ...q, cursor: b.nextCursor });
  assert.deepEqual(page2a, page2b);
  await sql.save({ id: 'n9', projectId: 'p1', category: 'z', title: '新增', body: '测试', at: 400, pinned: false, score: 2 });
  await mem.save({ id: 'n9', projectId: 'p1', category: 'z', title: '新增', body: '测试', at: 400, pinned: false, score: 2 });
  assert.deepEqual(await sql.get('n9'), await mem.get('n9'));
  await sql.remove('n9');
  await mem.remove('n9');
  assert.equal(await sql.get('n9'), null);
  assert.equal(await mem.get('n9'), null);
});

// ---------- 生产 SQL 路径：E02 关系映射 + E04 SQLite 执行器（engine='sql' 真下推） ----------
// 基准适配器守协议语义；这一段守「真实生产 SQL 适配器」与内存内核的逐行一致，防止两层各自自洽却互相漂移。
const PROD_FIELDS = ['id', 'projectId', 'category', 'title', 'body', 'at', 'pinned', 'score'];

function canonRow(row) {
  // SQL 侧 INTEGER/布尔以存储类型返回，内存侧为 JS 原生类型；对拍前统一归一（类型差异非语义差异）
  return Object.fromEntries(PROD_FIELDS.map((f) => {
    let v = row?.[f] === undefined ? null : row[f];
    if (v !== null && f === 'pinned') v = Boolean(v);
    if (v !== null && (f === 'at' || f === 'score')) v = Number(v);
    return [f, v];
  }));
}

function normalizeParity(value) {
  return JSON.parse(JSON.stringify(value, (_key, v) => (v === undefined ? null : v)));
}

async function makeProductionPair() {
  const table = defineTable({
    collection: 'q_notes',
    schema: {
      table: 'q_notes_prod',
      columns: [
        { field: 'projectId', col: 'project_id', type: 'TEXT' },
        { field: 'category', col: 'category', type: 'TEXT' },
        { field: 'title', col: 'title', type: 'TEXT' },
        { field: 'body', col: 'body', type: 'TEXT' },
        { field: 'at', col: 'at', type: 'INTEGER' },
        { field: 'pinned', col: 'pinned', type: 'INTEGER' },
        { field: 'score', col: 'score', type: 'INTEGER' },
      ],
    },
  });
  const store = createSqliteStore({ file: ':memory:' });
  await ensureSchema(store, [table]);
  const rawSql = createSqlDataSource({ sql: store, table });
  // 查询/写入规格里的 JS 布尔统一转 SQL 存储类型 INTEGER（内存侧保持原生布尔，对拍前 canonRow 归一）
  const toStorage = (v) => JSON.parse(JSON.stringify(v, (_k, val) => (typeof val === 'boolean' ? (val ? 1 : 0) : val)));
  const sql = Object.assign(Object.create(Object.getPrototypeOf(rawSql)), rawSql, {
    select: (s) => rawSql.select(toStorage(s)),
    selectGrouped: (s) => rawSql.selectGrouped(toStorage(s)),
    selectKeys: (s) => rawSql.selectKeys(toStorage(s)),
    save: (r) => rawSql.save(toStorage(r)),
  });
  for (const row of NOTES) await sql.save(row);
  const mem = createMemoryDataSource({ rows: NOTES, fields: PROD_FIELDS });
  return { mem, sql, close: () => store.close?.() };
}

test('parity · 真实 E02/E04 关系适配器（SQLite 下推 engine=sql）与内存内核逐行一致', async () => {
  const { mem, sql, close } = await makeProductionPair();
  try {
    const stripRows = (page) => normalizeParity({ rows: page.rows.map(canonRow), nextCursor: page.nextCursor });
    for (const { name, spec } of QUERY_CASES) {
      const viaSql = await sql.select(spec);
      const viaMem = await mem.select(spec);
      assert.equal(viaSql.engine, 'sql', `生产 SQL 路径如实标注 engine=sql：${name}`);
      assert.deepEqual(stripRows(viaSql), stripRows(viaMem), `生产 SQL 与内存结果不一致：${name}`);
    }
    // 键集游标翻页逐页一致
    for (const sort of [
      [{ field: 'at', direction: 'asc' }],
      [{ field: 'category', direction: 'asc' }, { field: 'at', direction: 'desc' }],
    ]) {
      const spec = { sort, limit: 2 };
      const s1 = await sql.select(spec);
      const m1 = await mem.select(spec);
      assert.deepEqual(stripRows(s1), stripRows(m1));
      assert.ok(s1.nextCursor);
      assert.deepEqual(
        stripRows(await sql.select({ ...spec, cursor: s1.nextCursor })),
        stripRows(await mem.select({ ...spec, cursor: m1.nextCursor })),
      );
    }
    // 分组 + 组游标翻页
    const normGroups = (page) => normalizeParity({
      groups: page.groups.map((g) => ({ keys: g.keys, count: g.count, metrics: g.metrics, rows: g.rows.map(canonRow) })),
      nextCursor: page.nextCursor,
    });
    const groupSpec = { groupBy: ['projectId'], metrics: [{ kind: 'count' }, { kind: 'sum', field: 'score' }], limit: 2 };
    const sg1 = await sql.selectGrouped(groupSpec);
    const mg1 = await mem.selectGrouped(groupSpec);
    assert.equal(sg1.engine, 'sql');
    assert.deepEqual(normGroups(sg1), normGroups(mg1));
    assert.ok(sg1.nextCursor);
    assert.deepEqual(
      normGroups(await sql.selectGrouped({ ...groupSpec, cursor: sg1.nextCursor })),
      normGroups(await mem.selectGrouped({ ...groupSpec, cursor: mg1.nextCursor })),
    );
    // 匹配键
    const keySpec = { filters: [{ field: 'projectId', op: 'eq', value: 'p1' }], limit: 2 };
    const sk1 = await sql.selectKeys(keySpec);
    const mk1 = await mem.selectKeys(keySpec);
    assert.equal(sk1.engine, 'sql');
    assert.deepEqual(
      normalizeParity({ ids: sk1.ids, nextCursor: sk1.nextCursor }),
      normalizeParity({ ids: mk1.ids, nextCursor: mk1.nextCursor }),
    );
    const sk2 = await sql.selectKeys({ ...keySpec, cursor: sk1.nextCursor });
    const mk2 = await mem.selectKeys({ ...keySpec, cursor: mk1.nextCursor });
    assert.deepEqual(
      normalizeParity({ ids: sk2.ids, nextCursor: sk2.nextCursor }),
      normalizeParity({ ids: mk2.ids, nextCursor: mk2.nextCursor }),
    );
    // 聚合
    for (const spec of [
      { groupBy: ['projectId'], metrics: [{ kind: 'count' }, { kind: 'sum', field: 'score' }, { kind: 'avg', field: 'score' }, { kind: 'countDistinct', field: 'category' }, { kind: 'min', field: 'at' }, { kind: 'max', field: 'at' }] },
      { metrics: [{ kind: 'count' }, { kind: 'sum', field: 'score' }, { kind: 'avg', field: 'score' }] },
      { filters: [{ field: 'projectId', op: 'eq', value: '不存在' }], metrics: [{ kind: 'count' }, { kind: 'sum', field: 'score' }] },
    ]) {
      assert.deepEqual(normalizeParity(await sql.aggregate(spec)), normalizeParity(await mem.aggregate(spec)), `生产 SQL 聚合不一致：${JSON.stringify(spec)}`);
    }
  } finally {
    close();
  }
});
