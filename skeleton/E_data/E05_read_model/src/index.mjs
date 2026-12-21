/**
 * E05 读模型层 · 统一出口
 * 层内标准：J_governance/J02_docs/层内结构/E05_读模型层层内结构标准.md
 */
export { ProjectionError, assertEvent, createProjection, foldEvents } from './projection.mjs';
export { createReadModel, defineReadModel } from './read-model.mjs';
export {
  catchUpReadModel,
  createMemoryCheckpointStore,
  createMemorySnapshotStore,
  projectionLag,
} from './runner.mjs';
export { createVersionedReadModel } from './versioned-view.mjs';
export { createReportRowProjection } from './report-snapshot.mjs';
