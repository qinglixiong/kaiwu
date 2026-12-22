/**
 * E04 持久化引擎层 · Transactional Outbox 存储适配（S29）
 * 只负责把 outbox 行持久化到已注册 DataSource（便于与业务行同事务提交/回滚），
 * 中继、游标、至少一次投递与幂等消费归 F01。
 * 行形状：{ id, position, topic, key, event, createdAt }；position 全局严格递增（1 起）。
 */
export function createOutboxStore({ source, ids, now = Date.now, defaultTopic = 'domain-events' } = {}) {
  if (!source || typeof source.get !== 'function' || typeof source.list !== 'function' || typeof source.save !== 'function') {
    throw new TypeError('createOutboxStore 需要 DataSource（get/list/save）');
  }
  if (!ids || typeof ids.newId !== 'function') throw new TypeError('createOutboxStore 需要 ids.newId');
  if (typeof now !== 'function') throw new TypeError('createOutboxStore now 必须是函数');
  if (typeof defaultTopic !== 'string' || !/^[A-Za-z0-9_.-]+$/.test(defaultTopic)) throw new TypeError('defaultTopic 不合法');

  async function allRows() {
    const result = await source.list({});
    return Array.isArray(result?.rows) ? result.rows : [];
  }

  async function nextPosition() {
    const rows = await allRows();
    return rows.reduce((max, r) => (Number.isInteger(r.position) && r.position > max ? r.position : max), 0) + 1;
  }

  async function append({ topic = defaultTopic, event, key, position } = {}) {
    if (!event || typeof event !== 'object' || Array.isArray(event)) throw new TypeError('outbox.append 需要事件对象');
    if (typeof topic !== 'string' || !/^[A-Za-z0-9_.-]+$/.test(topic)) throw new TypeError('outbox topic 不合法');
    if (position !== undefined && (!Number.isInteger(position) || position < 1)) throw new TypeError('outbox position 必须是正整数');
    const pos = position ?? await nextPosition();
    const row = {
      id: typeof event.id === 'string' && event.id ? `ob:${event.id}` : ids.newId(),
      position: pos,
      topic,
      key: key ?? event.subject ?? event.id ?? String(pos),
      event: structuredClone(event),
      createdAt: now(),
    };
    await source.save(row);
    return structuredClone(row);
  }

  async function read({ since = 0, limit = 100, topic } = {}) {
    if (!Number.isInteger(since) || since < 0) throw new TypeError('outbox.read since 必须是非负整数');
    if (!Number.isInteger(limit) || limit < 1) throw new TypeError('outbox.read limit 必须是正整数');
    const rows = await allRows();
    const head = rows.reduce((max, r) => (Number.isInteger(r.position) && r.position > max ? r.position : max), 0);
    const messages = rows
      .filter((r) => r.position > since && (topic === undefined || r.topic === topic))
      .sort((a, b) => a.position - b.position)
      .slice(0, limit)
      .map((r) => ({ position: r.position, event: structuredClone(r.event), key: r.key }));
    return { messages, head };
  }

  async function list({ topic } = {}) {
    const rows = await allRows();
    return rows
      .filter((r) => topic === undefined || r.topic === topic)
      .sort((a, b) => a.position - b.position)
      .map((r) => structuredClone(r));
  }

  return Object.freeze({ source, append, read, list, defaultTopic });
}
