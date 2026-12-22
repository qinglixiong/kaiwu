/**
 * E05 读模型层 · 运行器（批量追赶 + 检查点/快照续跑）
 * 对标：EventStoreDB persistent subscription checkpoint（每批成功后落检查点，崩溃重放当批）、
 * Estoria checkpointstore（Load/Save 全局位点）、Kafka consumer offset 提交语义（至少一次 + 幂等位点）。
 *
 * source 形状：`{ readAll({ from, limit }) → { events, head? } }`，from 为排他位点（返回 position > from）。
 * 位点只在整批成功应用后保存；失败不前进，下次从同一 from 重读（重复事件按 position 幂等跳过）。
 */
import { ProjectionError } from './projection.mjs';

export function createMemoryCheckpointStore() {
  const map = new Map();
  return Object.freeze({
    async load(id) { return map.has(id) ? map.get(id) : null; },
    async save(id, checkpoint) {
      if (!Number.isInteger(checkpoint) || checkpoint < 0) {
        throw new ProjectionError('CHECKPOINT_INVALID', `检查点必须是 >=0 的整数：${String(checkpoint)}`);
      }
      map.set(id, checkpoint);
    },
    async delete(id) { map.delete(id); },
    snapshot() { return Object.fromEntries(map); },
  });
}

export function createMemorySnapshotStore() {
  const map = new Map();
  return Object.freeze({
    async load(id) {
      return map.has(id) ? structuredClone(map.get(id)) : null;
    },
    async save(id, snapshot) {
      if (!snapshot || typeof snapshot !== 'object' || snapshot.projectionId !== id) {
        throw new ProjectionError('SNAPSHOT_INVALID', `快照 projectionId 必须等于 ${id}`);
      }
      map.set(id, structuredClone(snapshot));
    },
    async delete(id) { map.delete(id); },
  });
}

export function projectionLag(checkpoint, head) {
  if (!Number.isInteger(checkpoint) || checkpoint < 0) {
    throw new ProjectionError('CHECKPOINT_INVALID', `检查点必须是 >=0 的整数：${String(checkpoint)}`);
  }
  if (head === undefined || head === null) return null;
  if (!Number.isInteger(head) || head < 0) {
    throw new ProjectionError('HEAD_INVALID', `head 必须是 >=0 的整数：${String(head)}`);
  }
  return Math.max(0, head - checkpoint);
}

/**
 * 追赶读模型到事件源当前进度。
 * @param {{
 *   model: object,
 *   source: { readAll: (opts: { from: number, limit: number }) => Promise<{ events: object[], head?: number }> | { events: object[], head?: number } },
 *   snapshotStore?: object,
 *   checkpointStore?: object,
 *   batchSize?: number,
 *   maxBatches?: number,
 *   onBatch?: (info: { batch: number, applied: number, skipped: number, checkpoint: number, head?: number }) => void,
 * }} params
 */
export async function catchUpReadModel({
  model,
  source,
  snapshotStore,
  checkpointStore,
  batchSize = 100,
  maxBatches = Infinity,
  onBatch,
} = {}) {
  if (!model || typeof model.applyBatch !== 'function' || typeof model.snapshot !== 'function') {
    throw new ProjectionError('MODEL_INVALID', 'catchUpReadModel 需要 createReadModel 产出的读模型');
  }
  if (!source || typeof source.readAll !== 'function') {
    throw new ProjectionError('SOURCE_INVALID', '事件源必须提供 readAll({ from, limit })');
  }
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new ProjectionError('BATCH_SIZE_INVALID', `batchSize 必须是 >=1 的整数：${String(batchSize)}`);
  }

  if (snapshotStore) {
    const saved = await snapshotStore.load(model.id);
    if (saved && saved.checkpoint > model.checkpoint) model.restore(saved);
  }
  if (checkpointStore) {
    const stored = await checkpointStore.load(model.id);
    if (stored !== null && stored !== undefined) {
      if (stored > model.checkpoint) {
        throw new ProjectionError('CHECKPOINT_AHEAD', `检查点 ${stored} 超前于读模型快照位点 ${model.checkpoint}：请先恢复快照或重建`, { stored, checkpoint: model.checkpoint });
      }
      if (stored < model.checkpoint) {
        // 快照比检查点新（上次批后先写了快照）：以模型位点为准并回写检查点
        await checkpointStore.save(model.id, model.checkpoint);
      }
    }
  }

  let batches = 0;
  let appliedTotal = 0;
  let skippedTotal = 0;
  let head = null;

  while (batches < maxBatches) {
    const page = await source.readAll({ from: model.checkpoint, limit: batchSize });
    const events = Array.isArray(page?.events) ? page.events : [];
    if (page && Number.isInteger(page.head)) head = page.head;
    if (events.length === 0) break;
    const result = model.applyBatch(events);
    appliedTotal += result.applied;
    skippedTotal += result.skipped;
    batches += 1;
    const snap = model.snapshot();
    if (snapshotStore) await snapshotStore.save(model.id, snap);
    if (checkpointStore) await checkpointStore.save(model.id, snap.checkpoint);
    onBatch?.({ batch: batches, applied: result.applied, skipped: result.skipped, checkpoint: snap.checkpoint, ...(head !== null ? { head } : {}) });
    if (events.length < batchSize) break;
  }

  const checkpoint = model.checkpoint;
  return {
    applied: appliedTotal,
    skipped: skippedTotal,
    batches,
    checkpoint,
    head,
    lag: projectionLag(checkpoint, head),
  };
}
