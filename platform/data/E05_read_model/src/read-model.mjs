/**
 * E05 读模型层 · 读模型实例（CQRS 读侧的真源对象）
 * 语义：按全局位点逐事件推进；重复位点幂等跳过；单事件失败停在上一成功位点（至少一次可重放）；
 * snapshot/restore 供进程重启后从上次检查点续跑（EventStoreDB checkpoint / Estoria checkpointstore 式）。
 */
import { ProjectionError, assertEvent, createProjection, foldEvents } from './projection.mjs';

function validateEventBatch(events) {
  if (!Array.isArray(events)) {
    throw new ProjectionError('EVENTS_INVALID', 'applyBatch 需要事件数组');
  }
  let previous = null;
  for (const event of events) {
    assertEvent(event);
    if (previous !== null && event.position < previous) {
      throw new ProjectionError('EVENT_ORDER_INVALID', `批内事件未按 position 升序：${event.position} < ${previous}`, { position: event.position, previous });
    }
    previous = event.position;
  }
}

function restoreSnapshot(projection, snap) {
  if (!snap || typeof snap !== 'object') {
    throw new ProjectionError('SNAPSHOT_INVALID', '快照必须是对象');
  }
  if (snap.projectionId !== projection.id) {
    throw new ProjectionError('SNAPSHOT_PROJECTION_MISMATCH', `快照属于 ${String(snap.projectionId)}，不能恢复到 ${projection.id}`);
  }
  if (!Number.isInteger(snap.checkpoint) || snap.checkpoint < 0) {
    throw new ProjectionError('SNAPSHOT_INVALID', `快照 checkpoint 必须是 >=0 的整数：${String(snap.checkpoint)}`);
  }
  if (!snap.state || typeof snap.state !== 'object' || Array.isArray(snap.state)) {
    throw new ProjectionError('SNAPSHOT_INVALID', '快照 state 必须是对象');
  }
  return structuredClone(snap.state);
}

export function createReadModel(projection) {
  if (!projection || typeof projection.applyEvent !== 'function' || typeof projection.initialState !== 'function') {
    throw new ProjectionError('PROJECTION_INVALID', 'createReadModel 需要 createProjection 产出的投影');
  }
  let state = projection.initialState();
  let checkpoint = 0;
  let applied = 0;
  let skipped = 0;

  function apply(event) {
    assertEvent(event);
    if (event.position <= checkpoint) {
      skipped += 1;
      return { applied: false, skipped: true, checkpoint };
    }
    state = projection.applyEvent(state, event);
    checkpoint = event.position;
    applied += 1;
    return { applied: true, skipped: false, checkpoint };
  }

  function applyBatch(events) {
    validateEventBatch(events);
    let batchApplied = 0;
    let batchSkipped = 0;
    for (const event of events) {
      const r = apply(event);
      if (r.applied) batchApplied += 1;
      else batchSkipped += 1;
    }
    return { applied: batchApplied, skipped: batchSkipped, checkpoint };
  }

  function snapshot() {
    return {
      projectionId: projection.id,
      version: projection.version,
      checkpoint,
      state: structuredClone(state),
    };
  }

  function restore(snap) {
    state = restoreSnapshot(projection, snap);
    checkpoint = snap.checkpoint;
    return { checkpoint };
  }

  function reset() {
    state = projection.initialState();
    checkpoint = 0;
    applied = 0;
    skipped = 0;
    return { checkpoint };
  }

  return Object.freeze({
    id: projection.id,
    projection,
    get state() { return structuredClone(state); },
    get checkpoint() { return checkpoint; },
    get counters() { return { applied, skipped }; },
    apply,
    applyBatch,
    fold(events, options) {
      const r = foldEvents(projection, events, { from: checkpoint, state, ...(options ?? {}) });
      state = r.state;
      checkpoint = r.checkpoint;
      applied += r.applied;
      skipped += r.skipped;
      return r;
    },
    snapshot,
    restore,
    reset,
  });
}

/** 定义 + 实例一步到位。 */
export function defineReadModel(options) {
  return createReadModel(createProjection(options));
}
