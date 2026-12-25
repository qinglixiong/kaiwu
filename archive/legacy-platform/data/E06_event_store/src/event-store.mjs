/**
 * E06 事件存储层 · 内存事件存储（EventStoreDB 语义：只追加、流修订号、全局位点、乐观并发）
 * 层内标准：governance/J02_docs/层内结构/E06_事件存储层层内结构标准.md
 * 契约锚：contracts/D08_port/contracts/consistency.md（事件流是唯一真源）
 *
 * 语义要点：
 *  - 事件只追加不修改；每条存储事件 = { id, streamId, revision, globalPosition, type, data, metadata, recordedAt }；
 *  - revision 是流内 0 起修订号（首条 0）；globalPosition 是全局 1 起位点（跨流唯一递增）；
 *  - expectedRevision：ANY(-2) 不检查 / NO_STREAM(-1) 要求流不存在 / STREAM_EXISTS(-4) 要求流已存在 / 非负整数要求等于当前末修订号；
 *  - 一批 append 原子：先全部校验（形状/重复 id/期望修订），任何不满足一条都不写入；
 *  - 默认事件 id 用 `${streamId}#${revision}` 确定性派生（不依赖随机数）；调用方可传入幂等 id。
 */

export const EXPECTED_ANY = -2;
export const EXPECTED_NO_STREAM = -1;
export const EXPECTED_STREAM_EXISTS = -4;
export const NO_STREAM_REVISION = -1;

export class EventStoreError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'EventStoreError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

export class WrongExpectedRevisionError extends EventStoreError {
  constructor(streamId, expectedRevision, actualRevision) {
    super(
      'WRONG_EXPECTED_REVISION',
      `流 ${streamId} 期望修订 ${expectedRevision}，实际 ${actualRevision}`,
      { streamId, expectedRevision, actualRevision },
    );
    this.name = 'WrongExpectedRevisionError';
  }
}

function assertStreamId(streamId) {
  if (typeof streamId !== 'string' || streamId.trim() === '') {
    throw new EventStoreError('STREAM_ID_INVALID', `streamId 必须是非空字符串：${String(streamId)}`);
  }
  return streamId;
}

function normalizeInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new EventStoreError('EVENT_INVALID', '待追加事件必须是对象');
  }
  if (typeof input.type !== 'string' || input.type.trim() === '') {
    throw new EventStoreError('EVENT_TYPE_INVALID', `事件 type 必须是非空字符串：${String(input.type)}`);
  }
  if (input.id !== undefined && (typeof input.id !== 'string' || input.id.trim() === '')) {
    throw new EventStoreError('EVENT_ID_INVALID', `事件 id 传入时必须是非空字符串：${String(input.id)}`);
  }
  return {
    ...(input.id !== undefined ? { id: input.id } : {}),
    type: input.type,
    data: input.data === undefined ? null : structuredClone(input.data),
    metadata: input.metadata === undefined ? null : structuredClone(input.metadata),
  };
}

const cloneEvent = (e) => Object.freeze(structuredClone(e));

function checkExpected(streamId, expectedRevision, actualRevision) {
  if (expectedRevision === undefined || expectedRevision === EXPECTED_ANY) return;
  if (expectedRevision === EXPECTED_NO_STREAM) {
    if (actualRevision !== NO_STREAM_REVISION) throw new WrongExpectedRevisionError(streamId, expectedRevision, actualRevision);
    return;
  }
  if (expectedRevision === EXPECTED_STREAM_EXISTS) {
    if (actualRevision === NO_STREAM_REVISION) throw new WrongExpectedRevisionError(streamId, expectedRevision, actualRevision);
    return;
  }
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0) {
    throw new EventStoreError('EXPECTED_REVISION_INVALID', `expectedRevision 不合法：${String(expectedRevision)}`);
  }
  if (actualRevision !== expectedRevision) throw new WrongExpectedRevisionError(streamId, expectedRevision, actualRevision);
}

/**
 * 创建内存事件存储。
 * @param {{ now?: () => number }} deps
 */
