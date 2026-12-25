/**
 * E04 持久化引擎层 · HTTP 远端适配器（B07 remote-wire：REST + 查询端点）
 *
 * 层内标准：governance/J02_docs/层内结构/E04_持久化引擎层层内结构标准.md
 * 契约：contracts/B07_contract/contracts/remote-wire.md（只读）
 * 迁移源：foundation/backends/remote/data.ts
 *
 * 能力：get/list/select/selectGrouped/selectKeys/aggregate/save/remove；
 * 错误响应形状 { error } 的文案原样抛出；HTTP 409 → ConflictError（status=409）。
 * 版本比较写：SaveOptions.expectVersion 通过 HTTP 标准条件请求头 `If-Match: <version>` 透传
 * （RFC 9110 §13.1.1；B07 wire 的增量提案，服务端未支持时忽略该头、保持旧语义——见层内标准「未尽项」）。
 * 不实现 transaction（HTTP 无跨请求事务，调用方判空）。
 */
import { ConflictError } from '#d06';

async function readError(res, fallback) {
  try {
    const data = await res.json();
    if (data && typeof data.error === 'string' && data.error) return { message: data.error, data };
  } catch { /* 非 JSON 错误体按状态码报错 */ }
  return { message: fallback, data: null };
}

/**
 * @param {{ baseUrl: string, resource: string, fetchImpl?: typeof fetch }} options
 */
function listQueryString(query = {}) {
  const qs = new URLSearchParams();
  if (query.limit != null) qs.set('limit', String(query.limit));
  if (query.offset != null) qs.set('offset', String(query.offset));
  if (query.cursor != null) qs.set('cursor', query.cursor);
  if (query.orderBy) {
    qs.set('orderBy', query.orderBy.field);
    qs.set('direction', query.orderBy.direction);
  }
  if (query.where) qs.set('where', JSON.stringify(query.where));
  return qs.toString();
}

async function saveRemoteEntity({ http, url, readError, entity, saveOptions = {} }) {
  if (!entity || typeof entity !== 'object' || typeof entity.id !== 'string' || !entity.id.trim()) {
    throw new TypeError('实体必须带非空字符串 id');
  }
  const headers = { 'content-type': 'application/json' };
  const expectVersion = saveOptions?.expectVersion;
  if (expectVersion !== undefined) {
    if (!Number.isInteger(expectVersion) || expectVersion < 1) throw new ConflictError(`期望版本不合法：${String(expectVersion)}`, expectVersion, null);
    headers['if-match'] = String(expectVersion);
  }
  const target = url(entity.id);
  const res = await http(target, { method: 'PUT', headers, body: JSON.stringify(entity) });
  if (res.status === 409) {
    const { message, data } = await readError(res, `PUT ${target} -> 409`);
    throw new ConflictError(message, expectVersion ?? null, data && data.version !== undefined ? data.version : null);
  }
  if (!res.ok) {
    const { message } = await readError(res, `PUT ${target} -> ${res.status}`);
    throw new Error(message);
  }
}

/**
 * @param {{ baseUrl: string, resource: string, fetchImpl?: typeof fetch }} options
 */
export function createHttpDataSource({ baseUrl, resource, fetchImpl } = {}) {
  if (typeof baseUrl !== 'string' || !baseUrl) throw new TypeError('createHttpDataSource 需要 baseUrl');
  if (typeof resource !== 'string' || !resource) throw new TypeError('createHttpDataSource 需要 resource');
  const cleanBase = baseUrl.replace(/\/$/, '');
  const base = `${cleanBase}/${resource}`;
  const http = (...args) => {
    const fn = fetchImpl ?? globalThis.fetch;
    if (typeof fn !== 'function') throw new Error('当前环境没有 fetch，请注入 fetchImpl');
    return fn(...args);
  };
  const url = (id) => (id === undefined ? base : `${base}/${encodeURIComponent(id)}`);

  async function postQuery(path, body) {
    const target = `${base}/${path}`;
    const res = await http(target, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    });
    if (!res.ok) {
      const { message } = await readError(res, `POST ${target} -> ${res.status}`);
      throw new Error(message);
    }
    return res.json();
  }

  return Object.freeze({
    async get(id) {
      const res = await http(url(id));
      if (res.status === 404) return null;
      if (!res.ok) {
        const { message } = await readError(res, `GET ${url(id)} -> ${res.status}`);
        throw new Error(message);
      }
      return res.json();
    },

    async list(query = {}) {
      const qs = listQueryString(query);
      const target = qs ? `${base}?${qs}` : base;
      const res = await http(target);
      if (!res.ok) {
        const { message } = await readError(res, `GET ${target} -> ${res.status}`);
        throw new Error(message);
      }
      return res.json();
    },

    async select(spec = {}) {
      return postQuery('query', spec);
    },

    async selectGrouped(spec) {
      return postQuery('grouped', spec);
    },

    async selectKeys(spec = {}) {
      return postQuery('keys', spec);
    },

    async aggregate(spec) {
      return postQuery('aggregate', spec);
    },

    async save(entity, saveOptions = {}) {
      await saveRemoteEntity({ http, url, readError, entity, saveOptions });
    },

    async remove(id) {
      const target = url(id);
      const res = await http(target, { method: 'DELETE' });
      if (!res.ok) {
        const { message } = await readError(res, `DELETE ${target} -> ${res.status}`);
        throw new Error(message);
      }
    },
  });
}
