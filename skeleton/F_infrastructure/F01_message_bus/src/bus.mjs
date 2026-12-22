/**
 * F01 消息总线层 · 内存 Pub/Sub 总线 + Outbox relay + 幂等消费
 * 层内标准：J_governance/J02_docs/层内结构/F01_消息与事件总线层层内结构标准.md
 * 契约锚：D_domain/D08_port/contracts/consistency.md（Outbox 投递至少一次；消费端必须幂等；按 streamId 键控顺序；relay 进度可恢复）。
 *
 * 语义（对标 Kafka consumer group + offset commit）：
 *  - 每个 topic 是追加日志，消息带 1 起 offset；同一 key（如 streamId）落在同一 key 序列中，顺序保持为发布顺序；
 *  - 消费组各自维护已提交 offset：poll 读取未提交的消息；ack 才提交；handler 失败不提交 → 下次重投（至少一次）；
 *  - relay 从 outbox 读取（since 游标）→ 投递到总线 → 批成功后保存游标；崩溃重放会产生重复投递，由消费端幂等键兜底。
 */
import { BusError, assertEvent, createEvent, dedupeKeyOf } from './envelope.mjs';

const TOPIC = /^[A-Za-z0-9_.-]+$/;

function assertTopic(topic) {
  if (typeof topic !== 'string' || !TOPIC.test(topic)) {
    throw new BusError('TOPIC_INVALID', `topic 不合法：${String(topic)}（字母/数字/下划线/点/连字符）`);
  }
  return topic;
}

/**
 * 创建内存消息总线。
 * @param {{ now?: () => number }} deps
 */

function publishToBus({ topics, now }, topic, rawEvent, { key } = {}) {
  assertTopic(topic);
  // 缺 specversion/time 时按 CloudEvents 1.0 补齐（构造错误仍按 BusError 抛出）
  const event = rawEvent && typeof rawEvent === 'object' && rawEvent.specversion === undefined
    ? createEvent(rawEvent, { now })
    : assertEvent(rawEvent);
  if (key !== undefined && (typeof key !== 'string' || key.trim() === '')) {
    throw new BusError('KEY_INVALID', `分区键 key 必须是非空字符串：${String(key)}`);
  }
  let log = topics.get(topic);
  if (!log) { log = []; topics.set(topic, log); }
  const partitionKey = key ?? event.subject ?? event.id;
  const message = Object.freeze({
    topic,
    offset: log.length + 1,
    key: partitionKey,
    event: structuredClone(event),
    publishedAt: now(),
  });
  log.push(message);
  return { topic, offset: message.offset, key: partitionKey, event: structuredClone(event) };
}

function createSubscription({ topicLog, state, topic, group }) {
  let position = state.committedOffset;

  function poll({ max = 100 } = {}) {
    if (!Number.isInteger(max) || max < 1) throw new BusError('MAX_INVALID', `max 必须是正整数：${String(max)}`);
    const log = topicLog(topic);
    const pending = log.slice(position, position + max).map((m) => Object.freeze(structuredClone(m)));
    return { messages: pending, committedOffset: state.committedOffset, position };
  }

  /** ack(message | offset)：提交到该消息/偏移（只能前进不能倒退）。 */
  function ack(target) {
    const offset = typeof target === 'number' ? target : target?.offset;
    if (!Number.isInteger(offset) || offset < 0) throw new BusError('ACK_INVALID', `ack 需要消息对象或非负整数 offset：${String(offset)}`);
    const log = topicLog(topic);
    if (offset > log.length) throw new BusError('ACK_INVALID', `ack offset ${offset} 超过日志末位 ${log.length}`);
    if (offset > state.committedOffset) {
      state.committedOffset = offset;
      if (position < offset) position = offset;
    }
    return { committedOffset: state.committedOffset };
  }

  /**
   * 消费循环：顺序调用 handler(message)；整批成功才 ack 末条（默认提交）。
   * handler 抛错时：默认不提交（next poll 重投该批），可选 autoCommit=false 由调用方自己 ack。
   */
  async function consume({ max = 100, maxBatches = Infinity, handler, autoCommit = true } = {}) {
    if (typeof handler !== 'function') throw new BusError('HANDLER_INVALID', 'consume 需要 handler 函数');
    let handled = 0;
    let batches = 0;
    while (batches < maxBatches) {
      const { messages } = poll({ max });
      if (messages.length === 0) break;
      for (const message of messages) {
        await handler(message);
        handled += 1;
      }
      batches += 1;
      if (autoCommit) ack(messages[messages.length - 1].offset);
      if (messages.length < max) break;
    }
    return { handled, batches, committedOffset: state.committedOffset };
  }

  return { poll, ack, consume };
}

