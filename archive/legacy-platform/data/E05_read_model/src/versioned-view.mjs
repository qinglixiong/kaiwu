/**
 * E05 读模型层 · 蓝绿版本化重建（Elasticsearch alias 切换 / Estoria blue-green 投影）
 * 读永远走 active 代；buildFrom 在旁路建新一代（读不中断）；建完 promote 原子切换；保留上一代供 rollback；retire 回收。
 */
import { ProjectionError, createProjection, foldEvents } from './projection.mjs';
import { createReadModel } from './read-model.mjs';

function makeGeneration(ctx, version) {
  const definition = createProjection({ name: ctx.name, version, apply: ctx.apply, initialState: ctx.initialState });
  return createReadModel(definition);
}

function ensureActiveGeneration(ctx) {
  if (!ctx.active) {
    ctx.active = makeGeneration(ctx, ctx.nextVersion++);
    ctx.generations.push({ version: ctx.active.projection.version, id: ctx.active.id, status: 'active' });
  }
  return ctx.active;
}

function setGenerationStatus(generations, version, status) {
  const g = generations.find((x) => x.version === version);
  if (g) g.status = status;
}

function buildGeneration(ctx, events, { from = 0 } = {}) {
  ensureActiveGeneration(ctx);
  const model = makeGeneration(ctx, ctx.nextVersion++);
  const r = foldEvents(model.projection, events, { from });
  model.restore({ projectionId: model.id, version: model.projection.version, checkpoint: r.checkpoint, state: r.state });
  ctx.generations.push({ version: model.projection.version, id: model.id, status: 'building', checkpoint: r.checkpoint });
  ctx.staged = model;
  return { version: model.projection.version, id: model.id, checkpoint: r.checkpoint, applied: r.applied, skipped: r.skipped };
}

function promoteGeneration(ctx) {
  if (!ctx.staged) throw new ProjectionError('NO_STAGED_GENERATION', '没有待切换的新一代读模型，请先 buildFrom');
  const outgoingVersion = ctx.active?.projection.version;
  const incomingVersion = ctx.staged.projection.version;
  setGenerationStatus(ctx.generations, incomingVersion, 'active');
  if (outgoingVersion !== undefined) {
    setGenerationStatus(ctx.generations, outgoingVersion, 'previous');
    ctx.previous = ctx.active;
  }
  ctx.active = ctx.staged;
  ctx.staged = null;
  return { active: ctx.active.id, previous: ctx.previous?.id ?? null };
}

function rollbackGeneration(ctx) {
  if (!ctx.previous) throw new ProjectionError('NO_PREVIOUS_GENERATION', '没有可回滚的上一代读模型');
  const failed = ctx.active;
  setGenerationStatus(ctx.generations, failed.projection.version, 'retired');
  setGenerationStatus(ctx.generations, ctx.previous.projection.version, 'active');
  ctx.active = ctx.previous;
  ctx.previous = failed;
  return { active: ctx.active.id, displaced: failed.id };
}

function retireGenerations(ctx) {
  let removed = 0;
  for (let i = ctx.generations.length - 1; i >= 0; i--) {
    if (ctx.generations[i].status === 'building' || ctx.generations[i].status === 'previous' || ctx.generations[i].status === 'retired') {
      ctx.generations.splice(i, 1);
      removed += 1;
    }
  }
  ctx.staged = null;
  ctx.previous = null;
  return { removed };
}

export function createVersionedReadModel({ name, apply, initialState = {}, startVersion = 1 } = {}) {
  if (!Number.isInteger(startVersion) || startVersion < 1) {
    throw new ProjectionError('PROJECTION_VERSION_INVALID', `startVersion 必须是 >=1 的整数：${String(startVersion)}`);
  }
  const ctx = { name, apply, initialState, nextVersion: startVersion, active: null, previous: null, staged: null, generations: [] };
  return Object.freeze({
    name,
    get active() { return ctx.active; },
    get activeVersion() { return ctx.active?.projection.version ?? null; },
    get state() { return ensureActiveGeneration(ctx).state; },
    get checkpoint() { return ctx.active?.checkpoint ?? 0; },
    generations() { return ctx.generations.map((g) => ({ ...g })); },
    applyLive(event) { return ensureActiveGeneration(ctx).apply(event); },
    buildFrom(events, options = {}) { return buildGeneration(ctx, events, options); },
    promote() { return promoteGeneration(ctx); },
    rollback() { return rollbackGeneration(ctx); },
    retire() { return retireGenerations(ctx); },
  });
}
