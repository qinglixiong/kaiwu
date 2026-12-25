// A07 单测：localStorage 数据源（DataSource 端口：CRUD/列表/版本比较写/可选查询能力）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalStorageDataSource, ConflictError, QueryError } from '../src/index.mjs';

const seed = () => [
  { id: 'n1', projectId: 'p1', title: 'Alpha 报价', at: 100, pinned: true, score: 5 },
  { id: 'n2', projectId: 'p1', title: 'Beta 施工', at: 200, pinned: false, score: 3 },
  { id: 'n3', projectId: 'p2', title: 'Gamma 报价', at: 300, pinned: false },
];

/** 内存版 localStorage 替身（Map 后端），供跨实例持久化断言。 */
function makeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    _map: map,
  };
}

test('CRUD + 克隆隔离：外部改返回值不影响库内数据', async () => {
  const src = createLocalStorageDataSource({ storage: makeStorage(), rows: seed() });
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

test('list：where 等值、orderBy、limit/offset、cursor 优先于 offset', async () => {
  const src = createLocalStorageDataSource({ storage: makeStorage(), rows: seed() });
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
  const src = createLocalStorageDataSource({ storage: makeStorage(), versioned: true });
  await src.save({ id: 'v1', title: 'a', version: 0 });
  const v1 = await src.get('v1');
  assert.equal(v1.version, 1);

  await src.save({ id: 'v1', title: 'b', version: 1 }, { expectVersion: 1 });
  assert.equal((await src.get('v1')).version, 2);

  await assert.rejects(
    () => src.save({ id: 'v1', title: 'c', version: 2 }, { expectVersion: 1 }),
    (e) => e instanceof ConflictError && e.status === 409,
  );
  await assert.rejects(
    () => src.save({ id: 'missing', title: 'x' }, { expectVersion: 3 }),
    ConflictError,
  );
});

test('持久化：同一 storage 上新建实例可见先前写入（离线缓存可跨会话恢复）', async () => {
  const storage = makeStorage();
  const first = createLocalStorageDataSource({ storage, namespace: 'notes', rows: seed() });
  await first.save({ id: 'n4', projectId: 'p1', title: 'Delta', at: 150 });

  const second = createLocalStorageDataSource({ storage, namespace: 'notes' });
  assert.equal((await second.get('n4')).title, 'Delta');
  assert.equal((await second.list()).rows.length, 4);
});

test('list 过滤 + 排序 + 截断：where 等值、orderBy 倒序、limit 截断口径一致', async () => {
  const src = createLocalStorageDataSource({ storage: makeStorage(), rows: seed(), fields: ['id', 'projectId', 'title', 'at', 'pinned', 'score'] });
  const page = await src.list({
    where: { projectId: 'p1' },
    orderBy: { field: 'at', direction: 'desc' },
    limit: 2,
  });
  assert.deepEqual(page.rows.map((r) => r.id), ['n2', 'n1']);
});

test('无可用 storage 且未注入替身时直接报错，不做隐式回退', () => {
  assert.throws(() => createLocalStorageDataSource({ storage: undefined }), /localStorage/);
});

test('非法查询参数抛 QueryError(400)', async () => {
  const src = createLocalStorageDataSource({ storage: makeStorage(), rows: seed() });
  await assert.rejects(() => src.list({ orderBy: 'nope' }), QueryError);
});