export function createMemoryBus({ now = Date.now } = {}) {
  if (typeof now !== 'function') throw new BusError('NOW_INVALID', 'now 必须是返回毫秒数的函数');
  const topics = new Map(); // topic → message[]
  const groups = new Map(); // `${topic}\u0000${group}` → { committedOffset, cursor }

  function topicLog(topic) {
    let log = topics.get(topic);
    if (!log) {
      log = [];
      topics.set(topic, log);
    }
    return log;
  }

  const publish = (topic, rawEvent, opts) => publishToBus({ topics, now }, topic, rawEvent, opts);

  function publishMany(topic, items) {
    if (!Array.isArray(items)) throw new BusError('MESSAGES_INVALID', 'publishMany 需要数组');
    return items.map((item) => {
      if (item && typeof item === 'object' && 'event' in item) {
        return publish(topic, item.event, { key: item.key });
      }
      return publish(topic, item);
    });
  }

  function groupState(topic, group) {
    const id = `${topic}\u0000${group}`;
    let state = groups.get(id);
    if (!state) {
      state = { committedOffset: 0 };
      groups.set(id, state);
    }
    return state;
  }

  /**
   * 创建消费者：每次 poll 返回已提交 offset 之后的消息（不超过 max 条）。
   * ack 才提交；未 ack 的消息下次 poll 会重投（至少一次）。
   */
  function subscribe(topic, { group = 'default', from = 'earliest' } = {}) {
    assertTopic(topic);
    if (typeof group !== 'string' || !group.trim()) throw new BusError('GROUP_INVALID', '消费组名必须是非空字符串');
    const state = groupState(topic, group);
    if (state.committedOffset === 0 && from === 'latest') {
      state.committedOffset = topicLog(topic).length;
    } else if (typeof from === 'number') {
      if (!Number.isInteger(from) || from < 0) throw new BusError('FROM_INVALID', `from 偏移必须是非负整数：${String(from)}`);
      state.committedOffset = from;
    } else if (from !== 'earliest' && from !== 'latest') {
      throw new BusError('FROM_INVALID', `from 只支持 earliest/latest/非负整数：${String(from)}`);
    }
    const { poll, ack, consume } = createSubscription({ topicLog, state, topic, group });

    return Object.freeze({ topic, group, poll, ack, consume });
  }

  function stats() {
    const out = {};
    for (const [topic, log] of topics) out[topic] = { messages: log.length };
    return out;
  }

  return Object.freeze({ publish, publishMany, subscribe, stats });
}

/**
 * 幂等消费包装：同一 (source,id) 只处理一次；去重存储可替换（默认内存 Set，接口 { has, mark }）。
 */
export function createIdempotentConsumer({ store } = {}) {
  const seen = store ?? (() => {
    const set = new Set();
    return {
      has: (k) => set.has(k),
      mark: async (k) => { set.add(k); },
    };
  })();
  return async function handleIdempotent(event, handler) {
    if (typeof handler !== 'function') throw new BusError('HANDLER_INVALID', '幂等消费需要 handler 函数');
    const key = dedupeKeyOf(event);
    if (await seen.has(key)) return { status: 'duplicate', key };
    const result = await handler(event);
    await seen.mark(key);
    return { status: 'processed', key, result };
  };
}

/** 内存游标存储（relay 进度）。 */
export function createMemoryCursorStore() {
  const map = new Map();
  return Object.freeze({
    async load(name) { return map.has(name) ? map.get(name) : 0; },
    async save(name, cursor) {
      if (!Number.isInteger(cursor) || cursor < 0) throw new BusError('CURSOR_INVALID', `游标必须是非负整数：${String(cursor)}`);
      map.set(name, cursor);
    },
  });
}

/**
 * Outbox relay：读 outbox 未投递消息 → 投到总线 → 批成功后前移游标（至少一次；崩溃重放靠消费端幂等）。
 * outbox 形状：{ read({ since, limit }) → { messages: [{ position, event, key? }], head? } }
 * @param {{
 *   outbox: { read: (opts: { since: number, limit: number }) => object | Promise<object> },
 *   bus: ReturnType<typeof createMemoryBus>,
 *   topic: string,
 *   name?: string,
 *   cursorStore?: object,
 *   batchSize?: number,
 *   maxBatches?: number,
 *   now?: () => number,
 * }} options
 */
export function createOutboxRelay({
  outbox,
  bus,
  topic,
  name = topic,
  cursorStore,
  batchSize = 100,
  maxBatches = Infinity,
  now = Date.now,
} = {}) {
  if (!outbox || typeof outbox.read !== 'function') throw new BusError('OUTBOX_INVALID', 'outbox 必须提供 read({ since, limit })');
  if (!bus || typeof bus.publish !== 'function') throw new BusError('BUS_INVALID', 'relay 需要消息总线 publish');
  assertTopic(topic);
  if (!Number.isInteger(batchSize) || batchSize < 1) throw new BusError('BATCH_SIZE_INVALID', `batchSize 必须是正整数：${String(batchSize)}`);

  let since = 0;
  let loaded = false;

  async function run({ max = maxBatches } = {}) {
    if (!loaded) {
      if (cursorStore) {
        const stored = await cursorStore.load(name);
        since = Number.isInteger(stored) && stored >= 0 ? stored : 0;
      }
      loaded = true;
    }
    let published = 0;
    let batches = 0;
    let head = null;
    while (batches < max) {
      const page = await outbox.read({ since, limit: batchSize });
      const messages = Array.isArray(page?.messages) ? page.messages : [];
      if (page && Number.isInteger(page.head)) head = page.head;
      if (messages.length === 0) break;
      let previous = null;
      for (const item of messages) {
        if (!item || !Number.isInteger(item.position) || item.position <= previous) {
          throw new BusError('OUTBOX_ORDER_INVALID', `outbox 消息 position 必须严格升序：${String(item?.position)}`);
        }
        previous = item.position;
      }
      for (const item of messages) {
        const event = item.event && item.event.specversion ? assertEvent(item.event) : createEvent(item.event, { now });
        bus.publish(topic, event, { key: item.key ?? event.subject ?? event.id });
        published += 1;
        since = item.position;
      }
      batches += 1;
      if (cursorStore) await cursorStore.save(name, since);
      if (messages.length < batchSize) break;
    }
    return { published, batches, cursor: since, head };
  }

  return Object.freeze({ topic, run, get cursor() { return since; } });
}
