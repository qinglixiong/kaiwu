/**
 * F01 消息总线层 · 事件信封（CloudEvents 1.0 必填属性：id / source / type / specversion）
 * 层内标准：J_governance/J02_docs/层内结构/F01_消息与事件总线层层内结构标准.md
 * 权威来源：CloudEvents 规范（source+id 唯一标识事件、1.0 specversion）、Dapr/IBM 属性表。
 */

export class BusError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'BusError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

const REQUIRED = ['id', 'source', 'type', 'specversion'];

export function assertEvent(event) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) {
    throw new BusError('EVENT_INVALID', '事件必须是对象');
  }
  for (const key of REQUIRED) {
    if (typeof event[key] !== 'string' || event[key].trim() === '') {
      throw new BusError('EVENT_ATTRIBUTE_INVALID', `事件缺少必填字符串属性 ${key}`);
    }
  }
  return event;
}

/**
 * 构造事件信封：specversion 固定 1.0；time 缺省取注入时钟（ISO 字符串）；其余可选属性原样保留。
 * @param {{ id: string, source: string, type: string, data?: unknown, subject?: string, time?: string, specversion?: string }} input
 * @param {{ now?: () => number }} deps
 */
export function createEvent(input, { now = Date.now } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new BusError('EVENT_INVALID', 'createEvent 需要事件对象');
  }
  const specversion = input.specversion ?? '1.0';
  if (specversion !== '1.0') {
    throw new BusError('EVENT_SPECVERSION_UNSUPPORTED', `只支持 CloudEvents 1.0，收到：${String(specversion)}`);
  }
  const event = {
    ...input,
    specversion,
    ...(input.time === undefined ? { time: new Date(now()).toISOString() } : { time: input.time }),
  };
  if (event.data !== undefined) event.data = structuredClone(event.data);
  assertEvent(event);
  return event;
}

/** 事件唯一键（消费者幂等去重键）：source + id（只依赖唯一性属性，不要求 specversion）。 */
export function dedupeKeyOf(event) {
  if (!event || typeof event !== 'object') throw new BusError('EVENT_INVALID', '去重键需要事件对象');
  for (const key of ['source', 'id']) {
    if (typeof event[key] !== 'string' || event[key].trim() === '') {
      throw new BusError('EVENT_ATTRIBUTE_INVALID', `去重键缺少必填字符串属性 ${key}`);
    }
  }
  return `${event.source}\u0000${event.id}`;
}
