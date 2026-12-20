// A06 单测：内存 mock 数据源（DataSource 端口全能力）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryDataSource, ConflictError, QueryError } from '../src/index.mjs';

const seed = () => [
  { id: 'n1', projectId: 'p1', title: 'Alpha 报价', at: 100, pinned: true, score: 5 },
  { id: 'n2', projectId: 'p1', title: 'Beta 施工', at: 200, pinned: false, score: 3 },
  { id: 'n3', projectId: 'p2', title: 'Gamma 报价', at: 300, pinned: false },
];

test('CRUD + 克隆隔离：外部改返回值不影响库内数据', async () => {
  const src = createMemoryDataSource({ rows: seed() });
  const got = await src.get('n1');
  assert.equal(got.title, 'Alpha 报价');
  got.title = '被外部改坏';
  assert.equal((await src.get('n1')).title, 'Alpha 报价');
  assert.equal(await src.get('missing'), null);
  await src.save({ id: 'n4', projectId: 'p1', title: 'Delta', at: 150 });
  assert.equal((await src.list()).rows.length, 4);
  await src.remove('n4');
  assert.equal(await src.get('n4'), null);
});

test('list：where 等值、orderBy/direction、limit/offset、cursor 优先于 offset', async () => {
  const src = createMemoryDataSource({ rows: seed() });
  const filtered = await src.list({ where: { projectId: 'p1' }, orderBy: { field: 'at', direction: 'desc' } });
  assert.deepEqual(filtered.rows.map((r) => r.id), ['n2', 'n1']);
  const page1 = await src.list({ orderBy: { field: 'at', direction: 'asc' }, limit: 2 });
  assert.deepEqual(page1.rows.map((r) => r.id), ['n1', 'n2']);
  assert.ok(page1.nextCursor);
  const page2 = await src.list({ orderBy: { field: 'at', direction: 'asc' }, limit: 2, cursor: page1.nextCursor, offset: 999 });
  assert.deepEqual(page2.rows.map((r) => r.id), ['n3'], '带 cursor 时忽略 offset');
  assert.equal(page2.nextCursor, undefined);
});

test('版本语义：新行落 1；普通保存自增；expectVersion 不匹配抛 ConflictError(409)', async () => {
  const src = createMemoryDataSource();
  await src.save({ id: 'v1', title: 'a', version: 0 });
  const v1 = await src.get('v1');
  assert.equal(v1.version, 1);
  await src.save({ ...v1, title: 'b' });
  assert.equal((await src.get('v1')).version, 2);
  await assert.rejects(src.save({ id: 'v1', title: 'c', version: 2 }, { expectVersion: 1 }), (e) => e instanceof ConflictError && e.status === 409);
  await src.save({ id: 'v1', title: 'c', version: 2 }, { expectVersion: 2 });
  assert.equal((await src.get('v1')).title, 'c');
  assert.equal((await src.get('v1')).version, 3);
});

test('transaction：成功整体落地；抛错回滚；并发调用串行', async () => {
  const src = createMemoryDataSource({ rows: seed() });
  await src.transaction(async (tx) => {
    await tx.save({ id: 'tx1', title: '事务内' });
    await tx.remove('n1');
  });
  assert.equal(await src.get('tx1') !== null, true);
  assert.equal(await src.get('n1'), null);

  await assert.rejects(src.transaction(async (tx) => {
    await tx.save({ id: 'tx2', title: '将回滚' });
    throw new Error('业务失败');
  }), /业务失败/);
  assert.equal(await src.get('tx2'), null);

  const order = [];
  await Promise.all([
    src.transaction(async (tx) => { order.push('a-start'); await new Promise((r) => setTimeout(r, 5)); await tx.save({ id: 's1', title: '1' }); order.push('a-end'); }),
    src.transaction(async (tx) => { order.push('b-start'); await tx.save({ id: 's2', title: '2' }); order.push('b-end'); }),
  ]);
  assert.deepEqual(order, ['a-start', 'a-end', 'b-start', 'b-end']);
});

test('可选查询能力：select / selectGrouped / selectKeys / aggregate，engine=memory', async () => {
  const src = createMemoryDataSource({ rows: seed(), fields: ['id', 'projectId', 'title', 'at', 'pinned', 'score'] });
  const q = await src.select({ filters: [{ field: 'projectId', op: 'eq', value: 'p1' }], sort: [{ field: 'at', direction: 'desc' }], limit: 1 });
  assert.equal(q.engine, 'memory');
  assert.deepEqual(q.rows.map((r) => r.id), ['n2']);
  assert.ok(q.nextCursor);
  const keys = await src.selectKeys({ filters: [{ field: 'pinned', op: 'eq', value: false }], limit: 10 });
  assert.deepEqual(keys.ids, ['n2', 'n3']);
  const grouped = await src.selectGrouped({ groupBy: ['projectId'], metrics: [{ kind: 'count' }, { kind: 'sum', field: 'at' }] });
  assert.deepEqual(grouped.groups.map((g) => g.keys.projectId), ['p1', 'p2']);
  assert.equal(grouped.groups[0].count, 2);
  assert.equal(grouped.groups[0].metrics.count_all, 2);
  assert.equal(grouped.groups[0].metrics.sum_at, 300);
  const agg = await src.aggregate({ groupBy: ['projectId'], metrics: [{ kind: 'avg', field: 'score' }] });
  assert.equal(agg[0].metrics.avg_score, 4);
  await assert.rejects(src.select({ filters: [{ field: '未知字段', op: 'eq', value: 1 }] }), (e) => e instanceof QueryError && /字段不支持查询/.test(e.message));
});