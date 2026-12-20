/**
 * E09 数据同步与复制层单测：正常/边界/失败/确定性。
 * 运行：node --test E_data/E09_replication/tests/replication.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SyncError,
  applyChange,
  canonical,
  createMemorySyncCheckpointStore,
  diffRows,
  fnv1aHex,
  runIncrementalSync,
  runSnapshotSync,
  verifyConsistency,
} from '../src/index.mjs';
import { createMemoryDataSource } from '../../E04_persistence/src/index.mjs';

const pad = (n) => String(n).padStart(3, '0');
const row = (n, extra = {}) => ({ id: `r${pad(n)}`, name: `row-${n}`, version: 1, ...extra });

async function seed(source, rows) {
  for (const r of rows) await source.save(r);
}
async function dump(target) {
  return (await target.list({ orderBy: { field: 'id', direction: 'asc' } })).rows;
}

/** 内存变更流：changes 按 position 升序，readChanges 返回 position > since 的前 limit 条。 */
function createFeed(initial = []) {
  const changes = [...initial].sort((a, b) => a.position - b.position);
  return {
    changes,
    push(change) {
      changes.push(change);
      changes.sort((a, b) => a.position - b.position);
    },
    async readChanges({ since, limit }) {
      const out = changes.filter((c) => c.position > since).slice(0, limit);
      return { changes: out, nextPosition: out.length ? out[out.length - 1].position : since, head: changes.length ? changes[changes.length - 1].position : 0 };
    },
  };
}

test('快照同步：分批拷贝 + 清理目标多余行，结果与源一致', async () => {
  const source = createMemoryDataSource();
  const target = createMemoryDataSource();
  await seed(source, Array.from({ length: 25 }, (_, i) => row(i + 1)));
  await seed(target, [row(1, { name: 'old' }), { id: 'r998', name: 'stale', version: 1 }, { id: 'r999', name: 'stale', version: 1 }]);
  const checkpoints = createMemorySyncCheckpointStore();
  const seen = [];
  const r = await runSnapshotSync({ source, target, batchSize: 10, checkpointStore: checkpoints, onBatch: (i) => seen.push(i) });
  assert.equal(r.copied, 25);
  assert.equal(r.pruned, 2);
  assert.equal(r.phase, 'done');
  assert.equal(r.resumedFrom, null);
  const check = await verifyConsistency({ source, target });
  assert.equal(check.ok, true);
  assert.equal(check.missingInTarget.length, 0);
  assert.equal(check.extraInTarget.length, 0);
  assert.equal(check.sourceChecksum, check.targetChecksum);
  assert.equal(seen.filter((x) => x.phase === 'copy').length, 3);
  assert.equal(seen.filter((x) => x.phase === 'prune').length, 3);
  assert.equal(seen[seen.length - 1].phase, 'prune');
  // 完成的检查点不会让下次重跑跳过（phase=done 时 runSnapshotSync 直接返回）
  const again = await runSnapshotSync({ source, target, batchSize: 10, checkpointStore: checkpoints });
  assert.equal(again.copied, 0);
  assert.equal(again.phase, 'done');
});

test('快照同步：中途写失败不前进检查点，重跑从上次批次续跑（幂等）', async () => {
  const source = createMemoryDataSource();
  const realTarget = createMemoryDataSource();
  await seed(source, Array.from({ length: 25 }, (_, i) => row(i + 1)));
  let failOnce = true;
  const flakyTarget = {
    get: (id) => realTarget.get(id),
    list: (q) => realTarget.list(q),
    remove: (id) => realTarget.remove(id),
    async save(entity) {
      if (entity.id === 'r013' && failOnce) {
        failOnce = false;
        throw new Error('disk full');
      }
      return realTarget.save(entity);
    },
  };
  const checkpoints = createMemorySyncCheckpointStore();
  await assert.rejects(runSnapshotSync({ source, target: flakyTarget, batchSize: 10, checkpointStore: checkpoints }), /disk full/);
  const saved = await checkpoints.load('snapshot');
  assert.equal(saved.phase, 'copy');
  assert.ok(saved.cursor);
  assert.equal((await realTarget.get('r013')), null);

  const r2 = await runSnapshotSync({ source, target: flakyTarget, batchSize: 10, checkpointStore: checkpoints });
  assert.equal(r2.resumedFrom.phase, 'copy');
  assert.equal(r2.resumedFrom.cursor, saved.cursor);
  assert.equal(r2.copied, 15);
  assert.equal((await verifyConsistency({ source, target: realTarget })).ok, true);
});

