/**
 * E06 事件存储层 · 统一出口
 * 层内标准：E_data/E06_event_store/docs/层内结构标准.md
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