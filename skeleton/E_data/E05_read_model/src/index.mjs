/**
 * E05 读模型层 · 统一出口
 * 层内标准：E_data/E05_read_model/docs/层内结构标准.md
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