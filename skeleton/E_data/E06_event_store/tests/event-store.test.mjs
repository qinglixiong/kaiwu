/**
 * E06 事件存储层单测：正常/边界/失败/确定性。
 * 运行：node --test E_data/E06_event_store/tests/event-store.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EXPECTED_ANY,
  EXPECTED_NO_STREAM,
  EXPECTED_STREAM_EXISTS,
  EventStoreError,
  NO_STREAM_REVISION,
  WrongExpectedRevisionError,
  createMemoryEventStore,
} from '../src/index.mjs';

const ev = (type, data, extra = {}) => ({ type, data, ...extra });
const fixedClock = () => 1700000000000;

test('追加到新流：NO_STREAM 通过，首条修订 0、全局位点 1、默认 id 确定性派生', () => {
  const store = createMemoryEventStore({ now: fixedClock });
  const r = store.append('order-1', [ev('OrderPlaced', { total: 10 })], { expectedRevision: EXPECTED_NO_STREAM });
  assert.equal(r.fromRevision, 0);
  assert.equal(r.nextRevision, 0);
  assert.deepEqual(r.positions, [1]);
  const e = r.events[0];
  assert.deepEqual(
    { id: e.id, streamId: e.streamId, revision: e.revision, globalPosition: e.globalPosition, type: e.type, recordedAt: e.recordedAt },
    { id: 'order-1#0', streamId: 'order-1', revision: 0, globalPosition: 1, type: 'OrderPlaced', recordedAt: 1700000000000 },
  );
  assert.deepEqual(e.data, { total: 10 });
});

test('多流全局位点跨流递增；续写按 expectedRevision 精确匹配', () => {
  const store = createMemoryEventStore({ now: fixedClock });
  store.append('a', [ev('A1')]);
  store.append('b', [ev('B1'), ev('B2')]);
  const r = store.append('a', [ev('A2'), ev('A3')], { expectedRevision: 0 });
  assert.deepEqual(r.positions, [4, 5]);
  assert.equal(r.fromRevision, 1);
  assert.equal(r.nextRevision, 2);
  assert.deepEqual(store.readAll().events.map((e) => `${e.globalPosition}:${e.streamId}:${e.revision}`), [
    '1:a:0', '2:b:0', '3:b:1', '4:a:1', '5:a:2',
  ]);
});

test('乐观并发：期望不符抛 WrongExpectedRevisionError 且不写入', () => {
  const store = createMemoryEventStore();
  assert.throws(
    () => store.append('s', [ev('X')], { expectedRevision: EXPECTED_STREAM_EXISTS }),
    (e) => e instanceof WrongExpectedRevisionError && e.code === 'WRONG_EXPECTED_REVISION' && e.details.actualRevision === NO_STREAM_REVISION,
  );
  store.append('s', [ev('X')]);
  assert.throws(
    () => store.append('s', [ev('Y')], { expectedRevision: EXPECTED_NO_STREAM }),
    (e) => e.code === 'WRONG_EXPECTED_REVISION' && e.details.expectedRevision === EXPECTED_NO_STREAM,
  );
  assert.throws(
    () => store.append('s', [ev('Y')], { expectedRevision: 1 }),
    (e) => e.code === 'WRONG_EXPECTED_REVISION' && e.details.expectedRevision === 1 && e.details.actualRevision === 0,
  );
  assert.equal(store.readStream('s').events.length, 1);
  assert.equal(store.stats().head, 1);
  // 合法期望值
  store.append('s', [ev('Y')], { expectedRevision: EXPECTED_STREAM_EXISTS });
  store.append('s', [ev('Z')], { expectedRevision: EXPECTED_ANY });
  assert.equal(store.getRevision('s'), 2);
});

test('批内校验先于写入：空批/缺类型/非法流名/非法期望值', () => {
  const store = createMemoryEventStore();
  assert.throws(() => store.append('', [ev('X')]), (e) => e instanceof EventStoreError && e.code === 'STREAM_ID_INVALID');
  assert.throws(() => store.append('s', []), (e) => e.code === 'EVENTS_REQUIRED');
  assert.throws(() => store.append('s', [ev('X'), { data: 1 }]), (e) => e.code === 'EVENT_TYPE_INVALID');
  assert.throws(() => store.append('s', [null]), (e) => e.code === 'EVENT_INVALID');
  assert.throws(() => store.append('s', [ev('X')], { expectedRevision: -9 }), (e) => e.code === 'EXPECTED_REVISION_INVALID');
  assert.throws(() => store.append('s', [ev('X', null, { id: '' })]), (e) => e.code === 'EVENT_ID_INVALID');
  assert.equal(store.stats().events, 0);
});

test('重复事件 id（批内或与既有）整批拒绝且不产生部分写入', () => {
  const store = createMemoryEventStore();
  store.append('s', [ev('X', { n: 1 }, { id: 'e1' })]);
  assert.throws(
    () => store.append('s', [ev('Y'), ev('Z', { n: 2 }, { id: 'e1' })]),
    (e) => e.code === 'DUPLICATE_EVENT_ID' && e.details.id === 'e1',
  );
  assert.deepEqual(store.readStream('s').events.map((e) => e.type), ['X']);
  assert.throws(
    () => store.append('t', [ev('Y', null, { id: 'dup' }), ev('Z', null, { id: 'dup' })]),
    (e) => e.code === 'DUPLICATE_EVENT_ID',
  );
  assert.equal(store.streamExists('t'), false);
  assert.equal(store.stats().head, 1);
});

test('readStream 前向/后向分页；不存在的流返回空与 NO_STREAM_REVISION', () => {
  const store = createMemoryEventStore();
  store.append('s', Array.from({ length: 5 }, (_, i) => ev(`E${i}`, { i })));
  const f = store.readStream('s', { fromRevision: 1, count: 2 });
  assert.deepEqual(f.events.map((e) => e.revision), [1, 2]);
  assert.equal(f.revision, 4);
  const b = store.readStream('s', { count: 2, direction: 'backward' });
  assert.deepEqual(b.events.map((e) => e.revision), [4, 3]);
  const b2 = store.readStream('s', { fromRevision: 2, count: 10, direction: 'backward' });
  assert.deepEqual(b2.events.map((e) => e.revision), [2, 1, 0]);
  const missing = store.readStream('nope');
  assert.deepEqual(missing.events, []);
  assert.equal(missing.revision, NO_STREAM_REVISION);
  assert.equal(store.getRevision('nope'), NO_STREAM_REVISION);
  assert.throws(() => store.readStream('s', { direction: 'sideways' }), (e) => e.code === 'DIRECTION_INVALID');
});

test('readAll 前向：from 排他、limit 截断、head/nextFrom 正确，可循环翻页读全量', () => {
  const store = createMemoryEventStore();
  store.append('a', [ev('A1'), ev('A2')]);
  store.append('b', [ev('B1'), ev('B2'), ev('B3')]);
  const page1 = store.readAll({ from: 0, limit: 2 });
  assert.deepEqual(page1.events.map((e) => e.globalPosition), [1, 2]);
  assert.equal(page1.head, 5);
  assert.equal(page1.nextFrom, 2);
  const page2 = store.readAll({ from: page1.nextFrom, limit: 2 });
  assert.deepEqual(page2.events.map((e) => e.globalPosition), [3, 4]);
  const page3 = store.readAll({ from: page2.nextFrom, limit: 2 });
  assert.deepEqual(page3.events.map((e) => e.globalPosition), [5]);
  assert.equal(page3.nextFrom, 5);
  assert.deepEqual(store.readAll({ from: 5, limit: 2 }).events, []);
  assert.equal(store.readAll({ from: 5, limit: 2 }).nextFrom, 5);
  assert.throws(() => store.readAll({ from: -1 }), (e) => e.code === 'FROM_INVALID');
});

test('readAll 后向：from 缺省取 head，返回倒序且 nextFrom 可继续向前', () => {
  const store = createMemoryEventStore();
  store.append('a', [ev('A1'), ev('A2'), ev('A3')]);
  const p1 = store.readAll({ limit: 2, direction: 'backward' });
  assert.deepEqual(p1.events.map((e) => e.globalPosition), [3, 2]);
  assert.equal(p1.nextFrom, 1);
  const p2 = store.readAll({ from: p1.nextFrom, limit: 2, direction: 'backward' });
  assert.deepEqual(p2.events.map((e) => e.globalPosition), [1]);
  assert.equal(p2.nextFrom, 0);
});

test('隔离性：写入后修改入参或读出对象不影响存储内容', () => {
  const store = createMemoryEventStore();
  const payload = { items: [1, 2] };
  store.append('s', [ev('X', payload, { metadata: { by: 'u1' } })]);
  payload.items.push(3);
  const got = store.readStream('s').events[0];
  got.data.items.push(99);
  assert.ok(Object.isFrozen(got));
  const again = store.readStream('s').events[0];
  assert.deepEqual(again.data, { items: [1, 2] });
  assert.equal(again.type, 'X');
  assert.deepEqual(again.metadata, { by: 'u1' });
});

test('确定性：注入时钟与显式 id；每个已存事件冻结', () => {
  let t = 100;
  const store = createMemoryEventStore({ now: () => t++ });
  store.append('s', [ev('A')]);
  store.append('s', [ev('B')]);
  const events = store.readStream('s').events;
  assert.deepEqual(events.map((e) => e.recordedAt), [100, 101]);
  assert.ok(Object.isFrozen(events[0]));
  const store2 = createMemoryEventStore({ now: () => 7 });
  const r = store2.append('s', [ev('A', null, { id: 'custom-1' })]);
  assert.equal(r.events[0].id, 'custom-1');
  assert.equal(r.events[0].recordedAt, 7);
  assert.throws(() => createMemoryEventStore({ now: 1 }), (e) => e.code === 'NOW_INVALID');
});