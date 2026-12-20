/**
 * F01 消息总线层 · 统一出口
 * 层内标准：F_infrastructure/F01_message_bus/docs/层内结构标准.md
 */
export { BusError, assertEvent, createEvent, dedupeKeyOf } from './envelope.mjs';
export {
  createMemoryBus,
  createIdempotentConsumer,
  createMemoryCursorStore,
  createOutboxRelay,
} from './bus.mjs';