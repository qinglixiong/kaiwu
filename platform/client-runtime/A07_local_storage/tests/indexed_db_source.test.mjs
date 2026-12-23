// A07 单测：IndexedDB 数据源（注入伪造 indexedDB，覆盖 CRUD/列表/版本比较写/删除）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createIndexedDbDataSource, ConflictError } from '../src/index.mjs';
import { createFakeIndexedDB } from './fake_idb.mjs';

const seed = () => [
  { id: 'n1', projectId: 'p1', title: 'Alpha 报价', at: 100, pinned: true, score: 5 },
  { id: 'n2', projectId: 'p1', title: 'Beta 施工', at: 200, pinned: false, score: 3 },
  { id: 'n3', projectId: 'p2', title: 'Gamma 报价', at: 300, pinned: false },
];

test('CRUD + get 未命中返回 null', async () => {
  const idb = createFakeIndexedDB();
  const src = createIndexedDbDataSource({ indexedDB: idb, rows: seed() });

  assert.equal((await src.get('n1')).title, 'Alpha 报价');
  assert.equal(await src.get('missing'), null);

  await src.save({ id: 'n4', projectId: 'p1', title: 'Delta', at: 150 });
  assert.equal((await src.get('n4')).title, 'Delta');
  assert.equal((await src.list()).rows.length, 4);

  await src.remove('n4');
  assert.equal(await src.get('n4'), null);
});

test('list：where 等值、orderBy 倒序、limit 截断', async () => {
  const idb = createFakeIndexedDB();
  const src = createIndexedDbDataSource({ indexedDB: idb, rows: seed() });
  const filtered = await src.list({ where: { projectId: 'p1' }, orderBy: { field: 'at', direction: 'desc' } });
  assert.deepEqual(filtered.rows.map((r) => r.id), ['n2', 'n1']);
  const page = await src.list({ orderBy: { field: 'at', direction: 'asc' }, limit: 2 });
  assert.deepEqual(page.rows.map((r) => r.id), ['n1', 'n2']);
});

test('版本比较写：成功自增；过期 expectVersion 抛 ConflictError(409)', async () => {
  const idb = createFakeIndexedDB();
  const src = createIndexedDbDataSource({ indexedDB: idb, versioned: true });

  await src.save({ id: 'v1', title: 'a', version: 0 });
  assert.equal((await src.get('v1')).version, 1);

  await src.save({ id: 'v1', title: 'b', version: 1 }, { expectVersion: 1 });
  assert.equal((await src.get('v1')).version, 2);

  await assert.rejects(
    () => src.save({ id: 'v1', title: 'c', version: 2 }, { expectVersion: 1 }),
    (e) => e instanceof ConflictError && e.status === 409,
  );
});

test('list 过滤 + 排序 + 截断：where 等值、orderBy 倒序、limit 截断', async () => {
  const idb = createFakeIndexedDB();
  const src = createIndexedDbDataSource({ indexedDB: idb, rows: seed(), fields: ['id', 'projectId', 'title', 'at'] });
  const page = await src.list({
    where: { projectId: 'p1' },
    orderBy: { field: 'at', direction: 'desc' },
    limit: 2,
  });
  assert.deepEqual(page.rows.map((r) => r.id), ['n2', 'n1']);
});

test('无可用 indexedDB 且未注入替身时直接报错', () => {
  assert.throws(() => createIndexedDbDataSource({ indexedDB: undefined }), /IndexedDB/);
});
