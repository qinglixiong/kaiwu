/**
 * E05 读模型层单测：正常/边界/失败/确定性。
 * 运行：node --test E_data/E05_read_model/tests/read-model.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ProjectionError,
  assertEvent,
  catchUpReadModel,
  createMemoryCheckpointStore,
  createMemorySnapshotStore,
  createProjection,
  createReadModel,
  createVersionedReadModel,
  defineReadModel,
  foldEvents,
  projectionLag,
} from '../src/index.mjs';

/** 订单读模型投影：docs[id] = { id, total, status }。 */
function orderApply(state, event) {
  const docs = (state.docs ??= {});
  const d = event.data ?? {};
  if (event.type === 'OrderPlaced') {
    docs[d.id] = { id: d.id, total: d.total, status: 'placed' };
  } else if (event.type === 'OrderPaid') {
    if (docs[d.id]) docs[d.id].status = 'paid';
  } else if (event.type === 'OrderCancelled') {
    delete docs[d.id];
  }
  return state;
}

const placed = (position, id, total = 10) => ({ position, type: 'OrderPlaced', data: { id, total } });
const paid = (position, id) => ({ position, type: 'OrderPaid', data: { id } });
const makeModel = (extra = {}) => createReadModel(createProjection({ name: 'orders', apply: orderApply, ...extra }));

/** 内存事件源：events 数组，readAll 按 from/limit 切片并带 head。 */
function memorySource(events) {
  const sorted = [...events].sort((a, b) => a.position - b.position);
  return {
    async readAll({ from, limit }) {
      const out = sorted.filter((e) => e.position > from).slice(0, limit);
      return { events: out, head: sorted.length ? sorted[sorted.length - 1].position : 0 };
    },
  };
}

test('createProjection 参数校验：非法名/版本/apply/初始状态', () => {
  assert.throws(() => createProjection({ name: '1bad', apply: () => {} }), (e) => e.code === 'PROJECTION_NAME_INVALID');
  assert.throws(() => createProjection({ name: 'ok', version: 0, apply: () => {} }), (e) => e.code === 'PROJECTION_VERSION_INVALID');
  assert.throws(() => createProjection({ name: 'ok' }), (e) => e.code === 'PROJECTION_APPLY_INVALID');
  assert.throws(() => createProjection({ name: 'ok', apply: () => {}, initialState: [] }), (e) => e.code === 'PROJECTION_STATE_INVALID');
  const p = createProjection({ name: 'orders', version: 2, apply: orderApply });
  assert.equal(p.id, 'orders@v2');
});

test('assertEvent 拒绝缺位点/位点 0/非整数/缺类型的事件', () => {
  assert.throws(() => assertEvent(null), (e) => e.code === 'EVENT_INVALID');
  assert.throws(() => assertEvent({ type: 'X' }), (e) => e.code === 'EVENT_POSITION_INVALID');
  assert.throws(() => assertEvent({ position: 0, type: 'X' }), (e) => e.code === 'EVENT_POSITION_INVALID');
  assert.throws(() => assertEvent({ position: 1.5, type: 'X' }), (e) => e.code === 'EVENT_POSITION_INVALID');
  assert.throws(() => assertEvent({ position: 1, type: ' ' }), (e) => e.code === 'EVENT_TYPE_INVALID');
});

test('applyEvent 纯函数：不改旧状态，就地修改草稿与返回新对象两种写法皆可', () => {
  const mutating = createProjection({ name: 'm', apply: orderApply });
  const before = { docs: {} };
  const after = mutating.applyEvent(before, placed(1, 'a', 5));
  assert.deepEqual(before, { docs: {} });
  assert.deepEqual(after.docs.a, { id: 'a', total: 5, status: 'placed' });

  const returning = createProjection({
    name: 'r',
    apply: (state, event) => ({ ...state, n: (state.n ?? 0) + event.data.delta }),
  });
  assert.deepEqual(returning.applyEvent({ n: 1 }, { position: 1, type: 'Inc', data: { delta: 2 } }), { n: 3 });
  const bad = createProjection({ name: 'b', apply: () => 42 });
  assert.throws(() => bad.applyEvent({}, { position: 1, type: 'X' }), (e) => e.code === 'APPLY_RESULT_INVALID');
});

