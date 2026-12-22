/**
 * E06 事件存储层 · 统一出口
 * 层内标准：J_governance/J02_docs/层内结构/E06_事件存储层层内结构标准.md
 */
export {
  EventStoreError,
  WrongExpectedRevisionError,
  EXPECTED_ANY,
  EXPECTED_NO_STREAM,
  EXPECTED_STREAM_EXISTS,
  NO_STREAM_REVISION,
  createMemoryEventStore,
} from './event-store.mjs';
