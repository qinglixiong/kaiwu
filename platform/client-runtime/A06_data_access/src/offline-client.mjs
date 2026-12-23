/** A06 数据访问层 · 离线队列客户端（S31）：本地持久化队列/缓存 + 冲突重放，统一同源 fetch。 */
import { TransportError } from './errors.mjs';

export class OfflineClient {
  constructor({ baseUrl = '', fetchImpl = globalThis.fetch, storage = null, headers = {}, credentials, now = () => Date.now() } = {}) {
    if (typeof fetchImpl !== 'function') throw new TypeError('需要 fetchImpl');
    if (credentials !== undefined && !['omit', 'same-origin', 'include'].includes(credentials)) {
      throw new TypeError('credentials 必须是 omit/same-origin/include');
    }
    this.baseUrl = String(baseUrl).replace(/\/+$/, '');
    this.fetchImpl = fetchImpl;
    this.storage = storage;
    this.headers = { ...headers };
    this.credentials = credentials;
    this.now = now;
    this.mem = new Map();
    this.seq = 0;
  }
  async read(key, fallback) {
    if (this.storage) {
      const raw = await this.storage.getItem(key);
      if (raw !== null && raw !== undefined) return JSON.parse(raw);
      return fallback;
    }
    return this.mem.has(key) ? structuredClone(this.mem.get(key)) : fallback;
  }
  async write(key, value) {
    if (this.storage) await this.storage.setItem(key, JSON.stringify(value));
    else this.mem.set(key, structuredClone(value));
  }
  async request(path, { method = 'GET', body } = {}) {
    const init = {
      method,
      headers: { 'content-type': 'application/json', ...this.headers },
      ...(this.credentials ? { credentials: this.credentials } : {}),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    };
    let res;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${path}`, init);
    } catch (cause) {
      throw new TransportError(`请求失败（离线/断网/CORS 或 DNS 异常）：${method} ${path}（${cause?.message ?? '网络异常'}）`, { cause });
    }
    const text = await res.text?.() ?? '';
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
    if (!res.ok) {
      const e = new Error(data.message ?? data.error ?? `请求失败：${res.status}`);
      e.status = res.status; e.code = data.code ?? 'REQUEST_FAILED'; e.data = data; throw e;
    }
    return data;
  }
  newIdempotencyKey() { return `offline-${this.now()}-${++this.seq}`; }
  async enqueue(change = {}) {
    const queue = await this.read('offline.queue', []);
    const item = {
      id: change.id ?? `q-${this.now()}-${++this.seq}`,
      resource: change.resource, op: change.op, recordId: change.recordId ?? change.id ?? null,
      payload: change.payload ?? {}, baseVersion: change.baseVersion ?? null,
      idempotencyKey: change.idempotencyKey ?? this.newIdempotencyKey(),
      createdAt: this.now(),
    };
    if (!queue.some((q) => q.idempotencyKey === item.idempotencyKey)) queue.push(item);
    await this.write('offline.queue', queue);
    return item;
  }
  async queue() { return this.read('offline.queue', []); }
  async removeFromQueue(keys) {
    const set = new Set(keys);
    const queue = (await this.read('offline.queue', [])).filter((q) => !set.has(q.idempotencyKey));
    await this.write('offline.queue', queue);
    return queue;
  }
  async flush({ tenant = 't1', extra = {} } = {}) {
    const queue = await this.queue();
    if (queue.length === 0) return { applied: [], results: [], conflicts: [], cursor: null };
    let out;
    try {
      out = await this.request('/data-ops/offline/push', { method: 'POST', body: { tenant, changes: queue, ...extra } });
    } catch (e) {
      await this.write('offline.lastError', { message: e.message, code: e.code, at: this.now() });
      throw e;
    }
    const okKeys = (out.results ?? []).filter((r) => r.status === 'ok').map((r) => r.idempotencyKey);
    await this.removeFromQueue(okKeys);
    const prevConf = await this.read('offline.conflicts', []);
    const merged = [...prevConf];
    for (const c of out.conflicts ?? []) if (!merged.some((x) => x.conflictId === c.conflictId)) merged.push({ ...c, resolved: false });
    await this.write('offline.conflicts', merged);
    await this.write('offline.cursor', out.cursor ?? this.now());
    await this.write('offline.lastError', null);
    return out;
  }
  async pull({ resource, since = 0, tenant = 't1', pageSize = 500 } = {}) {
    const qs = new URLSearchParams({ resource, since: String(since), tenant, pageSize: String(pageSize) });
    const out = await this.request(`/data-ops/offline/pull?${qs.toString()}`);
    await this.write(`offline.cache.${resource}`, out.rows ?? []);
    if (out.cursor !== undefined) await this.write('offline.cursor', out.cursor);
    return out;
  }
  async cache(resource) { return this.read(`offline.cache.${resource}`, []); }
  async conflicts() { return this.read('offline.conflicts', []); }
  async resolveConflict({ conflictId, strategy = 'server', payload = null, tenant = 't1' } = {}) {
    const out = await this.request('/data-ops/offline/conflicts/resolve', { method: 'POST', body: { tenant, conflictId, strategy, payload } });
    const list = await this.conflicts();
    await this.write('offline.conflicts', list.map((c) => c.conflictId === conflictId ? { ...c, resolved: true, strategy } : c));
    const key = list.find((c) => c.conflictId === conflictId)?.idempotencyKey;
    if (key) await this.removeFromQueue([key]);
    return out;
  }
}
export function createOfflineClient(options) { return new OfflineClient(options); }
