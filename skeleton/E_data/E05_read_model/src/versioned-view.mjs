/**
 * E05 读模型层 · 蓝绿版本化重建（Elasticsearch alias 切换 / Estoria blue-green 投影）
 * 读永远走 active 代；buildFrom 在旁路建新一代（读不中断）；建完 promote 原子切换；保留上一代供 rollback；retire 回收。
 */
import { ProjectionError, createProjection, foldEvents } from './projection.mjs';
import { createReadModel } from './read-model.mjs';

export function createVersionedReadModel({ name, apply, initialState = {}, startVersion = 1 } = {}) {
  if (!Number.isInteger(startVersion) || startVersion < 1) {
    throw new ProjectionError('PROJECTION_VERSION_INVALID', `startVersion 必须是 >=1 的整数：${String(startVersion)}`);
  }
  let nextVersion = startVersion;
  let active = null;
  let previous = null;
  const generations = [];

  function makeGeneration(version) {
    const definition = createProjection({ name, version, apply, initialState });
    return createReadModel(definition);
  }

  function ensureActive() {
    if (!active) {
      active = makeGeneration(nextVersion++);
      generations.push({ version: active.projection.version, id: active.id, status: 'active' });
    }
    return active;
  }

  function setStatus(version, status) {
    const g = generations.find((x) => x.version === version);
    if (g) g.status = status;
  }

  function applyLive(event) {
    return ensureActive().apply(event);
  }

  /**
   * 旁路重建新一代：从空状态折叠全量事件（或从 from 开始）。构建失败不影响 active。
   * @returns {{ version: number, id: string, checkpoint: number, applied: number, skipped: number }}
   */
  function buildFrom(events, { from = 0 } = {}) {
    ensureActive();
    const model = makeGeneration(nextVersion++);
    const r = foldEvents(model.projection, events, { from });
    // 把折叠结果灌入模型（用 snapshot 恢复保证 checkpoint/state 一致）
    model.restore({ projectionId: model.id, version: model.projection.version, checkpoint: r.checkpoint, state: r.state });
    generations.push({ version: model.projection.version, id: model.id, status: 'building', checkpoint: r.checkpoint });
    staged = model;
    return { version: model.projection.version, id: model.id, checkpoint: r.checkpoint, applied: r.applied, skipped: r.skipped };
  }

  let staged = null;

  function promote() {
    if (!staged) throw new ProjectionError('NO_STAGED_GENERATION', '没有待切换的新一代读模型，请先 buildFrom');
    const outgoingVersion = active?.projection.version;
    const incomingVersion = staged.projection.version;
    setStatus(incomingVersion, 'active');
    if (outgoingVersion !== undefined) {
      setStatus(outgoingVersion, 'previous');
      // 把切走那一代的最新状态带进可用于回滚的引用
      previous = active;
    }
    active = staged;
    staged = null;
    return { active: active.id, previous: previous?.id ?? null };
  }

  function rollback() {
    if (!previous) throw new ProjectionError('NO_PREVIOUS_GENERATION', '没有可回滚的上一代读模型');
    const failed = active;
    setStatus(failed.projection.version, 'retired');
    setStatus(previous.projection.version, 'active');
    active = previous;
    previous = failed;
    return { active: active.id, displaced: failed.id };
  }

  function retire() {
    let removed = 0;
    for (let i = generations.length - 1; i >= 0; i--) {
      if (generations[i].status === 'building' || generations[i].status === 'previous' || generations[i].status === 'retired') {
        generations.splice(i, 1);
        removed += 1;
      }
    }
    staged = null;
    previous = null;
    return { removed };
  }

  return Object.freeze({
    name,
    get active() { return active; },
    get activeVersion() { return active?.projection.version ?? null; },
    get state() { return ensureActive().state; },
    get checkpoint() { return active?.checkpoint ?? 0; },
    generations() { return generations.map((g) => ({ ...g })); },
    applyLive,
    buildFrom,
    promote,
    rollback,
    retire,
  });
}
