// J07 夹具工厂自测：确定性 clock/id、内存 KV 假库、memory/kv/remote/sql 四种 DataSource 假实现。
// 运行：node --test platform/quality/J07_fixtures/tests/fixtures.test.mjs（仓库根目录）
import test from 'node:test';
import assert from 'node:assert/strict';
import { defineTable } from '#e02';
import { ConflictError } from '#d06';
import {
  FixedClock,
  FixedIdGenerator,
  createInMemoryKvDb,
  createMemoryFixtureSource,
  createKvFixtureSource,
  createRemoteFixtureSource,
  createSqlFixtureSource,
  createFixtureDoubles,
} from '../src/index.mjs';

const ITEM_TABLE = defineTable({
  collection: 'fx_items',
  schema: {
    table: 'fx_items',
    columns: [
      { field: 'title', col: 'title', type: 'TEXT' },
      { field: 'done', col: 'done', type: 'INTEGER' },
    ],
  },
});

test('FixedClock：确定性 now，advance/set 可拨动，非法参数抛错', () => {
  const clock = new FixedClock(1000);
  assert.equal(clock.now(), 1000);
  assert.equal(clock.advance(50), 1050);
  assert.equal(clock.advance(-20), 1030);
  assert.equal(clock.set(2000), 2000);
  assert.equal(clock.now(), 2000);
  assert.throws(() => new FixedClock('x'), /整数毫秒/);
  assert.throws(() => clock.advance(1.5), /整数毫秒/);
});

test('FixedIdGenerator：递增唯一字符串，序号从 start+1 起，非法参数抛错', () => {
  const ids = new FixedIdGenerator({ prefix: 'fx', start: 9 });
  assert.equal(ids.newId(), 'fx-10');
  assert.equal(ids.newId(), 'fx-11');
  const second = new FixedIdGenerator();
  assert.equal(second.newId(), 'id-1');
  assert.notEqual(ids.newId(), second.newId());
  assert.throws(() => new FixedIdGenerator({ prefix: '' }), /非空字符串/);
  assert.throws(() => new FixedIdGenerator({ start: -1 }), /非负整数/);
});

test('createFixtureDoubles：打包确定性时钟与 ID 生成器', () => {
  const { clock, ids } = createFixtureDoubles({ clockStart: 42, idPrefix: 't', idStart: 3 });
  assert.equal(clock.now(), 42);
  assert.equal(ids.newId(), 't-4');
});

test('内存 KV 假库：set/get/delete/listKeys/getMany 往返', async () => {
  const db = createInMemoryKvDb();
  db.set('a', '1');
  db.set('b', '2');
  assert.equal(await db.get('a'), '1');
  assert.equal(await db.get('missing'), null);
  assert.deepEqual(await db.listKeys(), ['a', 'b']);
  const many = await db.getMany(['a', 'missing']);
  assert.equal(many.get('a'), '1');
  assert.equal(many.get('missing'), null);
  db.delete('a');
  assert.equal(await db.get('a'), null);
  assert.deepEqual(await db.listKeys(), ['b']);
});

test('memory 假源：种子播种、CRUD 往返、版本比较写冲突 409', async () => {
  const source = await createMemoryFixtureSource({
    versioned: true,
    rows: [
      { id: 'i1', title: '铜线', done: false },
      { id: 'i2', title: '开关', done: true },
    ],
  });
  const seeded = await source.list({});
  assert.equal(seeded.rows.length, 2);

  const first = await source.get('i1');
  assert.equal(first.title, '铜线');
  assert.equal(first.version, 1);

  await source.save({ id: 'i1', title: '铜线 2.5', done: true }, { expectVersion: 1 });
  const updated = await source.get('i1');
  assert.equal(updated.version, 2);
  assert.equal(updated.title, '铜线 2.5');

  await assert.rejects(
    () => source.save({ id: 'i1', title: '过期写入', done: false }, { expectVersion: 1 }),
    (e) => e instanceof ConflictError && e.status === 409,
  );

  await source.remove('i2');
  assert.equal(await source.get('i2'), null);
});

test('kv 假源：经内存 KV 假库完成 CRUD 往返', async () => {
  const source = await createKvFixtureSource({
    collection: 'fx_items',
    rows: [{ id: 'k1', title: '灯带', done: false }],
  });
  const page = await source.list({});
  assert.equal(page.rows.length, 1);
  assert.equal(page.rows[0].title, '灯带');

  await source.save({ id: 'k2', title: '插座', done: true });
  const after = await source.list({});
  assert.equal(after.rows.length, 2);
  assert.equal((await source.get('k2')).done, true);
  await source.remove('k1');
  assert.equal((await source.list({})).rows.length, 1);
});

test('remote 假源：工厂返回满足 DataSource 形状的对象（不发真实请求）', () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return { ok: true, status: 200, json: async () => ({ rows: [] }) }; };
  const source = createRemoteFixtureSource({ baseUrl: 'https://example.test', resource: 'items', fetchImpl });
  for (const method of ['get', 'list', 'save', 'remove']) {
    assert.equal(typeof source[method], 'function', `remote 假源应有 ${method}`);
  }
  assert.equal(calls, 0, '工厂构造阶段不得发起请求');
});

test('sql 假源：:memory: SQLite 库建表、播种、CRUD 往返', async () => {
  const { source, close } = await createSqlFixtureSource({
    table: ITEM_TABLE,
    rows: [{ id: 's1', title: '线管', done: 0 }],
  });
  try {
    const seeded = await source.list({});
    assert.equal(seeded.rows.length, 1);
    assert.equal(seeded.rows[0].title, '线管');

    await source.save({ id: 's2', title: '底盒', done: 1 });
    const after = await source.list({});
    assert.equal(after.rows.length, 2);
    assert.equal((await source.get('s2')).done, 1);

    await source.remove('s1');
    assert.equal(await source.get('s1'), null);
  } finally {
    close();
  }
});

test('sql 假源：缺 table 声明立即报错（不静默建裸表）', async () => {
  await assert.rejects(() => createSqlFixtureSource({}), /defineTable/);
});