test('apply 抛错：APPLY_FAILED 且状态与位点保持不变', () => {
  const model = defineReadModel({
    name: 'boom',
    apply: (state, event) => {
      if (event.type === 'Boom') throw new Error('bad handler');
      state.n = (state.n ?? 0) + 1;
    },
  });
  model.apply(placed(1, 'x'));
  assert.equal(model.state.n, 1);
  assert.throws(() => model.apply({ position: 2, type: 'Boom' }), (e) => e instanceof ProjectionError && e.code === 'APPLY_FAILED');
  assert.equal(model.checkpoint, 1);
  assert.equal(model.state.n, 1);
  assert.equal(model.counters.applied, 1);
});

test('idempotent：重复位点幂等跳过，不重复改状态', () => {
  const model = makeModel();
  const e1 = placed(1, 'a');
  assert.equal(model.apply(e1).applied, true);
  assert.deepEqual(model.apply(e1), { applied: false, skipped: true, checkpoint: 1 });
  assert.equal(model.checkpoint, 1);
  assert.equal(model.counters.skipped, 1);
  // 允许位点跳号（过滤后的子流）
  model.apply(placed(5, 'b'));
  assert.equal(model.checkpoint, 5);
  assert.ok(model.state.docs.b);
});

test('applyBatch 先整体校验升序：乱序整批拒绝且一条都不应用', () => {
  const model = makeModel();
  const before = model.state;
  assert.throws(() => model.applyBatch([placed(1, 'a'), { position: 3, type: 'OrderPaid', data: { id: 'a' } }, placed(2, 'b')]), (e) => e.code === 'EVENT_ORDER_INVALID');
  assert.equal(model.checkpoint, 0);
  assert.deepEqual(model.state, before);
  const r = model.applyBatch([placed(1, 'a'), paid(2, 'a')]);
  assert.deepEqual(r, { applied: 2, skipped: 0, checkpoint: 2 });
  assert.equal(model.state.docs.a.status, 'paid');
});

test('foldEvents：从 from 之后折叠、跳过重复位点、乱序报错', () => {
  const p = createProjection({ name: 'orders', apply: orderApply });
  const events = [placed(1, 'a'), paid(2, 'a'), placed(3, 'b')];
  const r = foldEvents(p, events, { from: 0 });
  assert.equal(r.checkpoint, 3);
  assert.equal(r.applied, 3);
  assert.equal(r.state.docs.a.status, 'paid');
  const r2 = foldEvents(p, events, { from: 1 });
  assert.equal(r2.applied, 2);
  assert.equal(r2.skipped, 1);
  assert.equal(r2.checkpoint, 3);
  assert.throws(() => foldEvents(p, [placed(2, 'a'), placed(1, 'b')]), (e) => e.code === 'EVENT_ORDER_INVALID');
});

test('snapshot / restore：往返一致、投影不匹配或快照非法报错', () => {
  const model = makeModel();
  model.applyBatch([placed(1, 'a'), paid(2, 'a')]);
  const snap = model.snapshot();
  assert.equal(snap.projectionId, 'orders@v1');
  assert.equal(snap.checkpoint, 2);
  const other = makeModel({ version: 2 });
  assert.throws(() => other.restore(snap), (e) => e.code === 'SNAPSHOT_PROJECTION_MISMATCH');
  const clone = makeModel();
  clone.restore(snap);
  assert.equal(clone.checkpoint, 2);
  assert.deepEqual(clone.state, model.state);
  assert.throws(() => clone.restore({ ...snap, checkpoint: -1 }), (e) => e.code === 'SNAPSHOT_INVALID');
  assert.throws(() => clone.restore(null), (e) => e.code === 'SNAPSHOT_INVALID');
});