test('快照同步：prune=false 不删目标多余行；非法参数报错', async () => {
  const source = createMemoryDataSource();
  const target = createMemoryDataSource();
  await seed(source, [row(1)]);
  await target.save({ id: 'r999', name: 'keep', version: 1 });
  const r = await runSnapshotSync({ source, target, prune: false });
  assert.equal(r.pruned, 0);
  assert.ok(await target.get('r999'));
  await assert.rejects(runSnapshotSync({ source: {}, target }), (e) => e.code === 'SOURCE_INVALID');
  await assert.rejects(runSnapshotSync({ source, target, batchSize: 0 }), (e) => e.code === 'BATCH_SIZE_INVALID');
});

test('增量同步：多批变更流（upsert/delete）消费完，检查点前移到 head，目标一致', async () => {
  const target = createMemoryDataSource();
  await seed(target, [row(1), row(2), row(3)]);
  const feed = createFeed([
    { position: 1, op: 'upsert', id: 'r001', row: row(1, { name: 'updated' }) },
    { position: 2, op: 'upsert', id: 'r004', row: row(4) },
    { position: 3, op: 'delete', id: 'r002' },
    { position: 4, op: 'upsert', id: 'r003', row: row(3, { version: 2, name: 'v2' }) },
    { position: 5, op: 'delete', id: 'r999' },
  ]);
  const checkpoints = createMemorySyncCheckpointStore();
  const r = await runIncrementalSync({ feed, target, batchSize: 2, checkpointStore: checkpoints, since: 0 });
  assert.deepEqual(r.applied, { upsert: 3, delete: 1 });
  assert.equal(r.skipped.missing, 1);
  assert.equal(r.batches, 3);
  assert.equal(r.checkpoint, 5);
  assert.equal(r.head, 5);
  assert.deepEqual(await checkpoints.load('incremental'), { position: 5 });
  const rows = await dump(target);
  assert.deepEqual(rows.map((x) => x.id), ['r001', 'r003', 'r004']);
  assert.equal(rows.find((x) => x.id === 'r001').name, 'updated');
  assert.equal(rows.find((x) => x.id === 'r003').version, 2);
});

test('增量同步：中途失败不前进检查点；重跑从旧检查点续跑且重复批幂等跳过', async () => {
  const realTarget = createMemoryDataSource();
  await seed(realTarget, [row(1)]);
  let failOnce = true;
  const flakyTarget = {
    get: (id) => realTarget.get(id),
    list: (q) => realTarget.list(q),
    remove: (id) => realTarget.remove(id),
    async save(entity) {
      if (entity.id === 'r022' && failOnce) {
        failOnce = false;
        throw new Error('network down');
      }
      return realTarget.save(entity);
    },
  };
  const feed = createFeed(Array.from({ length: 25 }, (_, i) => ({ position: i + 1, op: 'upsert', id: `r${pad(i + 1)}`, row: row(i + 1, { version: i === 0 ? 1 : 1 }) })));
  const checkpoints = createMemorySyncCheckpointStore();
  await assert.rejects(runIncrementalSync({ feed, target: flakyTarget, batchSize: 10, checkpointStore: checkpoints }), /network down/);
  assert.deepEqual(await checkpoints.load('incremental'), { position: 20 });

  const r2 = await runIncrementalSync({ feed, target: flakyTarget, batchSize: 10, checkpointStore: checkpoints });
  assert.equal(r2.resumedFrom, 20);
  assert.equal(r2.checkpoint, 25);
  // 失败批里已落库的 r021 重放时被内容相同判 unchanged，只补写其余 4 条（至少一次 + 幂等）
  assert.deepEqual(r2.applied, { upsert: 4, delete: 0 });
  assert.equal(r2.skipped.unchanged, 1);
  assert.equal((await realTarget.list()).rows.length, 25);

  // 人工重放已消费的前 5 条：内容相同→幂等 unchanged 跳过
  const replay = await runIncrementalSync({ feed: createFeed(feed.changes.slice(0, 5)), target: realTarget, since: 0, batchSize: 100 });
  assert.equal(replay.applied.upsert, 0);
  assert.equal(replay.skipped.unchanged, 5);
});

