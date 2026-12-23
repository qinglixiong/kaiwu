/**
 * E04 持久化引擎层 · DataSource 契约测试套件（可复用；E01 仓储也复用）
 * 只住测试侧：不参与 src 依赖。
 *
 * 用法（适配器测试文件里）：
 *   defineDataSourceContractTests({
 *     name: 'sqlite',
 *     expectedEngine: 'sql',
 *     supports: { transaction: true, versionedWrites: true },
 *     createSource: async () => ({ source: createSqliteDataSource({ table: contractTable }), close: () => {} }),
 *   })
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineTable, tableCreateSql } from '#e02';
import { getCapability } from '../src/index.mjs';
import {
  aggregateSource,
  encodeCursor,
  groupedQuerySource,
  queryKeysSource,
  querySource,
  runAggregateInMemory,
  runGroupedQueryInMemory,
  runKeyQueryInMemory,
  runQueryInMemory,
} from '#d04';
import { ConflictError } from '#d06';

/** 契约测试共用表声明：覆盖 TEXT/INTEGER/布尔/JSON/版本列。 */
export const contractTable = defineTable({
  collection: 'notes',
  schema: {
    table: 'c_notes',
    columns: [
      { field: 'projectId', col: 'project_id', type: 'TEXT' },
      { field: 'category', col: 'category', type: 'TEXT' },
      { field: 'title', col: 'title', type: 'TEXT' },
      { field: 'body', col: 'body', type: 'TEXT' },
      { field: 'at', col: 'at', type: 'INTEGER' },
      { field: 'pinned', col: 'pinned', type: 'INTEGER' },
      { field: 'score', col: 'score', type: 'INTEGER' },
      { field: 'meta', col: 'meta', type: 'TEXT' },
      { field: 'version', col: 'version', type: 'INTEGER', notNull: true, default: '1' },
    ],
  },
  boolFields: ['pinned'],
  jsonFields: ['meta'],
});

/** 供 SQL 适配器测试建表用（E08 ensureSchema 另有专门测试）。 */
export async function createContractTable(sql) {
  await sql.exec(tableCreateSql(contractTable), []);
  for (const stmt of contractTable.schema.ddl) await sql.exec(stmt, []);
}

export const seedNotes = [
  { id: 'n1', projectId: 'p1', category: 'a', title: '报价单 1', body: '10% 折扣', at: 100, pinned: true, score: 5, meta: { tags: ['a'] } },
  { id: 'n2', projectId: 'p1', category: 'b', title: '铜线拿货', body: '含税价', at: 150, pinned: false, score: 3 },
  { id: 'n3', projectId: 'p1', category: 'a', title: '开关清单', body: '报价复核', at: 200, pinned: false, score: 4, meta: { tags: [] } },
  { id: 'n4', projectId: 'p2', category: 'b', title: '插座', at: 250, pinned: true, score: 2 },
  { id: 'n5', projectId: 'p2', category: 'a', title: 'LED 灯带', at: 300, pinned: false },
  { id: 'n6', projectId: 'p2', title: '无分类备注', body: '没有分类', at: 350, pinned: true, score: 9 },
  { id: 'n7', projectId: 'p1', category: 'c', title: '空分数', at: 400, pinned: false },
  { id: 'n8', projectId: 'p2', category: 'b', title: '零分', at: 120, pinned: false, score: 0 },
];

const KNOWN_FIELDS = ['id', 'projectId', 'category', 'title', 'body', 'at', 'pinned', 'score', 'meta', 'version'];

async function seedAll(source, rows = seedNotes) {
  for (const row of rows) await source.save(structuredClone(row));
}

function scopeOf(source) {
  return source.fields ? { fields: source.fields } : { fields: KNOWN_FIELDS };
}

