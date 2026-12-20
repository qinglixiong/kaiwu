/**
 * DataSource 契约测试套件（E04 + E02）：一份断言跑遍每套适配器。
 * 任何适配器只要通过本套件，即可被 E01 路由/仓储与业务按同一端口替换使用。
 */
import assert from 'node:assert/strict';
import {
  ConflictError,
  aggregateSource,
  groupedQuerySource,
  queryKeysSource,
  querySource,
} from '../../E02_orm/src/index.mjs';

export const FIELDS = ['id', 'title', 'done', 'priority', 'bucket', 'score', 'category', 'tags'];

/** 固定夹具：11 行，覆盖布尔/整数/字符串/JSON 数组/缺失字段（SQL NULL）。 */
export const ROWS = [
  { id: 'n1', title: 'Alpha 报告', done: false, priority: 2, bucket: 'work', score: 10, category: 'a', tags: ['x', 'y'] },
  { id: 'n2', title: 'Beta 计划', done: true, priority: 1, bucket: 'work', score: 20, category: 'b', tags: [] },
  { id: 'n3', title: 'Gamma 100% 完成', done: false, priority: 1, bucket: 'life', score: 5, category: 'a' },
  { id: 'n4', title: 'delta 50_50', done: true, priority: 3, bucket: 'life', score: 30, category: 'c' },
  { id: 'n5', title: 'Echo 报告', done: false, priority: 2, bucket: 'work', score: 15, category: 'b' },
  { id: 'n6', title: 'Foxtrot', done: true, priority: 2, bucket: 'misc', score: 25 },
  { id: 'n7', title: 'Golf 计划', done: false, priority: 1, bucket: 'work', score: 5, category: 'a' },
  { id: 'n8', title: 'Hotel', done: true, priority: 3, bucket: 'misc', score: 35, category: 'c' },
  { id: 'n9', title: 'India 报告', done: false, priority: 2, bucket: 'life', score: 20, category: 'b' },
  { id: 'n10', title: 'Juliet', done: true, priority: 1, bucket: 'work', score: 10, category: 'a' },
  { id: 'n11', title: 'Kilo', done: false, priority: 3, bucket: 'work', score: 40, category: 'c' },
];

const ids = (rows) => rows.map((r) => r.id);
const sortIds = (list) => [...list].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

async function prepare(make, versioned = false) {
  const ds = await make({ versioned });
  if (typeof ds.init === 'function') await ds.init();
  else if (typeof ds.ensureSchema === 'function') await ds.ensureSchema();
  return ds;
}

/**
 * @param {{ make: (o?: {versioned?: boolean}) => Promise<object>|object, versionedCapable?: boolean, transaction?: boolean, queryEngine: 'sql'|'memory', label?: string }} options
 */