function appendImpl(__ctx, streamId, inputs, { expectedRevision = EXPECTED_ANY } = {}) {
  const { now, streams, eventIds, append } = __ctx;

    assertStreamId(streamId);
    if (!Array.isArray(inputs) || inputs.length === 0) {
      throw new EventStoreError('EVENTS_REQUIRED', 'append 需要非空事件数组');
    }
    const list = streams.get(streamId) ?? [];
    const actualRevision = list.length ? list[list.length - 1].revision : NO_STREAM_REVISION;
    checkExpected(streamId, expectedRevision, actualRevision);

    const normalized = inputs.map(normalizeInput);
    const batchIds = new Set();
    for (const item of normalized) {
      if (item.id !== undefined) {
        if (batchIds.has(item.id) || eventIds.has(item.id)) {
          throw new EventStoreError('DUPLICATE_EVENT_ID', `事件 id 重复：${item.id}`, { id: item.id });
        }
        batchIds.add(item.id);
      }
    }

    const recordedAt = now();
    let revision = actualRevision;
    let position = __ctx.globalHead;
    const stored = normalized.map((item) => {
      revision += 1;
      position += 1;
      const event = Object.freeze({
        id: item.id ?? `${streamId}#${revision}`,
        streamId,
        revision,
        globalPosition: position,
        type: item.type,
        data: item.data === null ? null : structuredClone(item.data),
        metadata: item.metadata === null ? null : structuredClone(item.metadata),
        recordedAt,
      });
      return event;
    });
    // 已校验重复：再兜底检查默认派生 id 不与既有冲突（正常不会发生，除非调用方混用了两种命名）
    for (const event of stored) {
      if (eventIds.has(event.id)) {
        throw new EventStoreError('DUPLICATE_EVENT_ID', `事件 id 重复：${event.id}`, { id: event.id });
      }
    }

    if (!streams.has(streamId)) streams.set(streamId, list);
    for (const event of stored) {
      list.push(event);
      eventIds.add(event.id);
    }
    __ctx.globalHead = position;
    return {
      streamId,
      fromRevision: actualRevision === NO_STREAM_REVISION ? 0 : actualRevision + 1,
      nextRevision: revision,
      positions: stored.map((e) => e.globalPosition),
      events: stored.map(cloneEvent),
    };

}

function getRevisionImpl(__ctx, streamId) {
  const { streams } = __ctx;

    assertStreamId(streamId);
    const list = streams.get(streamId);
    return list && list.length ? list[list.length - 1].revision : NO_STREAM_REVISION;

}

function streamExistsImpl(__ctx, streamId) {
  const { getRevision } = __ctx;

    return getRevision(streamId) !== NO_STREAM_REVISION;

}

function readStreamImpl(__ctx, streamId, { fromRevision, count = Infinity, direction = 'forward' } = {}) {
  const { streams } = __ctx;

    assertStreamId(streamId);
    const list = streams.get(streamId) ?? [];
    const last = list.length ? list[list.length - 1].revision : NO_STREAM_REVISION;
    if (!['forward', 'backward'].includes(direction)) {
      throw new EventStoreError('DIRECTION_INVALID', `direction 只支持 forward/backward：${String(direction)}`);
    }
    let picked;
    if (direction === 'forward') {
      const start = fromRevision ?? 0;
      picked = list.filter((e) => e.revision >= start);
    } else {
      const start = fromRevision ?? last;
      picked = list.filter((e) => e.revision <= start).reverse();
    }
    const limited = Number.isFinite(count) ? picked.slice(0, Math.max(0, count)) : picked;
    return { streamId, revision: last, events: limited.map(cloneEvent) };

}

function readAllImpl(__ctx, { from = 0, limit = Infinity, direction = 'forward' } = {}) {
  const { streams } = __ctx;

    if (!Number.isInteger(from) || from < 0) {
      throw new EventStoreError('FROM_INVALID', `from 必须是 >=0 的整数：${String(from)}`);
    }
    if (!['forward', 'backward'].includes(direction)) {
      throw new EventStoreError('DIRECTION_INVALID', `direction 只支持 forward/backward：${String(direction)}`);
    }
    const all = [];
    const streamIds = [...streams.keys()].sort();
    for (const id of streamIds) all.push(...streams.get(id));
    all.sort((a, b) => a.globalPosition - b.globalPosition);
    let picked;
    if (direction === 'forward') {
      picked = all.filter((e) => e.globalPosition > from);
    } else {
      const start = from === 0 ? __ctx.globalHead : from;
      picked = all.filter((e) => e.globalPosition <= start).reverse();
    }
    const limited = Number.isFinite(limit) ? picked.slice(0, Math.max(0, limit)) : picked;
    const events = limited.map(cloneEvent);
    const nextFrom = direction === 'forward'
      ? (events.length ? events[events.length - 1].globalPosition : from)
      : (events.length ? events[events.length - 1].globalPosition - 1 : 0);
    return { events, head: __ctx.globalHead, nextFrom };

}

function statsImpl(__ctx) {
  const { streams } = __ctx;

    let count = 0;
    for (const list of streams.values()) count += list.length;
    return { streams: streams.size, events: count, head: __ctx.globalHead };

}

export function createMemoryEventStore({ now = Date.now } = {}) {
  const __ctx = {};
  if (typeof now !== 'function') throw new EventStoreError('NOW_INVALID', 'now 必须是返回毫秒数的函数');
  const streams = new Map(); // streamId → stored events[]
  const eventIds = new Set();
  let globalHead = 0;

  const append = (...args) => appendImpl(__ctx, ...args);

  const getRevision = (...args) => getRevisionImpl(__ctx, ...args);

  const streamExists = (...args) => streamExistsImpl(__ctx, ...args);

  const readStream = (...args) => readStreamImpl(__ctx, ...args);

  const readAll = (...args) => readAllImpl(__ctx, ...args);

  const stats = (...args) => statsImpl(__ctx, ...args);

  Object.assign(__ctx, { now, streams, eventIds, globalHead, append, getRevision, streamExists, readStream, readAll, stats });
  return Object.freeze({ append, readStream, readAll, getRevision, streamExists, stats });
}