test('版本冲突策略：stale 跳过 / 同版本同内容 unchanged / source-wins·target-wins·fail', async () => {
  const target = createMemoryDataSource();
  await target.save({ id: 'x', v: 2, version: 2, name: 'target' });
  // 旧版本（stale）回退被挡
  assert.deepEqual(await applyChange(target, { op: 'upsert', id: 'x', row: { id: 'x', v: 1, version: 1, name: 'old' } }), { status: 'skipped', reason: 'stale' });
  // 相同行
  assert.deepEqual(await applyChange(target, { op: 'upsert', id: 'x', row: { id: 'x', v: 2, version: 2, name: 'target' } }), { status: 'skipped', reason: 'unchanged' });
  // 同版本不同内容：target-wins
  assert.deepEqual(
    await applyChange(target, { op: 'upsert', id: 'x', row: { id: 'x', v: 9, version: 2, name: 'other' } }, { conflictPolicy: 'target-wins' }),
    { status: 'skipped', reason: 'conflict' },
  );
  assert.equal((await target.get('x')).name, 'target');
  // fail
  await assert.rejects(
    applyChange(target, { op: 'upsert', id: 'x', row: { id: 'x', v: 9, version: 2, name: 'other' } }, { conflictPolicy: 'fail' }),
    (e) => e instanceof SyncError && e.code === 'SYNC_CONFLICT',
  );
  // source-wins（默认）
  assert.deepEqual(
    await applyChange(target, { op: 'upsert', id: 'x', row: { id: 'x', v: 9, version: 2, name: 'source' } }),
    { status: 'applied', op: 'upsert', conflict: true },
  );
  assert.equal((await target.get('x')).name, 'source');
  // 更高版本直接覆盖
  assert.deepEqual(
    await applyChange(target, { op: 'upsert', id: 'x', row: { id: 'x', v: 10, version: 3, name: 'newer' } }),
    { status: 'applied', op: 'upsert' },
  );
});

test('无版本字段：按内容判断变更；versionField=null 不做版本冲突判断', async () => {
  const target = createMemoryDataSource();
  await target.save({ id: 'a', body: 'same' });
  assert.deepEqual(await applyChange(target, { op: 'upsert', id: 'a', row: { id: 'a', body: 'same' } }), { status: 'skipped', reason: 'unchanged' });
  assert.deepEqual(await applyChange(target, { op: 'upsert', id: 'a', row: { id: 'a', body: 'changed' } }), { status: 'applied', op: 'upsert' });
  assert.deepEqual(
    await applyChange(target, { op: 'upsert', id: 'a', row: { id: 'a', body: 'x', version: 1 } }, { versionField: null }),
    { status: 'applied', op: 'upsert' },
  );
});

test('增量同步参数与变更校验：乱序变更整批拒绝、非法 op/缺 row/非法策略/非法流', async () => {
  const target = createMemoryDataSource();
  const badOrderFeed = {
    async readChanges() {
      return { changes: [{ position: 5, op: 'delete', id: 'a' }, { position: 3, op: 'delete', id: 'b' }], nextPosition: 5 };
    },
  };
  await assert.rejects(runIncrementalSync({ feed: badOrderFeed, target }), (e) => e.code === 'CHANGE_ORDER_INVALID');
  await assert.rejects(applyChange(target, { op: 'patch', id: 'a' }), (e) => e.code === 'CHANGE_OP_INVALID');
  await assert.rejects(applyChange(target, { op: 'upsert', id: 'a' }), (e) => e.code === 'CHANGE_INVALID');
  await assert.rejects(applyChange(target, { op: 'upsert', id: 'a', row: { id: 'b' } }), (e) => e.code === 'CHANGE_INVALID');
  await assert.rejects(applyChange(target, null), (e) => e.code === 'CHANGE_INVALID');
  await assert.rejects(applyChange(target, { op: 'delete', id: '' }), (e) => e.code === 'CHANGE_INVALID');
  await assert.rejects(applyChange(target, { op: 'delete', id: 'a' }, { conflictPolicy: 'merge' }), (e) => e.code === 'CONFLICT_POLICY_INVALID');
  await assert.rejects(runIncrementalSync({ feed: {}, target }), (e) => e.code === 'FEED_INVALID');
  await assert.rejects(runIncrementalSync({ feed: { readChanges() {} }, target: {}, }), (e) => e.code === 'SOURCE_INVALID');
  await assert.rejects(runIncrementalSync({ feed: { readChanges() {} }, target, batchSize: -1 }), (e) => e.code === 'BATCH_SIZE_INVALID');
});

