/**
 * F01 消息总线层单测：正常/边界/失败/确定性。
 * 运行：node --test F_infrastructure/F01_message_bus/tests/message-bus.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BusError,
  createEvent,
  createIdempotentConsumer,
  createMemoryBus,
  createMemoryCursorStore,
  createOutboxRelay,
  dedupeKeyOf,
} from '../src/index.mjs';

const fixedClock = () => 1700000000000;
const ev = (id, extra = {}) => ({ id, source: 'orders', type: 'OrderPlaced', data: { id }, ...extra });

test('createEvent：补齐 specversion 1.0 与注入时钟 ISO 时间，必填属性缺失报错', () => {
  const e = createEvent({ id: 'e1', source: 'orders', type: 'OrderPlaced', data: { n: 1 } }, { now: fixedClock });
  assert.equal(e.specversion, '1.0');
  assert.equal(e.time, '2023-11-14T22:13:20.000Z');
  assert.deepEqual(e.data, { n: 1 });
  assert.throws(() => createEvent({ id: '', source: 's', type: 't' }), (e2) => e2 instanceof BusError && e2.code === 'EVENT_ATTRIBUTE_INVALID');
  assert.throws(() => createEvent({ id: '1', source: 's' }), (e2) => e2.code === 'EVENT_ATTRIBUTE_INVALID');
  assert.throws(() => createEvent({ id: '1', source: 's', type: 't', specversion: '0.3' }), (e2) => e2.code === 'EVENT_SPECVERSION_UNSUPPORTED');
  assert.throws(() => createEvent(null), (e2) => e2.code === 'EVENT_INVALID');
  assert.equal(dedupeKeyOf(e), 'orders\u0000e1');
});

test('publish：offset 按 topic 递增，key 缺省取 subject/id，消息带发布时间', () => {
  const bus = createMemoryBus({ now: fixedClock });
  const a = bus.publish('orders', ev('e1'), { key: 'order-1' });
  const b = bus.publish('orders', ev('e2', { subject: 'order-2' }));
  const c = bus.publish('orders', ev('e3'));
  const d = bus.publish('other', ev('e4'));
  assert.deepEqual([a.offset, b.offset, c.offset, d.offset], [1, 2, 3, 1]);
  assert.equal(a.key, 'order-1');
  assert.equal(b.key, 'order-2');
  assert.equal(c.key, 'e3');
  const { messages } = bus.subscribe('orders').poll();
  assert.deepEqual(messages.map((m) => [m.offset, m.key, m.publishedAt]), [[1, 'order-1', 1700000000000], [2, 'order-2', 1700000000000], [3, 'e3', 1700000000000]]);
  assert.deepEqual(bus.stats(), { orders: { messages: 3 }, other: { messages: 1 } });
});

test('校验：非法 topic/事件/分区键/消费组/from/max 抛 BusError', () => {
  const bus = createMemoryBus();
  assert.throws(() => bus.publish('bad topic', ev('e1')), (e) => e.code === 'TOPIC_INVALID');
  assert.throws(() => bus.publish('orders', { id: 'x' }), (e) => e.code === 'EVENT_ATTRIBUTE_INVALID');
  assert.throws(() => bus.publish('orders', ev('e1'), { key: '' }), (e) => e.code === 'KEY_INVALID');
  assert.throws(() => bus.subscribe('orders', { group: '' }), (e) => e.code === 'GROUP_INVALID');
  assert.throws(() => bus.subscribe('orders', { from: -1 }), (e) => e.code === 'FROM_INVALID');
  assert.throws(() => bus.subscribe('orders', { from: 'middle' }), (e) => e.code === 'FROM_INVALID');
  assert.throws(() => bus.subscribe('orders').poll({ max: 0 }), (e) => e.code === 'MAX_INVALID');
  assert.throws(() => bus.publishMany('orders', 'nope'), (e) => e.code === 'MESSAGES_INVALID');
});

test('消费组：从 earliest 读、ack 提交后不再重读，新消息可继续读', () => {
  const bus = createMemoryBus();
  bus.publish('orders', ev('e1'));
  bus.publish('orders', ev('e2'));
  const consumer = bus.subscribe('orders', { group: 'billing' });
  const p1 = consumer.poll({ max: 1 });
  assert.deepEqual(p1.messages.map((m) => m.offset), [1]);
  assert.deepEqual(p1.messages.map((m) => m.offset), [1]); // 未 ack 前重复 poll 仍拿到同一条
  consumer.ack(p1.messages[0]);
  assert.deepEqual(consumer.poll().messages.map((m) => m.offset), [2]);
  consumer.ack({ offset: 2 });
  assert.deepEqual(consumer.poll().messages, []);
  bus.publish('orders', ev('e3'));
  assert.deepEqual(consumer.poll().messages.map((m) => m.offset), [3]);
  assert.throws(() => consumer.ack(99), (e) => e.code === 'ACK_INVALID');
  assert.throws(() => consumer.ack('x'), (e) => e.code === 'ACK_INVALID');
});

test('from latest 跳过历史；不同消费组各自维护 offset；数字 from 从指定偏移开始', () => {
  const bus = createMemoryBus();
  bus.publish('orders', ev('e1'));
  bus.publish('orders', ev('e2'));
  const skipOld = bus.subscribe('orders', { group: 'g-latest', from: 'latest' });
  assert.deepEqual(skipOld.poll().messages, []);
  bus.publish('orders', ev('e3'));
  assert.deepEqual(skipOld.poll().messages.map((m) => m.offset), [3]);

  const g1 = bus.subscribe('orders', { group: 'g1' });
  const g2 = bus.subscribe('orders', { group: 'g2', from: 1 });
  g1.ack(2);
  assert.deepEqual(g1.poll().messages.map((m) => m.offset), [3]);
  assert.deepEqual(g2.poll().messages.map((m) => m.offset), [2, 3]);

  const numeric = bus.subscribe('orders', { group: 'g-num', from: 2 });
  assert.deepEqual(numeric.poll().messages.map((m) => m.offset), [3]);
});

test('至少一次：handler 抛错不提交 offset，下次重投；成功后提交', async () => {
  const bus = createMemoryBus();
  bus.publish('orders', ev('e1'));
  bus.publish('orders', ev('e2'));
  const consumer = bus.subscribe('orders', { group: 'g' });
  let fail = true;
  const seen = [];
  await assert.rejects(consumer.consume({
    handler: async (m) => {
      seen.push(m.offset);
      if (m.offset === 2 && fail) {
        fail = false;
        throw new Error('boom');
      }
    },
  }), /boom/);
  assert.deepEqual(seen, [1, 2]);
  assert.equal(consumer.poll().committedOffset, 0);
  assert.deepEqual(consumer.poll().messages.map((m) => m.offset), [1, 2]); // 整批重投
  const r = await consumer.consume({ handler: async () => {} });
  assert.equal(r.handled, 2);
  assert.equal(consumer.poll().committedOffset, 2);
  assert.deepEqual(consumer.poll().messages, []);
});

test('consume 分批 + autoCommit=false 由调用方自己 ack', async () => {
  const bus = createMemoryBus();
  for (let i = 1; i <= 5; i++) bus.publish('orders', ev(`e${i}`));
  const consumer = bus.subscribe('orders');
  const handled = [];
  const r = await consumer.consume({ max: 2, maxBatches: 1, autoCommit: false, handler: async (m) => { handled.push(m.offset); } });
  assert.deepEqual(handled, [1, 2]);
  assert.equal(r.batches, 1);
  assert.equal(r.committedOffset, 0);
  consumer.ack(2);
  assert.deepEqual(consumer.poll().messages.map((m) => m.offset), [3, 4, 5]);
  await assert.rejects(consumer.consume({ handler: 1 }), (e) => e.code === 'HANDLER_INVALID');
});

test('幂等消费：同 (source,id) 只处理一次；不同 source 同 id 各算各的；可注入去重存储', async () => {
  const handle = createIdempotentConsumer();
  const calls = [];
  const handler = async (e) => { calls.push(e.id); return e.id; };
  assert.equal((await handle(ev('e1'), handler)).status, 'processed');
  assert.equal((await handle(ev('e1'), handler)).status, 'duplicate');
  assert.equal((await handle(ev('e1', { source: 'payments' }), handler)).status, 'processed');
  assert.deepEqual(calls, ['e1', 'e1']);

  const store = new Map();
  const custom = createIdempotentConsumer({
    store: {
      async has(k) { return store.has(k); },
      async mark(k) { store.set(k, true); },
    },
  });
  assert.equal((await custom(ev('e9'), handler)).status, 'processed');
  assert.equal(store.size, 1);
  await assert.rejects(custom(ev('e9'), null), (e) => e.code === 'HANDLER_INVALID');
});

test('Outbox relay：分批投递到总线并前进游标；再次 run 不重发已投递', async () => {
  const rows = Array.from({ length: 5 }, (_, i) => ({ position: i + 1, event: ev(`e${i + 1}`), key: 'order-1' }));
  const outbox = {
    async read({ since, limit }) {
      return { messages: rows.filter((r) => r.position > since).slice(0, limit), head: rows.length };
    },
  };
  const bus = createMemoryBus();
  const cursorStore = createMemoryCursorStore();
  const relay = createOutboxRelay({ outbox, bus, topic: 'orders', cursorStore, batchSize: 2 });
  const r1 = await relay.run();
  assert.equal(r1.published, 5);
  assert.equal(r1.batches, 3);
  assert.equal(r1.cursor, 5);
  assert.equal(await cursorStore.load('orders'), 5);
  const r2 = await relay.run();
  assert.equal(r2.published, 0);

  const consumer = bus.subscribe('orders');
  const got = await consumer.consume({ handler: async () => {} });
  assert.equal(got.handled, 5);
  assert.deepEqual(bus.subscribe('orders', { group: 'check' }).poll().messages.map((m) => m.key), ['order-1', 'order-1', 'order-1', 'order-1', 'order-1']);
});

test('Outbox relay：崩溃重放产生重复投递，由幂等消费兜底只处理一次', async () => {
  const rows = [{ position: 1, event: ev('e1') }, { position: 2, event: ev('e2') }];
  let crash = true;
  const outbox = {
    async read({ since, limit }) {
      return { messages: rows.filter((r) => r.position > since).slice(0, limit) };
    },
  };
  const bus = createMemoryBus();
  const brokenCursor = {
    async load() { return 0; },
    async save() { if (crash) { crash = false; throw new Error('cursor write failed'); } },
  };
  const relay = createOutboxRelay({ outbox, bus, topic: 'orders', cursorStore: brokenCursor, batchSize: 5 });
  await assert.rejects(relay.run(), /cursor write failed/);
  // 游标没保存 → 重启重发同一批
  const relay2 = createOutboxRelay({ outbox, bus, topic: 'orders', cursorStore: brokenCursor, batchSize: 5 });
  await relay2.run();
  const total = bus.stats().orders.messages;
  assert.equal(total, 4); // 重复投递 2 条

  const handle = createIdempotentConsumer();
  const processed = [];
  const consumer = bus.subscribe('orders');
  await consumer.consume({ handler: async (m) => { const r = await handle(m.event, async (e) => processed.push(e.id)); assert.ok(r.status); } });
  assert.deepEqual(processed, ['e1', 'e2']);
});

test('Outbox relay：乱序 position 整批拒绝且不投递；非法 outbox/bus/topic/batchSize 报错', async () => {
  const bus = createMemoryBus();
  const badOutbox = { async read() { return { messages: [{ position: 2, event: ev('e2') }, { position: 1, event: ev('e1') }] }; } };
  const relay = createOutboxRelay({ outbox: badOutbox, bus, topic: 'orders' });
  await assert.rejects(relay.run(), (e) => e.code === 'OUTBOX_ORDER_INVALID');
  assert.equal(bus.stats().orders, undefined);
  assert.throws(() => createOutboxRelay({ outbox: {}, bus, topic: 'orders' }), (e) => e.code === 'OUTBOX_INVALID');
  assert.throws(() => createOutboxRelay({ outbox: { read() {} }, bus, topic: 'bad topic' }), (e) => e.code === 'TOPIC_INVALID');
  assert.throws(() => createOutboxRelay({ outbox: { read() {} }, bus: {}, topic: 'orders' }), (e) => e.code === 'BUS_INVALID');
  assert.throws(() => createOutboxRelay({ outbox: { read() {} }, bus, topic: 'orders', batchSize: 0 }), (e) => e.code === 'BATCH_SIZE_INVALID');
});

test('确定性：相同事件与时钟产生相同消息；读取消息是克隆隔离', () => {
  const bus = createMemoryBus({ now: fixedClock });
  const input = ev('e1', { data: { items: [1] } });
  bus.publish('orders', input);
  input.data.items.push(2);
  const m = bus.subscribe('orders').poll().messages[0];
  assert.deepEqual(m.event.data, { items: [1] });
  m.event.data.items.push(9);
  const again = bus.subscribe('orders').poll().messages[0];
  assert.deepEqual(again.event.data, { items: [1] });
  assert.ok(Object.isFrozen(m));
});