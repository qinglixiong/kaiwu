/**
 * E09 数据同步与复制层 · 统一出口
 * 层内标准：J_governance/J02_docs/层内结构/E09_数据同步与复制层层内结构标准.md
 */
export {
  SyncError,
  assertDataSourceLike,
  canonical,
  fnv1aHex,
  createMemorySyncCheckpointStore,
} from './errors.mjs';
export { runSnapshotSync } from './snapshot-sync.mjs';
export { applyChange, runIncrementalSync } from './incremental-sync.mjs';
export { verifyConsistency, diffRows } from './consistency.mjs';