test('reset 回到初始状态与位点 0', () => {
  const model = makeModel();
  model.applyBatch([placed(1, 'a')]);
  model.reset();
  assert.equal(model.checkpoint, 0);
  assert.deepEqual(model.state, {});
  assert.deepEqual(model.counters, { applied: 0, skipped: 0 });
});

test('catchUpReadModel：分批追赶 250 条→3 批，检查点/快照同步落库，lag=0', async () => {
  const events = [];
  for (let i = 1; i <= 250; i++) events.push(placed(i, `o${i}`));
  const model = makeModel();
  const checkpointStore = createMemoryCheckpointStore();
  const snapshotStore = createMemorySnapshotStore();
  const seen = [];
  const r = await catchUpReadModel({
    model,
    source: memorySource(events),
    checkpointStore,
    snapshotStore,
    batchSize: 100,
    onBatch: (info) => seen.push(info),
  });
  assert.deepEqual({ applied: r.applied, batches: r.batches, checkpoint: r.checkpoint, head: r.head, lag: r.lag }, { applied: 250, batches: 3, checkpoint: 250, head: 250, lag: 0 });
  assert.equal(seen.length, 3);
  assert.equal(await checkpointStore.load('orders@v1'), 250);
  assert.equal((await snapshotStore.load('orders@v1')).checkpoint, 250);
  assert.equal(Object.keys(model.state.docs).length, 250);
});

test('catchUpReadModel：重启后用快照+检查点续跑，不重放旧事件', async () => {
  const base = Array.from({ length: 120 }, (_, i) => placed(i + 1, `o${i + 1}`));
  const snapshotStore = createMemorySnapshotStore();
  const checkpointStore = createMemoryCheckpointStore();
  const first = makeModel();
  await catchUpReadModel({ model: first, source: memorySource(base), snapshotStore, checkpointStore, batchSize: 50 });

  const more = [...base, ...Array.from({ length: 10 }, (_, i) => placed(121 + i, `n${i + 1}`))];
  const second = makeModel();
  const r = await catchUpReadModel({ model: second, source: memorySource(more), snapshotStore, checkpointStore, batchSize: 50 });
  assert.equal(r.applied, 10);
  assert.equal(r.checkpoint, 130);
  assert.equal(second.state.docs.n10.status, 'placed');
  assert.equal(Object.keys(second.state.docs).length, 130);
});

test('catchUpReadModel：批内失败不落新检查点，修复后从上次快照续跑', async () => {
  const events = Array.from({ length: 250 }, (_, i) => placed(i + 1, `o${i + 1}`));
  let failOnce = true;
  const flaky = (state, event) => {
    if (event.position === 150 && failOnce) {
      failOnce = false;
      throw new Error('downstream timeout');
    }
    return orderApply(state, event);
  };
  const snapshotStore = createMemorySnapshotStore();
  const checkpointStore = createMemoryCheckpointStore();
  const model = createReadModel(createProjection({ name: 'orders', apply: flaky }));
  await assert.rejects(
    catchUpReadModel({ model, source: memorySource(events), snapshotStore, checkpointStore, batchSize: 100 }),
    (e) => e.code === 'APPLY_FAILED' && e.details.position === 150,
  );
  assert.equal(await checkpointStore.load('orders@v1'), 100);
  assert.equal((await snapshotStore.load('orders@v1')).checkpoint, 100);

  const fresh = createReadModel(createProjection({ name: 'orders', apply: flaky }));
  const r = await catchUpReadModel({ model: fresh, source: memorySource(events), snapshotStore, checkpointStore, batchSize: 100 });
  assert.equal(r.checkpoint, 250);
  assert.equal(r.applied, 150);
  assert.equal(Object.keys(fresh.state.docs).length, 250);
});