const querySpecs = [
  { name: '空查询默认分页', spec: {} },
  { name: '等值+排序+偏移', spec: { filters: [{ field: 'projectId', op: 'eq', value: 'p1' }], sort: [{ field: 'at', direction: 'desc' }], offset: 1, limit: 2 } },
  { name: 'OR 条件', spec: { orFilters: [{ field: 'category', op: 'eq', value: 'a' }, { field: 'at', op: 'gte', value: 300 }], sort: [{ field: 'at', direction: 'asc' }], limit: 3 } },
  { name: '关键字匹配（title/body）', spec: { match: { fields: ['title', 'body'], term: '报价' }, limit: 10 } },
  { name: 'like 通配符按字面', spec: { filters: [{ field: 'title', op: 'like', value: '%' }], limit: 10 } },
  { name: 'notLike 含 NULL 行', spec: { filters: [{ field: 'body', op: 'notLike', value: '报价' }], limit: 10 } },
  { name: 'eq null', spec: { filters: [{ field: 'category', op: 'eq', value: null }], limit: 10 } },
  { name: 'ne null', spec: { filters: [{ field: 'category', op: 'ne', value: null }], limit: 10 } },
  { name: 'in 含 null', spec: { filters: [{ field: 'category', op: 'in', value: ['a', null] }], limit: 10 } },
  { name: 'between', spec: { filters: [{ field: 'at', op: 'between', value: [150, 300] }], sort: [{ field: 'at', direction: 'desc' }], limit: 10 } },
  { name: 'isNull / notNull', spec: { filters: [{ field: 'score', op: 'isNull' }], limit: 10 } },
  { name: 'isEmpty', spec: { filters: [{ field: 'body', op: 'isEmpty' }], limit: 10 } },
  { name: 'prefix', spec: { filters: [{ field: 'title', op: 'prefix', value: '铜' }], limit: 10 } },
  { name: '布尔过滤', spec: { filters: [{ field: 'pinned', op: 'eq', value: true }], sort: [{ field: 'at', direction: 'asc' }], limit: 10 } },
];

const aggregateSpecs = [
  { name: '无分组全量指标', spec: { metrics: [{ kind: 'count' }, { kind: 'sum', field: 'score' }, { kind: 'avg', field: 'score' }, { kind: 'min', field: 'at' }, { kind: 'max', field: 'at' }] } },
  { name: '按 category 分组多指标', spec: { groupBy: ['category'], metrics: [{ kind: 'count' }, { kind: 'countDistinct', field: 'projectId' }, { kind: 'sum', field: 'score' }, { kind: 'avg', field: 'score' }, { kind: 'min', field: 'at' }, { kind: 'max', field: 'at' }] } },
  { name: '过滤后按 projectId 分组', spec: { filters: [{ field: 'pinned', op: 'eq', value: false }], groupBy: ['projectId'], metrics: [{ kind: 'count' }, { kind: 'sum', field: 'score' }] } },
];

const groupedSpecs = [
  { name: '按类别分组 + 全部指标 + 组内倒序', spec: { groupBy: ['category'], sort: [{ field: 'at', direction: 'desc' }], metrics: [{ kind: 'count' }, { kind: 'countDistinct', field: 'projectId' }, { kind: 'sum', field: 'score' }, { kind: 'avg', field: 'score' }, { kind: 'min', field: 'at' }, { kind: 'max', field: 'at' }] } },
  { name: '类别+项目双键分组 + 过滤', spec: { filters: [{ field: 'pinned', op: 'eq', value: false }], groupBy: ['category', 'projectId'], sort: [{ field: 'at', direction: 'asc' }], metrics: [{ kind: 'count' }, { kind: 'sum', field: 'score' }] } },
];

const keySpecs = [
  { name: '全部 id', spec: {} },
  { name: '等值过滤', spec: { filters: [{ field: 'projectId', op: 'eq', value: 'p1' }] } },
  { name: 'OR 条件', spec: { orFilters: [{ field: 'category', op: 'eq', value: 'a' }, { field: 'at', op: 'gte', value: 300 }] } },
  { name: '关键字', spec: { match: { fields: ['title', 'body'], term: '报价' } } },
];

/** 已被契约套件实际覆盖的适配器能力 id（注册表一致性守卫用）。 */
const exercisedCapabilities = new Set();

