import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryDataSource } from '../src/index.mjs';
import { createOutboxStore } from '../src/outbox-store.mjs';

test('S29 E04 Outbox 存储：同事务写入与回滚，按位点读取', async () => {
  const source = createMemoryDataSource();
  let seq = 0;
  const outbox = createOutboxStore({ source, ids: { newId: () => `id${++seq}` }, now: () => 1000 });
  const ev = (id) => ({ id, source: 'crud:orders', type: 'orders.add', specversion: '1.0', data: { id } });

  await outbox.append({ event: ev('e1'), key: 'orders:1' });
  const p1 = await outbox.append({ event: ev('e2'), key: 'orders:2' });
  assert.equal(p1.position, 2);
  const page = await outbox.read({ since: 0, limit: 10 });
  assert.deepEqual(page.messages.map((m) => m.position), [1, 2]);
  assert.equal(page.head, 2);
  assert.equal(page.messages[1].event.data.id, 'e2');

  await assert.rejects(
    () => source.transaction(async () => {
      await outbox.append({ event: ev('rolled-back') });
      throw new Error('boom');
    }),
    /boom/,
  );
  const after = await outbox.read({ since: 0, limit: 10 });
  assert.deepEqual(after.messages.map((m) => m.event.id), ['e1', 'e2'], '事务回滚不留下 outbox 事件');
  const next = await outbox.append({ event: ev('e3') });
  assert.equal(next.position, 3, '回滚后可继续递增');

  await assert.rejects(() => outbox.read({ since: -1 }), TypeError);
  await assert.rejects(() => outbox.append({ event: null }), TypeError);
});

test('业务行与 outbox 事件同事务写入：提交双方落库；回滚双方不留痕（PT-07 一致性）', async () => {
  const source = createMemoryDataSource();
  let seq = 0;
  const outbox = createOutboxStore({ source, ids: { newId: () => `id${++seq}` }, now: () => 1000 });
  const ev = (id) => ({ id, source: 'crud:orders', type: 'orders.add', specversion: '1.0', data: { id } });

  // 提交：业务行 + outbox 同一事务
  await source.transaction(async () => {
    await source.save({ id: 'orders:1', title: '订单 1', status: 'pending' });
    await outbox.append({ event: ev('e1'), key: 'orders:1' });
  });
  assert.ok(await source.get('orders:1'), '提交后业务行已落库');
  const committed = await outbox.read({ since: 0, limit: 10 });
  assert.deepEqual(committed.messages.map((m) => m.event.id), ['e1'], '提交后 outbox 事件已落库');

  // 回滚：业务行与 outbox 事件一并撤销，不留中间态
  await assert.rejects(
    () => source.transaction(async () => {
      await source.save({ id: 'orders:2', title: '订单 2', status: 'pending' });
      await outbox.append({ event: ev('e2'), key: 'orders:2' });
      throw new Error('rollback');
    }),
    /rollback/,
  );
  assert.equal(await source.get('orders:2'), null, '回滚后业务行已撤销');
  const rolled = await outbox.read({ since: 0, limit: 10 });
  assert.deepEqual(rolled.messages.map((m) => m.event.id), ['e1'], '回滚不留 outbox 事件');
});