export async function dataSourceContract(options) {
  const { make, versionedCapable = false, transaction = false, queryEngine, label = 'adapter' } = options;

  // ---------- 1. 基础 CRUD ----------
  {
    const ds = await prepare(make, false);
    assert.equal(await ds.get('missing'), null, `${label}: get 不存在的 id 必须返回 null`);
    const note = { id: 't1', title: 'T1', done: false, priority: 1, bucket: 'work', score: 5, category: 'a', tags: ['x'] };
    await ds.save(structuredClone(note));
    assert.deepEqual(await ds.get('t1'), note, `${label}: save 后 get 必须还原实体`);
    await ds.save({ ...note, title: 'T1-updated', tags: ['x', 'z'] });
    assert.deepEqual(await ds.get('t1'), { ...note, title: 'T1-updated', tags: ['x', 'z'] }, `${label}: 同 id 再 save 覆盖更新`);
    await ds.remove('t1');
    assert.equal(await ds.get('t1'), null, `${label}: remove 后 get 为 null`);
    assert.deepEqual((await ds.list()).rows, [], `${label}: remove 后 list 为空`);
  }

  // ---------- 2. 夹具源：列表查询 ----------
  const ds = await prepare(make, false);
  for (const row of ROWS) await ds.save(structuredClone(row));

  {
    const all = await ds.list();
    assert.deepEqual(ids(all.rows), sortIds(ids(ROWS)), `${label}: list 默认按 id 升序返回全部`);
  }
  {
    const work = await ds.list({ where: { bucket: 'work' } });
    assert.deepEqual(ids(work.rows), ['n1', 'n10', 'n11', 'n2', 'n5', 'n7'], `${label}: list where 等值过滤`);
  }
  {
    const none = await ds.list({ where: { category: null } });
    assert.deepEqual(ids(none.rows), [], `${label}: list where null 不匹配任何行（对齐 SQL = NULL）`);
  }
  {
    await assert.rejects(() => ds.list({ where: { nope: 1 } }), /字段不支持查询/, `${label}: list 未知过滤字段必须报错`);
  }
  {
    const page1 = await ds.list({ orderBy: { field: 'priority', direction: 'desc' }, limit: 3 });
    assert.deepEqual(ids(page1.rows), ['n11', 'n4', 'n8'], `${label}: list orderBy desc + id 兜底 + limit`);
    assert.ok(page1.nextCursor, `${label}: list 首页应带 nextCursor`);
    const seen = [...ids(page1.rows)];
    let cursor = page1.nextCursor;
    while (cursor) {
      const page = await ds.list({ orderBy: { field: 'priority', direction: 'desc' }, limit: 3, cursor });
      seen.push(...ids(page.rows));
      cursor = page.nextCursor;
    }
    assert.equal(seen.length, ROWS.length, `${label}: list 游标翻页不重不漏`);
    assert.deepEqual(seen, ['n11', 'n4', 'n8', 'n1', 'n5', 'n6', 'n9', 'n10', 'n2', 'n3', 'n7'], `${label}: list 游标翻页顺序正确`);
  }
  {
    const offsetPage = await ds.list({ offset: 2, limit: 3 });
    assert.deepEqual(ids(offsetPage.rows), ['n11', 'n2', 'n3'], `${label}: list offset + limit`);
  }
  {
    // 键集分页：第一页之后插入更小 id，第二页不漂移、不重复
    const first = await ds.list({ orderBy: { field: 'id', direction: 'asc' }, limit: 3 });
    assert.deepEqual(ids(first.rows), ['n1', 'n10', 'n11'], `${label}: 键集首页`);
    await ds.save({ id: 'n0', title: '新插入', done: false, priority: 1, bucket: 'work', score: 1, category: 'a' });
    const second = await ds.list({ orderBy: { field: 'id', direction: 'asc' }, limit: 3, cursor: first.nextCursor });
    assert.deepEqual(ids(second.rows), ['n2', 'n3', 'n4'], `${label}: 键集游标不随写入漂移`);
    await ds.remove('n0');
  }
  {
    const desc = await ds.list({ orderBy: { field: 'score', direction: 'desc' } });
    assert.deepEqual(ids(desc.rows), ['n11', 'n8', 'n4', 'n6', 'n2', 'n9', 'n5', 'n1', 'n10', 'n3', 'n7'], `${label}: list 无 limit 返回全部并排序`);
  }
  {
    await ds.remove('n1');
    assert.equal(await ds.get('n1'), null, `${label}: remove 后 get 为 null`);
    const after = await ds.list();
    assert.equal(after.rows.length, ROWS.length - 1, `${label}: remove 后 list 数量减少`);
    await ds.save(structuredClone(ROWS[0]));
  }

  // ---------- 3. 结构化查询：querySource ----------
  {
    const def = await querySource(ds, {});
    assert.equal(def.engine, queryEngine, `${label}: 默认查询 engine=${queryEngine}`);
    assert.deepEqual(ids(def.rows), sortIds(ids(ROWS)), `${label}: 默认查询返回全部按 id 升序`);
    const tiny = await querySource(ds, { limit: 2 });
    assert.equal(tiny.rows.length, 2, `${label}: limit 生效`);
  }
  {
    const done = await querySource(ds, { filters: [{ field: 'done', op: 'eq', value: true }] });
    assert.deepEqual(ids(done.rows), ['n10', 'n2', 'n4', 'n6', 'n8'], `${label}: eq 布尔过滤`);
    const notDone = await querySource(ds, { filters: [{ field: 'done', op: 'ne', value: true }] });
    assert.deepEqual(ids(notDone.rows), ['n1', 'n11', 'n3', 'n5', 'n7', 'n9'], `${label}: ne 过滤`);
    const inList = await querySource(ds, { filters: [{ field: 'priority', op: 'in', value: [1, 3] }] });
    assert.deepEqual(ids(inList.rows), ['n10', 'n11', 'n2', 'n3', 'n4', 'n7', 'n8'], `${label}: in 过滤`);
    const between = await querySource(ds, { filters: [{ field: 'score', op: 'between', value: [10, 20] }] });
    assert.deepEqual(ids(between.rows), ['n1', 'n10', 'n2', 'n5', 'n9'], `${label}: between 过滤（闭区间）`);
    const like = await querySource(ds, { filters: [{ field: 'title', op: 'like', value: '报告' }] });
    assert.deepEqual(ids(like.rows), ['n1', 'n5', 'n9'], `${label}: like 子串（中文）`);
    const likeEscape = await querySource(ds, { filters: [{ field: 'title', op: 'like', value: '100%' }] });
    assert.deepEqual(ids(likeEscape.rows), ['n3'], `${label}: like 的 % 按字面转义`);
    const likeUnderscore = await querySource(ds, { filters: [{ field: 'title', op: 'like', value: '50_50' }] });
    assert.deepEqual(ids(likeUnderscore.rows), ['n4'], `${label}: like 的 _ 按字面转义`);
    const likeCase = await querySource(ds, { filters: [{ field: 'title', op: 'like', value: 'DELTA' }] });
    assert.deepEqual(ids(likeCase.rows), ['n4'], `${label}: like ASCII 大小写不敏感（对齐 SQLite LIKE）`);
    const prefix = await querySource(ds, { filters: [{ field: 'title', op: 'prefix', value: 'Echo' }] });
    assert.deepEqual(ids(prefix.rows), ['n5'], `${label}: prefix 前缀`);
    const isNull = await querySource(ds, { filters: [{ field: 'category', op: 'isNull' }] });
    assert.deepEqual(ids(isNull.rows), ['n6'], `${label}: isNull（缺失/ NULL）`);
    const notNull = await querySource(ds, { filters: [{ field: 'category', op: 'notNull' }] });
    assert.equal(notNull.rows.length, 10, `${label}: notNull`);
    const ors = await querySource(ds, {
      filters: [{ field: 'done', op: 'eq', value: false }],
      orFilters: [{ field: 'bucket', op: 'eq', value: 'misc' }, { field: 'priority', op: 'eq', value: 3 }],
    });
    assert.deepEqual(ids(ors.rows), ['n11'], `${label}: filters 与 orFilters 是 AND 关系，orFilters 内部是 OR`);
    const match = await querySource(ds, { match: { term: '报告', fields: ['title'] } });
    assert.deepEqual(ids(match.rows), ['n1', 'n5', 'n9'], `${label}: match 关键字`);
  }
  {
    const sortSpec = { sort: [{ field: 'priority', direction: 'desc' }, { field: 'score', direction: 'asc' }], limit: 4 };
    const p1 = await querySource(ds, sortSpec);
    assert.deepEqual(ids(p1.rows), ['n4', 'n8', 'n11', 'n1'], `${label}: 多字段排序 + id 兜底 + limit`);
    assert.ok(p1.nextCursor, `${label}: query 首页带 nextCursor`);
    const p2 = await querySource(ds, { ...sortSpec, cursor: p1.nextCursor });
    assert.deepEqual(ids(p2.rows), ['n5', 'n9', 'n6', 'n3'], `${label}: query 游标翻页第二页`);
    const p3 = await querySource(ds, { ...sortSpec, cursor: p2.nextCursor });
    assert.deepEqual(ids(p3.rows), ['n7', 'n10', 'n2'], `${label}: query 游标翻页第三页`);
    assert.equal(p3.nextCursor, undefined, `${label}: query 最后一页无 nextCursor`);
    const offset = await querySource(ds, { ...sortSpec, offset: 4 });
    assert.deepEqual(ids(offset.rows), ['n5', 'n9', 'n6', 'n3'], `${label}: query offset`);
    const nullSort = await querySource(ds, { sort: [{ field: 'category', direction: 'asc' }] });
    assert.deepEqual(ids(nullSort.rows), ['n6', 'n1', 'n10', 'n3', 'n7', 'n2', 'n5', 'n9', 'n11', 'n4', 'n8'], `${label}: 排序 NULL 最小`);
  }
  {
    await assert.rejects(() => querySource(ds, { filters: [{ field: 'secret', op: 'eq', value: 1 }] }), /字段不支持查询/, `${label}: 未知过滤字段报错`);
    await assert.rejects(() => querySource(ds, { sort: [{ field: 'secret', direction: 'asc' }] }), /字段不支持查询/, `${label}: 未知排序字段报错`);
    await assert.rejects(() => querySource(ds, { match: { term: 'x', fields: ['secret'] } }), /字段不支持查询/, `${label}: 未知 match 字段报错`);
    await assert.rejects(() => querySource(ds, { cursor: '!!!bad' }), /游标/, `${label}: 非法游标报错`);
    await assert.rejects(() => querySource(ds, { sort: [{ field: 'score', direction: 'asc' }], cursor: 'WzFd' }), /游标/, `${label}: 游标与排序不匹配报错`);
  }

  // ---------- 4. 分组查询 selectGrouped ----------
  {
    const grouped = await groupedQuerySource(ds, {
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
    });
    assert.equal(grouped.engine, queryEngine, `${label}: 分组查询 engine=${queryEngine}`);
    assert.deepEqual(grouped.groups.map((g) => g.keys.bucket), ['life', 'misc'], `${label}: 分组按组键升序 + limit 组`);
    assert.ok(grouped.nextCursor, `${label}: 分组首页有 nextCursor`);
    const life = grouped.groups[0];
    assert.equal(life.count, 3, `${label}: 分组行数`);
    assert.deepEqual(life.metrics, { total: 3, sumScore: 55, avgScore: 55 / 3, minScore: 5, maxScore: 30, cats: 3 }, `${label}: 分组指标（life）`);
    assert.deepEqual(ids(life.rows), ['n4', 'n9', 'n3'], `${label}: 组内排序 + id 兜底`);
    const misc = grouped.groups[1];
    assert.deepEqual(misc.metrics, { total: 2, sumScore: 60, avgScore: 30, minScore: 25, maxScore: 35, cats: 1 }, `${label}: 分组指标（misc，缺失字段不进 countDistinct）`);
    assert.deepEqual(ids(misc.rows), ['n8', 'n6'], `${label}: 组内排序（misc）`);

    const page2 = await groupedQuerySource(ds, {
      groupBy: ['bucket'],
      metrics: [{ kind: 'count', as: 'total' }],
      cursor: grouped.nextCursor,
    });
    assert.deepEqual(page2.groups.map((g) => g.keys.bucket), ['work'], `${label}: 分组游标翻页第二页`);
    assert.equal(page2.nextCursor, undefined, `${label}: 分组最后一页无 nextCursor`);
    assert.deepEqual(ids(page2.groups[0].rows), ['n1', 'n10', 'n11', 'n2', 'n5', 'n7'], `${label}: 分组 work 组内默认 id 升序`);

    await assert.rejects(() => groupedQuerySource(ds, { groupBy: [], metrics: [{ kind: 'count' }] }), /分组查询至少需要/, `${label}: groupBy 为空报错`);
    await assert.rejects(() => groupedQuerySource(ds, {
      groupBy: ['bucket'],
      metrics: [{ kind: 'count' }],
      cursor: 'WyJ4IiwieSJd',
    }), /游标/, `${label}: 分组游标维度不匹配报错`);
  }

  // ---------- 5. 键查询 selectKeys ----------
  {
    const keys = await queryKeysSource(ds, { filters: [{ field: 'done', op: 'eq', value: true }], limit: 2 });
    assert.equal(keys.engine, queryEngine, `${label}: 键查询 engine=${queryEngine}`);
    assert.deepEqual(keys.ids, ['n10', 'n2'], `${label}: 键查询首屏按 id 升序`);
    assert.ok(keys.nextCursor, `${label}: 键查询首页有 nextCursor`);
    const page2 = await queryKeysSource(ds, { filters: [{ field: 'done', op: 'eq', value: true }], limit: 2, cursor: keys.nextCursor });
    assert.deepEqual(page2.ids, ['n4', 'n6'], `${label}: 键查询第二页`);
    const page3 = await queryKeysSource(ds, { filters: [{ field: 'done', op: 'eq', value: true }], limit: 2, cursor: page2.nextCursor });
    assert.deepEqual(page3.ids, ['n8'], `${label}: 键查询最后一页`);
    assert.equal(page3.nextCursor, undefined, `${label}: 键查询最后一页无 nextCursor`);
  }

  // ---------- 6. 聚合 aggregate ----------
  {
    const grand = await aggregateSource(ds, {
      metrics: [
        { kind: 'count' },
        { kind: 'sum', field: 'score' },
        { kind: 'avg', field: 'score' },
        { kind: 'min', field: 'score' },
        { kind: 'max', field: 'score' },
      ],
    });
    assert.equal(grand.length, 1, `${label}: 无 groupBy 聚合返回一行`);
    assert.equal(grand[0].metrics.count_all, 11, `${label}: 聚合 count`);
    assert.equal(grand[0].metrics.sum_score, 215, `${label}: 聚合 sum`);
    assert.equal(grand[0].metrics.avg_score, 215 / 11, `${label}: 聚合 avg`);
    assert.equal(grand[0].metrics.min_score, 5, `${label}: 聚合 min`);
    assert.equal(grand[0].metrics.max_score, 40, `${label}: 聚合 max`);
    const byBucket = await aggregateSource(ds, {
      groupBy: ['bucket'],
      metrics: [{ kind: 'count', as: 'n' }],
      filters: [{ field: 'score', op: 'gte', value: 10 }],
    });
    assert.deepEqual(byBucket.map((r) => [r.keys.bucket, r.metrics.n]), [['life', 2], ['misc', 2], ['work', 5]], `${label}: 分组聚合带过滤`);
  }

  // ---------- 7. 事务（可选能力） ----------
  if (transaction) {
    const txds = await prepare(make, false);
    assert.equal(typeof txds.transaction, 'function', `${label}: 声明支持事务则必须提供 transaction`);
    await txds.transaction(async (tx) => {
      await tx.save({ id: 'tx1', title: 'tx1', done: false, priority: 1, bucket: 'work', score: 1, category: 'a' });
      await tx.save({ id: 'tx2', title: 'tx2', done: true, priority: 1, bucket: 'work', score: 2, category: 'a' });
    });
    assert.equal((await txds.get('tx1'))?.title, 'tx1', `${label}: 事务提交后可见`);
    await assert.rejects(() => txds.transaction(async (tx) => {
      await tx.save({ id: 'tx3', title: 'tx3', done: false, priority: 1, bucket: 'work', score: 3, category: 'a' });
      throw new Error('boom');
    }), /boom/, `${label}: 事务内抛错透传`);
    assert.equal(await txds.get('tx3'), null, `${label}: 事务回滚不留半写`);
    assert.equal((await txds.get('tx1'))?.title, 'tx1', `${label}: 回滚不影响已提交数据`);
  } else {
    assert.equal(typeof ds.transaction, 'undefined', `${label}: 不支持的适配器不得伪造 transaction`);
  }

  // ---------- 8. 版本 CAS（声明 version 列的适配器） ----------
  if (versionedCapable) {
    const vds = await prepare(make, true);
    const e1 = { id: 'v1', title: 'v1', done: false, priority: 1, bucket: 'work', score: 1, category: 'a' };
    await vds.save(e1);
    assert.equal(e1.version, 1, `${label}: 新行落版本 1`);
    assert.equal((await vds.get('v1')).version, 1, `${label}: get 带版本 1`);
    await vds.save({ ...e1, title: 'v1-auto' });
    assert.equal((await vds.get('v1')).version, 2, `${label}: 普通 save 库自增版本`);
    await vds.save({ id: 'v1', title: 'v1-cas', done: false, priority: 1, bucket: 'work', score: 1, category: 'a' }, { expectVersion: 2 });
    const afterCas = await vds.get('v1');
    assert.equal(afterCas.version, 3, `${label}: expectVersion 命中后版本 +1`);
    assert.equal(afterCas.title, 'v1-cas', `${label}: expectVersion 命中后写入生效`);
    await assert.rejects(
      () => vds.save({ id: 'v1', title: 'stale', done: false, priority: 1, bucket: 'work', score: 1, category: 'a' }, { expectVersion: 2 }),
      (error) => error instanceof ConflictError && error.status === 409 && error.expected === 2 && error.actual === 3,
      `${label}: 陈旧版本比较写必须 409 ConflictError(expected=2, actual=3)`,
    );
    const unchanged = await vds.get('v1');
    assert.equal(unchanged.title, 'v1-cas', `${label}: 冲突写入不得覆盖数据`);
    assert.equal(unchanged.version, 3, `${label}: 冲突写入不得改版本`);
    await vds.save({ id: 'v2', title: 'new', done: false, priority: 1, bucket: 'work', score: 1, category: 'a' }, { expectVersion: 1 });
    assert.equal((await vds.get('v2')).version, 1, `${label}: 新行带 expectVersion 落版本 1`);
  }

  // ---------- 9. 字段白名单连通性 ----------
  assert.ok(Array.isArray(ds.fields), `${label}: 适配器应暴露 fields 白名单`);
  assert.ok(ds.fields.includes('title'), `${label}: fields 白名单包含 title`);
}