/** 校验套件实测支持项与 capabilities.mjs 声明一致；conditional 表示依赖注入项/表声明，两种取值都兼容。 */
function assertCapabilityCompatible(capability, { transaction, versionedWrites, shapes }) {
  const cap = getCapability(capability);
  exercisedCapabilities.add(cap.id);
  assert.ok(shapes.includes(cap.shape), `${cap.id} 形状 ${cap.shape} 不在本套件适用范围（${shapes.join('/')}）`);
  if (cap.transaction === true) assert.equal(transaction, true, `${cap.id}：声明提供事务，套件必须实测事务`);
  else if (cap.transaction === false) assert.equal(transaction, false, `${cap.id}：声明不提供事务，不得假装原子`);
  if (cap.versionedWrites === true) assert.equal(versionedWrites, true, `${cap.id}：声明版本比较写，套件必须实测版本语义`);
  else if (cap.versionedWrites === false) assert.equal(versionedWrites, false, `${cap.id}：声明不提供版本比较写`);
  return cap;
}

/** 已被套件覆盖的适配器 id 快照（供注册表全覆盖断言）。 */
export function exercisedCapabilityIds() {
  return [...exercisedCapabilities];
}

/**
 * @param {{
 *   capability?: string,
 *   name: string,
 *   createSource: () => Promise<{ source: object, close?: () => void }>,
 *   expectedEngine: 'sql' | 'memory',
 *   supports?: { transaction?: boolean, versionedWrites?: boolean },
 * }} config
 */
