/**
 * F01 消息总线层 · 外发箱中继（outbound relay）
 * 读 E04 outbox-store 位点，逐条投递到注入的 deliver 目标（总线发布 / 外部发送器等两种交付形态通用）；
 * 幂等去重 + 指数退避重试 + 死信；relayOnce() 单批跑一轮，游标可恢复。
 * 契约锚：contracts/D08_port/contracts/consistency.md（Outbox 至少一次；消费端幂等；relay 进度可恢复）。
 *
 * 与 createOutboxRelay（bus → 总线）的分工：
 *  - createOutboxRelay 只负责把 outbox 事件投到本层总线；
 *  - 本模块面向外发交付：deliver 目标由装配根注入（消息总线发布、邮件/ webhook 发送器等），
 *    并在外发侧补齐重试退避、死信与幂等去重；适配器自身不藏业务规则。
 */
import { BusError, dedupeKeyOf } from './envelope.mjs';

const DEFAULT_BACKOFF = { initialMs: 100, maxMs: 2000, multiplier: 2 };

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 内存幂等键存储（默认；可替换为持久化实现）。 */
export function createMemoryDedupeStore() {
  const seen = new Set();
  return Object.freeze({
    has: (key) => seen.has(key),
    mark: (key) => { seen.add(key); },
  });
}

/** 内存死信存储（默认；可替换为持久化实现）。 */
export function createMemoryDeadLetterStore() {
  const entries = [];
  let seq = 0;
  return Object.freeze({
    add: (entry) => { entries.push({ id: ++seq, ...entry }); },
    list: () => structuredClone(entries),
  });
}

function assertBackoff(backoff) {
  if (!backoff || typeof backoff !== 'object') throw new BusError('BACKOFF_INVALID', 'backoff 必须是对象');
  const { initialMs, maxMs, multiplier } = backoff;
  if (!Number.isFinite(initialMs) || initialMs < 0) throw new BusError('BACKOFF_INVALID', 'backoff.initialMs 必须是非负数字');
  if (!Number.isFinite(maxMs) || maxMs < initialMs) throw new BusError('BACKOFF_INVALID', 'backoff.maxMs 必须 >= initialMs');
  if (!Number.isFinite(multiplier) || multiplier < 1) throw new BusError('BACKOFF_INVALID', 'backoff.multiplier 必须 >= 1');
  return backoff;
}

function backoffDelay(backoff, attempt) {
  const raw = backoff.initialMs * backoff.multiplier ** (attempt - 1);
  return Math.min(backoff.maxMs, raw);
}

function resolveKey(item) {
  const event = item.event;
  if (event && (event.source !== undefined || event.id !== undefined)) {
    try { return dedupeKeyOf(event); } catch { /* 信封不完整时退回到位点键 */ }
  }
  return `relay:${item.position}:${item.key ?? ''}`;
}

async function loadCursor(state, cursorStore, name) {
  if (cursorStore) {
    const stored = await cursorStore.load(name);
    state.since = Number.isInteger(stored) && stored >= 0 ? stored : 0;
  }
  state.loaded = true;
}

/** 投递单条消息：幂等去重 → 重试退避 → 死信；返回该行结果分类。 */
async function processRow(deps, item) {
  const key = resolveKey(item);
  if (await deps.dedupe.has(key)) return { kind: 'duplicate' };

  let attempts = 0;
  let lastError = null;
  let succeeded = false;

  while (attempts < deps.maxAttempts) {
    attempts += 1;
    try {
      await deps.deliver(item, { position: item.position, key });
      succeeded = true;
      break;
    } catch (err) {
      lastError = err;
      const retryable = err?.retryable === true;
      if (retryable && attempts < deps.maxAttempts) {
        await deps.sleepFn(backoffDelay(deps.backoff, attempts));
        continue;
      }
      break;
    }
  }

  if (succeeded) {
    await deps.dedupe.mark(key);
    return { kind: 'delivered' };
  }

  await deps.deadLetter.add({
    position: item.position,
    event: item.event,
    key: item.key,
    attempts,
    deadAt: deps.now(),
    error: {
      code: lastError?.code ?? 'DELIVERY_FAILED',
      message: lastError?.message ?? String(lastError),
      retryable: lastError?.retryable === true,
    },
  });
  return { kind: 'dead' };
}