test('catchUpReadModel：检查点超前于模型快照→CHECKPOINT_AHEAD；参数非法报错；maxBatches 限流带 lag', async () => {
  const model = makeModel();
  const checkpointStore = createMemoryCheckpointStore();
  await checkpointStore.save('orders@v1', 99);
  await assert.rejects(
    catchUpReadModel({ model, source: memorySource([placed(1, 'a')]), checkpointStore }),
    (e) => e.code === 'CHECKPOINT_AHEAD',
  );
  await assert.rejects(catchUpReadModel({ model, source: {}, batchSize: 10 }), (e) => e.code === 'SOURCE_INVALID');
  await assert.rejects(catchUpReadModel({ model, source: memorySource([]), batchSize: 0 }), (e) => e.code === 'BATCH_SIZE_INVALID');
  assert.equal(projectionLag(10, 25), 15);
  assert.equal(projectionLag(10, 5), 0);
  assert.equal(projectionLag(10, null), null);

  const events = Array.from({ length: 30 }, (_, i) => placed(i + 1, `o${i + 1}`));
  const limited = makeModel();
  const r = await catchUpReadModel({ model: limited, source: memorySource(events), batchSize: 10, maxBatches: 1 });
  assert.equal(r.batches, 1);
  assert.equal(r.checkpoint, 10);
  assert.equal(r.lag, 20);
});

test('版本化读模型：旁路重建期间读旧代不变，promote 原子切换，rollback 恢复上一代', () => {
  const view = createVersionedReadModel({ name: 'orders', apply: orderApply });
  view.applyLive(placed(1, 'a', 10));
  view.applyLive(paid(2, 'a'));
  const oldState = view.state;
  assert.equal(view.activeVersion, 1);

  const all = [placed(1, 'a', 10), paid(2, 'a'), placed(3, 'b', 20)];
  const info = view.buildFrom(all);
  assert.equal(info.version, 2);
  assert.equal(info.checkpoint, 3);
  // 构建期间读仍走旧代，且对旧代的实时写入不影响新一代
  assert.equal(view.activeVersion, 1);
  assert.equal(view.state.docs.a.status, 'paid');
  view.applyLive(paid(2, 'a')); // 幂等重复无影响
  assert.equal(view.state.docs.b, undefined);
  const statuses = Object.fromEntries(view.generations().map((g) => [g.version, g.status]));
  assert.deepEqual(statuses, { 1: 'active', 2: 'building' });

  const swapped = view.promote();
  assert.deepEqual(swapped, { active: 'orders@v2', previous: 'orders@v1' });
  assert.equal(view.activeVersion, 2);
  assert.equal(view.state.docs.b.total, 20);

  const back = view.rollback();
  assert.equal(back.active, 'orders@v1');
  assert.equal(view.activeVersion, 1);
  view.rollback(); // 再切回 v2
  assert.equal(view.activeVersion, 2);

  const removed = view.retire();
  assert.equal(removed.removed, 1);
  assert.equal(view.generations().length, 1);
  assert.throws(() => view.rollback(), (e) => e.code === 'NO_PREVIOUS_GENERATION');
  assert.throws(() => view.promote(), (e) => e.code === 'NO_STAGED_GENERATION');
});

test('确定性：增量追赶与全量重建得到相同读模型状态', async () => {
  const events = Array.from({ length: 40 }, (_, i) => (i % 3 === 0 ? placed(i + 1, `o${i + 1}`, i) : i % 3 === 1 ? paid(i + 1, `o${i}`) : placed(i + 1, `o${i + 1}`, i)));
  const incremental = makeModel();
  await catchUpReadModel({ model: incremental, source: memorySource(events), batchSize: 7 });
  const rebuilt = makeModel();
  await catchUpReadModel({ model: rebuilt, source: memorySource(events), batchSize: 1000 });
  assert.deepEqual(incremental.state, rebuilt.state);
  assert.equal(incremental.checkpoint, rebuilt.checkpoint);
});