export function defineDataSourceContractTests(config) {
  const { name, capability, createSource, expectedEngine, supports = {} } = config;
  const versionedWrites = Boolean(supports.versionedWrites ?? supports.versioned);
  if (capability) {
    assertCapabilityCompatible(capability, {
      transaction: Boolean(supports.transaction),
      versionedWrites,
      shapes: ['data-source', 'sql-store'],
    });
  }
  const withTransaction = Boolean(supports.transaction);
  const withVersion = versionedWrites;

  describe(`DataSource 契约 · ${name}`, () => {
    const fresh = async () => {
      const handle = await createSource();
      return { source: handle.source, close: typeof handle.close === 'function' ? handle.close : () => {} };
    };

    it('CRUD：save/get/list/remove 与缺失返回 null', async () => {
      const { source, close } = await fresh();
      try {
        assert.equal(await source.get('missing'), null);
        const n1 = structuredClone(seedNotes[0]);
        const n2 = structuredClone(seedNotes[1]);
        const n4 = structuredClone(seedNotes[3]);
        await source.save(n1);
        await source.save(n2);
        await source.save(n4);
        const got = await source.get('n1');
        assert.equal(got.id, 'n1');
        assert.equal(got.title, '报价单 1');
        assert.equal(got.pinned, true);
        assert.deepEqual(got.meta, { tags: ['a'] });
        assert.equal(await source.get('missing'), null);

        assert.deepEqual((await source.list()).rows.map((r) => r.id), ['n1', 'n2', 'n4']);
        assert.deepEqual((await source.list({ where: { projectId: 'p1' } })).rows.map((r) => r.id), ['n1', 'n2']);
        assert.deepEqual((await source.list({ orderBy: { field: 'at', direction: 'desc' } })).rows.map((r) => r.id), ['n4', 'n2', 'n1']);
        assert.deepEqual((await source.list({ limit: 2 })).rows.map((r) => r.id), ['n1', 'n2']);
        assert.deepEqual((await source.list({ offset: 1, limit: 2 })).rows.map((r) => r.id), ['n2', 'n4']);

        const page1 = await source.list({ orderBy: { field: 'at', direction: 'asc' }, limit: 2 });
        assert.deepEqual(page1.rows.map((r) => r.id), ['n1', 'n2']);
        assert.equal(typeof page1.nextCursor, 'string');
        const page2 = await source.list({ orderBy: { field: 'at', direction: 'asc' }, limit: 2, cursor: page1.nextCursor });
        assert.deepEqual(page2.rows.map((r) => r.id), ['n4']);
        assert.equal(page2.nextCursor, undefined);

        await source.remove('n2');
        assert.equal(await source.get('n2'), null);
        assert.deepEqual((await source.list()).rows.map((r) => r.id), ['n1', 'n4']);
      } finally {
        close();
      }
    });

    it('查询下推/回退：select 与 D04 内存内核逐行一致（含游标翻页）', async () => {
      const { source, close } = await fresh();
      try {
        await seedAll(source);
        const allRows = (await source.list()).rows;
        assert.equal(allRows.length, seedNotes.length);
        const scope = scopeOf(source);
        for (const { name: label, spec } of querySpecs) {
          const viaSource = await querySource(source, spec);
          const viaKernel = runQueryInMemory(allRows, spec, scope);
          assert.equal(viaSource.engine, expectedEngine, `${label}：engine 不符`);
          assert.deepEqual(viaSource.rows, viaKernel.rows, `${label}：结果不一致`);
          assert.equal(viaSource.nextCursor, viaKernel.nextCursor, `${label}：游标不一致`);
        }
        // 分页走完与一次取全同序同集合
        const full = await querySource(source, { sort: [{ field: 'at', direction: 'asc' }], limit: 100 });
        const collected = [];
        let cursor;
        for (let guard = 0; guard < 20; guard += 1) {
          const page = await querySource(source, { sort: [{ field: 'at', direction: 'asc' }], limit: 3, cursor });
          collected.push(...page.rows.map((r) => r.id));
          cursor = page.nextCursor;
          if (!cursor) break;
        }
        assert.deepEqual(collected, full.rows.map((r) => r.id));
      } finally {
        close();
      }
    });

    it('聚合与分组：与 D04 内存内核逐组、逐行、逐指标一致；分组游标不拆组', async () => {
      const { source, close } = await fresh();
      try {
        await seedAll(source);
        const allRows = (await source.list()).rows;
        const scope = scopeOf(source);
        for (const { name: label, spec } of aggregateSpecs) {
          const viaSource = await aggregateSource(source, spec);
          const viaKernel = runAggregateInMemory(allRows, spec, scope);
          assert.deepEqual(viaSource, viaKernel, `聚合不一致：${label}`);
        }
        for (const { name: label, spec } of groupedSpecs) {
          const viaSource = await groupedQuerySource(source, spec);
          const viaKernel = runGroupedQueryInMemory(allRows, spec, scope);
          assert.equal(viaSource.engine, expectedEngine, `${label}：engine 不符`);
          assert.deepEqual(viaSource.groups, viaKernel.groups, `分组不一致：${label}`);
          assert.equal(viaSource.nextCursor, viaKernel.nextCursor, `分组游标不一致：${label}`);
        }
        // 分组游标翻页：按组翻页不拆分同一组，逐页取完与一次取全一致
        const spec = {
          groupBy: ['category'],
          sort: [{ field: 'at', direction: 'desc' }],
          metrics: [{ kind: 'count' }, { kind: 'sum', field: 'score', as: 'sumScore' }],
        };
        const oneShot = await groupedQuerySource(source, { ...spec, limit: 100 });
        const expected = oneShot.groups.map((g) => ({ keys: g.keys, count: g.count, metrics: g.metrics, ids: g.rows.map((r) => r.id) }));
        const pages = [];
        let cursor;
        for (let guard = 0; guard < 10; guard += 1) {
          const page = await groupedQuerySource(source, { ...spec, limit: 2, cursor });
          assert.equal(page.groups.length <= 2, true);
          for (const g of page.groups) pages.push({ keys: g.keys, count: g.count, metrics: g.metrics, ids: g.rows.map((r) => r.id) });
          cursor = page.nextCursor;
          if (!cursor) break;
        }
        assert.deepEqual(pages, expected);
      } finally {
        close();
      }
    });

    it('匹配键查询：只产出 id 且逐页一致', async () => {
      const { source, close } = await fresh();
      try {
        await seedAll(source);
        const allRows = (await source.list()).rows;
        const scope = scopeOf(source);
        for (const { name: label, spec } of keySpecs) {
          const viaSource = await queryKeysSource(source, { ...spec, limit: 2 });
          const viaKernel = runKeyQueryInMemory(allRows, { ...spec, limit: 2 }, scope);
          assert.equal(viaSource.engine, expectedEngine, `${label}：engine 不符`);
          assert.deepEqual(viaSource.ids, viaKernel.ids, `键查询不一致：${label}`);
          assert.equal(viaSource.nextCursor, viaKernel.nextCursor, `键查询游标不一致：${label}`);
        }
        const all = await queryKeysSource(source, { limit: 100 });
        const collected = [];
        let cursor;
        for (let guard = 0; guard < 20; guard += 1) {
          const page = await queryKeysSource(source, { limit: 2, cursor });
          collected.push(...page.ids);
          cursor = page.nextCursor;
          if (!cursor) break;
        }
        assert.deepEqual(collected, all.ids);
        assert.deepEqual(all.ids, all.ids.slice().sort());
      } finally {
        close();
      }
    });

    it('非法输入直接报错：未知字段、坏游标、分组/键游标不匹配', async () => {
      const { source, close } = await fresh();
      try {
        await seedAll(source, seedNotes.slice(0, 2));
        await assert.rejects(() => querySource(source, { filters: [{ field: 'nope', op: 'eq', value: 1 }] }), /字段不支持查询：nope/);
        await assert.rejects(() => querySource(source, { cursor: 'xxx-not-base64' }), /游标不合法/);
        await assert.rejects(() => groupedQuerySource(source, { groupBy: [] }), /分组查询至少需要一个分组字段/);
        await assert.rejects(() => groupedQuerySource(source, { groupBy: ['category'], cursor: encodeCursor(['a', 'b']) }), /游标与分组字段不匹配/);
        await assert.rejects(() => queryKeysSource(source, { cursor: encodeCursor(['a', 'b']) }), /游标与键查询不匹配/);
        await assert.rejects(() => queryKeysSource(source, { filters: [{ field: 'nope', op: 'eq', value: 1 }] }), /字段不支持查询：nope/);
      } finally {
        close();
      }
    });

    it('事务能力：有则回滚/提交/事务内可见；无则不挂 transaction（调用方判空）', async () => {
      const { source, close } = await fresh();
      try {
        if (!withTransaction) {
          assert.equal(typeof source.transaction, 'undefined');
          return;
        }
        assert.equal(typeof source.transaction, 'function');
        await assert.rejects(
          () => source.transaction(async (tx) => {
            await tx.save(structuredClone(seedNotes[0]));
            await tx.save(structuredClone(seedNotes[1]));
            assert.equal((await tx.get('n1')).title, '报价单 1');
            throw new Error('故意失败');
          }),
          /故意失败/,
        );
        assert.equal(await source.get('n1'), null);
        assert.equal(await source.get('n2'), null);

        const result = await source.transaction(async (tx) => {
          await tx.save(structuredClone(seedNotes[0]));
          await tx.save(structuredClone(seedNotes[1]));
          return 'ok';
        });
        assert.equal(result, 'ok');
        assert.equal((await source.get('n1')).id, 'n1');
        assert.equal((await source.get('n2')).id, 'n2');
      } finally {
        close();
      }
    });

    it('版本语义：新行 1 / 普通 save 库自增不信任旧版本 / expectVersion 比较写 409 / 缺失行 409', async () => {
      if (!withVersion) {
        const { source, close } = await fresh();
        try {
          assert.equal(typeof source.transaction === 'function' ? 'has-tx' : 'no-tx', withTransaction ? 'has-tx' : 'no-tx');
        } finally {
          close();
        }
        return;
      }
      const { source, close } = await fresh();
      try {
        const entity = structuredClone(seedNotes[0]);
        await source.save(entity);
        assert.equal(entity.version, 1, '新行版本应为 1 并写回实体');
        assert.equal((await source.get('n1')).version, 1);

        await source.save(entity);
        assert.equal(entity.version, 2, '普通 save 由库自增');
        const reloaded = await source.get('n1');
        assert.equal(reloaded.version, 2);

        reloaded.version = 99; // 实体带来旧/脏版本，普通 save 必须不信任
        reloaded.title = 'v3';
        await source.save(reloaded);
        assert.equal(reloaded.version, 3);
        assert.equal((await source.get('n1')).version, 3);

        const a = await source.get('n1');
        const b = await source.get('n1');
        a.title = 'A 先写';
        b.title = 'B 后写';
        await source.save(a, { expectVersion: a.version });
        assert.equal((await source.get('n1')).version, 4);
        assert.equal((await source.get('n1')).title, 'A 先写');
        await assert.rejects(
          () => source.save(b, { expectVersion: b.version }),
          (error) => {
            assert.equal(error instanceof ConflictError, true);
            assert.equal(error.name, 'ConflictError');
            assert.equal(error.status, 409);
            assert.equal(error.expected, 3);
            assert.equal(error.actual, 4);
            return true;
          },
        );
        assert.equal((await source.get('n1')).title, 'A 先写', '冲突时绝不静默覆盖');

        await assert.rejects(
          () => source.save(structuredClone(seedNotes[1]), { expectVersion: 1 }),
          (error) => error instanceof ConflictError && error.status === 409 && error.actual === null,
        );
        await assert.rejects(
          () => source.save({ ...structuredClone(seedNotes[0]), version: 4 }, { expectVersion: 0 }),
          (error) => error instanceof ConflictError && error.status === 409,
        );
        // 携带旧实体版本字段但 expectVersion 命中 → 以期望版本为准成功，结果 = expected + 1
        await source.save({ ...structuredClone(seedNotes[0]), version: 99, title: 'compare-ok' }, { expectVersion: 4 });
        assert.equal((await source.get('n1')).version, 5);
        assert.equal((await source.get('n1')).title, 'compare-ok');
      } finally {
        close();
      }
    });
  });
}

