/**
 * 多源组合协作端到端（PT-03 / PT-13）：写 primary → outbox → 读模型投影 → 搜索索引
 *
 * 本测试在数据层内演示跨源协作链：
 *  1) 业务行与 outbox 事件在同一事务写入 primary；
 *  2) 中继环节（F01 outbox relay 的进程内替身）从 outbox 按位点读取，投影进读模型；
 *  3) 读模型状态同步到搜索索引；回滚的事务不污染读侧。
 *
 * 边界：真实中继的游标持久化、至少一次投递、幂等消费归 F01；本测试不补空壳，只验证
 * primary/outbox/read-model/search 四个端口在同一协作链上的拼装与一致性。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryDataSource, createOutboxStore } from '#e04';
import { defineReadModel } from '#e05';
import { createSearchIndex } from '#e07';

function setup() {
  const primary = createMemoryDataSource();
  const outbox = createOutboxStore({
    source: primary,
    ids: { newId: () => `ob-${Math.random().toString(36).slice(2, 8)}` },
    now: () => 1000,
  });
  const readModel = defineReadModel({
    name: 'orders-summary',
    version: 1,
    initialState: { orders: [] },
    apply: (state, event) => {
      state.orders.push({ id: event.data.id, title: event.data.title });
    },
  });
  const index = createSearchIndex({ fields: ['title', 'id'], idField: 'id' });
  return { primary, outbox, readModel, index };
}

/** 进程内中继替身：outbox → 读模型 → 搜索索引。 */
async function relay({ outbox, readModel, index }) {
  const { messages } = await outbox.read({ since: readModel.checkpoint, limit: 100 });
  const events = messages.map((m) => ({ position: m.position, type: m.event.type, data: m.event.data }));
  if (events.length > 0) await readModel.applyBatch(events);
  for (const order of readModel.state.orders) index.upsert(order);
}

test('primary 写入经 outbox 投影到读模型与搜索索引（提交链路）', async () => {
  const { primary, outbox, readModel, index } = setup();

  const order = { id: 'o1', title: '报价单 1', status: 'pending' };
  await primary.transaction(async () => {
    await primary.save(order);
    await outbox.append({
      event: { id: 'e1', source: 'crud:orders', type: 'orders.add', specversion: '1.0', data: order },
      key: order.id,
    });
  });

  assert.ok(await primary.get(order.id), '业务行已落 primary');
  await relay({ outbox, readModel, index });

  assert.deepEqual(readModel.state.orders, [{ id: 'o1', title: '报价单 1' }]);
  assert.equal(readModel.checkpoint, 1);

  const hits = index.search('报价单', { limit: 10 });
  assert.equal(hits.total, 1);
  assert.equal(hits.results[0].id, 'o1');
});

test('回滚事务不污染读模型与搜索索引（一致性链路）', async () => {
  const { primary, outbox, readModel, index } = setup();

  // 先提交一条，建立基线
  const first = { id: 'o1', title: '报价单 1', status: 'pending' };
  await primary.transaction(async () => {
    await primary.save(first);
    await outbox.append({
      event: { id: 'e1', source: 'crud:orders', type: 'orders.add', specversion: '1.0', data: first },
      key: first.id,
    });
  });
  await relay({ outbox, readModel, index });
  assert.equal(readModel.state.orders.length, 1);

  // 第二个事务整体回滚：业务行与 outbox 事件一并撤销
  const second = { id: 'o2', title: '报价单 2', status: 'pending' };
  await assert.rejects(
    () => primary.transaction(async () => {
      await primary.save(second);
      await outbox.append({
        event: { id: 'e2', source: 'crud:orders', type: 'orders.add', specversion: '1.0', data: second },
        key: second.id,
      });
      throw new Error('rollback');
    }),
    /rollback/,
  );

  assert.equal(await primary.get(second.id), null);
  await relay({ outbox, readModel, index });
  assert.deepEqual(readModel.state.orders, [{ id: 'o1', title: '报价单 1' }]);
  const hits = index.search('报价单', { limit: 10 });
  assert.deepEqual(hits.results.map((r) => r.id), ['o1'], '回滚事件不得进入搜索索引');
  assert.equal(index.has(second.id), false);
});