test('一致性校验：缺失/多余/内容不同逐项报告；自定义 compare', async () => {
  const source = createMemoryDataSource();
  const target = createMemoryDataSource();
  await seed(source, [row(1), row(2), row(3)]);
  await seed(target, [row(1), row(2, { name: 'drifted' }), row(4)]);
  const r = await verifyConsistency({ source, target, batchSize: 2 });
  assert.equal(r.ok, false);
  assert.deepEqual(r.missingInTarget, ['r003']);
  assert.deepEqual(r.extraInTarget, ['r004']);
  assert.deepEqual(r.differing, ['r002']);
  assert.equal(r.sourceCount, 3);
  assert.equal(r.targetCount, 3);
  assert.notEqual(r.sourceChecksum, r.targetChecksum);
  // 自定义 compare 只比 id
  const loose = await verifyConsistency({ source, target, compare: (a, b) => a.id === b.id });
  assert.equal(loose.ok, false); // 仍有缺失/多余
  assert.deepEqual(loose.differing, []);
  await assert.rejects(verifyConsistency({ source, target, compare: 'nope' }), (e) => e.code === 'COMPARE_INVALID');
});

test('diffRows 纯函数：upserts 含新增与变更，deletes 为目标多余行', () => {
  const src = [row(1), row(2, { name: 'new' }), row(3)];
  const tgt = [row(1), row(2), row(4)];
  const d = diffRows(src, tgt);
  assert.deepEqual(d.upserts.map((x) => x.id), ['r002', 'r003']);
  assert.deepEqual(d.deletes.map((x) => x.id), ['r004']);
  assert.throws(() => diffRows(null, []), (e) => e.code === 'ROWS_INVALID');
  assert.throws(() => diffRows([], [], { compare: 1 }), (e) => e.code === 'COMPARE_INVALID');
});

test('canonical / fnv1aHex：键序无关、值变化摘要变化', () => {
  assert.equal(canonical({ b: 1, a: [2, { d: 4, c: 3 }] }), canonical({ a: [2, { c: 3, d: 4 }], b: 1 }));
  assert.equal(fnv1aHex('hello'), fnv1aHex('hello'));
  assert.notEqual(fnv1aHex('hello'), fnv1aHex('hellp'));
  assert.match(fnv1aHex('x'), /^[0-9a-f]{8}$/);
});

test('端到端：快照基线 + 增量追平 + 一致性校验通过（确定性可复跑）', async () => {
  const source = createMemoryDataSource();
  const target = createMemoryDataSource();
  await seed(source, [row(1), row(2), row(3)]);
  await seed(target, [{ id: 'ghost', name: 'x', version: 1 }]);
  const snap = await runSnapshotSync({ source, target, batchSize: 2 });
  assert.equal(snap.phase, 'done');

  // 源继续变化
  await source.save(row(2, { version: 2, name: 'changed' }));
  await source.remove('r001');
  await source.save(row(5));
  const feed = createFeed([
    { position: 1, op: 'upsert', id: 'r002', row: row(2, { version: 2, name: 'changed' }) },
    { position: 2, op: 'delete', id: 'r001' },
    { position: 3, op: 'upsert', id: 'r005', row: row(5) },
  ]);
  const cp = createMemorySyncCheckpointStore();
  const inc = await runIncrementalSync({ feed, target, batchSize: 2, checkpointStore: cp });
  assert.equal(inc.checkpoint, 3);
  const check = await verifyConsistency({ source, target, batchSize: 2 });
  assert.equal(check.ok, true);
  assert.deepEqual((await dump(target)).map((x) => x.id), ['r002', 'r003', 'r005']);

  // 幂等复跑：检查点已在 3，无新变更
  const again = await runIncrementalSync({ feed, target, checkpointStore: cp });
  assert.equal(again.checkpoint, 3);
  assert.deepEqual(again.applied, { upsert: 0, delete: 0 });
  assert.equal(again.batches, 0);
});