/**
 * 集合级存储（collection-store 形状）契约测试：list/get/save/remove/replace。
 * 适用于 createJsonFileStore / createSqliteFileStore 等不经 DataSource 端口的文件存储。
 * @param {{ name: string, createStore: (dir: string) => object }} config
 */
export function defineCollectionStoreContractTests({ capability, name, createStore }) {
  if (capability) {
    assertCapabilityCompatible(capability, {
      transaction: false,
      versionedWrites: false,
      shapes: ['collection-store'],
    });
  }
  describe(`CollectionStore 契约 · ${name}`, () => {
    const fresh = () => {
      const dir = mkdtempSync(join(tmpdir(), 'kaiwu-store-'));
      const store = createStore(dir);
      return { store, dir, close: () => rmSync(dir, { recursive: true, force: true }) };
    };

    it('空库：list 为空、缺失 get 返回 null', () => {
      const { store, close } = fresh();
      try {
        assert.deepEqual(store.list('notes'), []);
        assert.equal(store.get('notes', 'missing'), null);
      } finally {
        close();
      }
    });

    it('save 新行落库并补 id；重复 save 更新保留 createdAt；list 返回深拷贝', () => {
      const { store, close } = fresh();
      try {
        const first = store.save('notes', { title: '报价单' });
        assert.equal(typeof first.id, 'string');
        assert.ok(first.id);
        const got = store.get('notes', first.id);
        assert.equal(got.title, '报价单');
        const createdAt = first.createdAt;
        const second = store.save('notes', { ...first, title: '报价单 v2' });
        assert.equal(second.createdAt, createdAt, '更新保留 createdAt');
        assert.equal(second.title, '报价单 v2');
        const listed = store.list('notes');
        assert.equal(listed.length, 1);
        listed[0].title = '外部篡改';
        assert.equal(store.get('notes', first.id).title, '报价单 v2', 'list 必须返回深拷贝');
      } finally {
        close();
      }
    });

    it('集合隔离：两个集合互不串扰', () => {
      const { store, close } = fresh();
      try {
        const a = store.save('notes', { title: 'n1' });
        store.save('orders', { total: 10 });
        assert.deepEqual(store.list('notes').map((r) => r.id), [a.id]);
        assert.equal(store.list('orders').length, 1);
      } finally {
        close();
      }
    });

    it('remove：存在返回 true 并删除；缺失返回 false', () => {
      const { store, close } = fresh();
      try {
        const row = store.save('notes', { title: 'x' });
        assert.equal(store.remove('notes', row.id), true);
        assert.equal(store.get('notes', row.id), null);
        assert.equal(store.remove('notes', row.id), false);
      } finally {
        close();
      }
    });

    it('replace：整体替换集合内容', () => {
      const { store, close } = fresh();
      try {
        store.save('notes', { title: '旧一' });
        store.save('notes', { title: '旧二' });
        const next = store.replace('notes', [{ id: 'n9', title: '新九' }]);
        assert.deepEqual(next.map((r) => r.id), ['n9']);
        assert.equal(store.get('notes', 'n9').title, '新九');
      } finally {
        close();
      }
    });

    it('非法集合名显式拒绝', () => {
      const { store, close } = fresh();
      try {
        assert.throws(() => store.list('Notes'), /非法集合名/);
        assert.throws(() => store.get('Notes', 'x'), /非法集合名/);
      } finally {
        close();
      }
    });
  });
}
