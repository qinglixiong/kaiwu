/**
 * F01 消息总线层 · 统一出口
 * 层内标准：governance/J02_docs/层内结构/F01_消息与事件总线层层内结构标准.md
 */
export { BusError, assertEvent, createEvent, dedupeKeyOf } from './envelope.mjs';
export {
  createMemoryBus,
  createIdempotentConsumer,
  createMemoryCursorStore,
  createOutboxRelay,
} from './bus.mjs';
export {
  createMemoryDedupeStore,
  createMemoryDeadLetterStore,
  createOutboundRelay,
} from './outbound-relay.mjs';