async function runOnce(deps, state) {
  if (!state.loaded) await loadCursor(state, deps.cursorStore, deps.name);
  const page = await deps.outbox.read({ since: state.since, limit: deps.batchSize, topic: deps.topic });
  const messages = Array.isArray(page?.messages) ? page.messages : [];
  const head = Number.isInteger(page?.head) ? page.head : null;

  let previous = null;
  for (const item of messages) {
    if (!item || !Number.isInteger(item.position) || item.position <= previous) {
      throw new BusError('OUTBOX_ORDER_INVALID', `outbox 消息 position 必须严格升序：${String(item?.position)}`);
    }
    previous = item.position;
  }

  const result = { delivered: 0, duplicates: 0, dead: 0, cursor: state.since, head, messages: messages.length };
  for (const item of messages) {
    const row = await processRow(deps, item);
    if (row.kind === 'delivered') result.delivered += 1;
    else if (row.kind === 'duplicate') result.duplicates += 1;
    else result.dead += 1;
    state.since = item.position;
  }

  if (deps.cursorStore) await deps.cursorStore.save(deps.name, state.since);
  result.cursor = state.since;
  return result;
}

/**
 * @param {{
 *   outbox: { read: (opts: { since: number, limit: number, topic?: string }) => Promise<{ messages: Array<{ position: number, event: object, key?: string }>, head?: number }> },
 *   deliver: (item: { position: number, event: object, key?: string }, ctx: { position: number, key: string }) => Promise<void>,
 *   name?: string,
 *   cursorStore?: { load: (name: string) => Promise<number>, save: (name: string, cursor: number) => Promise<void> },
 *   dedupeStore?: { has: (key: string) => Promise<boolean>|boolean, mark: (key: string) => Promise<void>|void },
 *   deadLetterStore?: { add: (entry: object) => Promise<void>|void, list: () => Promise<Array>|Array },
 *   batchSize?: number,
 *   maxAttempts?: number,
 *   backoff?: { initialMs: number, maxMs: number, multiplier: number },
 *   topic?: string,
 *   now?: () => number,
 *   sleep?: (ms: number) => Promise<void>,
 * }} options
 */
export function createOutboundRelay({
  outbox,
  deliver,
  name = 'outbound',
  cursorStore,
  dedupeStore,
  deadLetterStore,
  batchSize = 100,
  maxAttempts = 3,
  backoff = DEFAULT_BACKOFF,
  topic,
  now = Date.now,
  sleep,
} = {}) {
  if (!outbox || typeof outbox.read !== 'function') throw new BusError('OUTBOX_INVALID', 'outbox 必须提供 read({ since, limit, topic })');
  if (typeof deliver !== 'function') throw new BusError('RELAY_CONFIG_INVALID', 'deliver 必须是投递函数');
  if (!Number.isInteger(batchSize) || batchSize < 1) throw new BusError('BATCH_SIZE_INVALID', `batchSize 必须是正整数：${String(batchSize)}`);
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) throw new BusError('MAX_ATTEMPTS_INVALID', `maxAttempts 必须是 >=1 整数：${String(maxAttempts)}`);
  assertBackoff(backoff);
  if (topic !== undefined && (typeof topic !== 'string' || topic.trim() === '')) throw new BusError('TOPIC_INVALID', 'topic 必须是非空字符串');
  if (typeof now !== 'function') throw new BusError('NOW_INVALID', 'now 必须是函数');
  if (sleep !== undefined && typeof sleep !== 'function') throw new BusError('RELAY_CONFIG_INVALID', 'sleep 必须是函数');

  const deps = {
    outbox,
    deliver,
    name,
    cursorStore,
    dedupe: dedupeStore ?? createMemoryDedupeStore(),
    deadLetter: deadLetterStore ?? createMemoryDeadLetterStore(),
    batchSize,
    maxAttempts,
    backoff,
    topic,
    now,
    sleepFn: sleep ?? defaultSleep,
  };
  const state = { since: 0, loaded: false };

  async function relayOnce() {
    return runOnce(deps, state);
  }

  async function listDeadLetters() {
    return deps.deadLetter.list();
  }

  return Object.freeze({
    name,
    relayOnce,
    listDeadLetters,
    get cursor() { return state.since; },
  });
}
