/**
 * F01 消息总线层 · 外发箱中继单测：幂等 / 指数退避重试 / 死信 / 游标恢复
 * 运行：node --test integration/F01_message_bus/tests/outbound-relay.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BusError,
  dedupeKeyOf,
  createMemoryCursorStore,
  createMemoryDedupeStore,
  createOutboundRelay,
} from '../src/index.mjs';

function createFakeOutbox(rows) {
  return {
    async read({ since, limit }) {
      const messages = rows.filter((r) => r.position > since).slice(0, limit);
      const head = rows.length ? rows[rows.length - 1].position : 0;
      return { messages, head };
    },
  };
}

function makeEvent(id, subject, data = {}) {
  return { source: 'svc', id, subject, specversion: '1.0', time: new Date(0).toISOString(), data };
}

function row(position, id, subject, key) {
  return { position, key, event: makeEvent(id, subject, { hello: 'world' }) };
}

test('外发箱中继：成功投递逐条送达，游标推进到末位点', async () => {
  const rows = [row(1, 'e1', 'alpha', 'k1'), row(2, 'e2', 'beta', 'k2'), row(3, 'e3', 'gamma', 'k3')];
  const delivered = [];
  const relay = createOutboundRelay({
    outbox: createFakeOutbox(rows),
    deliver: async (item) => delivered.push(item.event.id),
    sleep: async () => {},
  });
  const result = await relay.relayOnce();
  assert.deepEqual(delivered, ['e1', 'e2', 'e3']);
  assert.deepEqual(result, { delivered: 3, duplicates: 0, dead: 0, cursor: 3, head: 3, messages: 3 });
  assert.equal(relay.cursor, 3);
});

test('外发箱中继：幂等键命中记为重复，不再投递', async () => {
  const rows = [row(1, 'e1', 'alpha', 'k1'), row(2, 'e2', 'beta', 'k2')];
  const dedupe = createMemoryDedupeStore();
  dedupe.mark(dedupeKeyOf(makeEvent('e1', 'alpha')));
  const delivered = [];
  const relay = createOutboundRelay({
    outbox: createFakeOutbox(rows),
    deliver: async (item) => delivered.push(item.event.id),
    dedupeStore: dedupe,
    sleep: async () => {},
  });
  const result = await relay.relayOnce();
  assert.deepEqual(delivered, ['e2']);
  assert.equal(result.duplicates, 1);
  assert.equal(result.delivered, 1);
  assert.equal(result.cursor, 2);
});

test('外发箱中继：可重试失败后按指数退避重试，最终成功', async () => {
  const rows = [row(1, 'e1', 'alpha', 'k1')];
  let calls = 0;
  const slept = [];
  const deliver = async () => {
    calls += 1;
    if (calls < 3) throw Object.assign(new Error('temporary'), { retryable: true, code: 'REMOTE_STATUS' });
  };
  const relay = createOutboundRelay({
    outbox: createFakeOutbox(rows),
    deliver,
    sleep: async (ms) => { slept.push(ms); },
  });
  const result = await relay.relayOnce();
  assert.equal(calls, 3);
  assert.equal(result.delivered, 1);
  assert.equal(result.dead, 0);
  assert.deepEqual(slept, [100, 200]);
});

test('外发箱中继：不可重试失败直接入死信，只投递一次', async () => {
  const rows = [row(1, 'e1', 'alpha', 'k1')];
  let calls = 0;
  const deliver = async () => {
    calls += 1;
    throw Object.assign(new Error('bad request'), { retryable: false, code: 'REMOTE_STATUS' });
  };
  const relay = createOutboundRelay({
    outbox: createFakeOutbox(rows),
    deliver,
    sleep: async () => {},
  });
  const result = await relay.relayOnce();
  assert.equal(calls, 1);
  assert.equal(result.dead, 1);
  const dead = await relay.listDeadLetters();
  assert.equal(dead.length, 1);
  assert.equal(dead[0].position, 1);
  assert.equal(dead[0].attempts, 1);
  assert.equal(dead[0].error.code, 'REMOTE_STATUS');
  assert.equal(dead[0].error.retryable, false);
});

test('外发箱中继：可重试错误耗尽次数后入死信，attempts 等于上限', async () => {
  const rows = [row(1, 'e1', 'alpha', 'k1')];
  let calls = 0;
  const slept = [];
  const deliver = async () => {
    calls += 1;
    throw Object.assign(new Error('down'), { retryable: true, code: 'REMOTE_ERROR' });
  };
  const relay = createOutboundRelay({
    outbox: createFakeOutbox(rows),
    deliver,
    maxAttempts: 3,
    sleep: async (ms) => { slept.push(ms); },
  });
  const result = await relay.relayOnce();
  assert.equal(calls, 3);
  assert.equal(result.dead, 1);
  assert.equal(slept.length, 2);
  const dead = await relay.listDeadLetters();
  assert.equal(dead[0].attempts, 3);
  assert.equal(dead[0].error.retryable, true);
});

test('外发箱中继：游标持久化，新实例从位点恢复只投递新消息', async () => {
  const cursorStore = createMemoryCursorStore();
  const firstRows = [row(1, 'e1', 'alpha', 'k1'), row(2, 'e2', 'beta', 'k2')];
  const relay1 = createOutboundRelay({
    outbox: createFakeOutbox(firstRows),
    deliver: async () => {},
    cursorStore,
    name: 'outbound',
    sleep: async () => {},
  });
  await relay1.relayOnce();

  const allRows = [...firstRows, row(3, 'e3', 'gamma', 'k3')];
  const delivered = [];
  const relay2 = createOutboundRelay({
    outbox: createFakeOutbox(allRows),
    deliver: async (item) => delivered.push(item.event.id),
    cursorStore,
    name: 'outbound',
    sleep: async () => {},
  });
  const result = await relay2.relayOnce();
  assert.deepEqual(delivered, ['e3']);
  assert.equal(result.cursor, 3);
});

test('外发箱中继：两种交付形态通用——总线发布与外部发送器注入同一 deliver 接缝', async () => {
  const rows = [row(1, 'e1', 'alpha', 'k1'), row(2, 'e2', 'beta', 'k2')];
  const busPublished = [];
  const busStyleRelay = createOutboundRelay({
    outbox: createFakeOutbox(rows),
    deliver: async (item) => busPublished.push({ topic: item.event.subject, id: item.event.id }),
    sleep: async () => {},
  });
  await busStyleRelay.relayOnce();
  assert.deepEqual(busPublished, [{ topic: 'alpha', id: 'e1' }, { topic: 'beta', id: 'e2' }]);

  const externalSent = [];
  const externalRelay = createOutboundRelay({
    outbox: createFakeOutbox(rows),
    deliver: async (item) => externalSent.push({ to: item.event.data?.to, id: item.event.id }),
    sleep: async () => {},
  });
  await externalRelay.relayOnce();
  assert.equal(externalSent.length, 2);
});

test('外发箱中继：位点顺序非法抛 OUTBOX_ORDER_INVALID', async () => {
  const rows = [row(2, 'e2', 'beta', 'k2'), row(1, 'e1', 'alpha', 'k1')];
  const relay = createOutboundRelay({
    outbox: createFakeOutbox(rows),
    deliver: async () => {},
    sleep: async () => {},
  });
  await assert.rejects(() => relay.relayOnce(), (e) => e instanceof BusError && e.code === 'OUTBOX_ORDER_INVALID');
});

test('外发箱中继：配置校验：deliver/batchSize/maxAttempts/backoff 非法抛 BusError', () => {
  assert.throws(() => createOutboundRelay({ outbox: { read: () => ({}) } }), (e) => e.code === 'RELAY_CONFIG_INVALID');
  assert.throws(() => createOutboundRelay({ outbox: { read: () => ({}) }, deliver: async () => {}, batchSize: 0 }), (e) => e.code === 'BATCH_SIZE_INVALID');
  assert.throws(() => createOutboundRelay({ outbox: { read: () => ({}) }, deliver: async () => {}, maxAttempts: 0 }), (e) => e.code === 'MAX_ATTEMPTS_INVALID');
  assert.throws(() => createOutboundRelay({ outbox: { read: () => ({}) }, deliver: async () => {}, backoff: { initialMs: -1, maxMs: 1, multiplier: 1 } }), (e) => e.code === 'BACKOFF_INVALID');
  assert.throws(() => createOutboundRelay({ outbox: null, deliver: async () => {} }), (e) => e.code === 'OUTBOX_INVALID');
});
