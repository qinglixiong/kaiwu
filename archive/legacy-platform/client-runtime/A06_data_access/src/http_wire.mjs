// A06 端侧数据访问层 · B07 remote-wire 低层客户端（只认路由与 JSON 形状，不认存储）
// 契约唯一源：contracts/B07_contract/contracts/remote-wire.md（冻结，只读）
// 路由：GET/PUT/DELETE /:resource[/:id]；POST /:resource/{query,grouped,keys,aggregate}；错误响应 { error } 原样抛出。
import { TransportError } from './errors.mjs';

export function buildResourceUrl(baseUrl, resource, { id, endpoint } = {}) {
  const cleanBase = String(baseUrl ?? '').replace(/\/+$/, '');
  const cleanResource = String(resource ?? '').replace(/^\/+|\/+$/g, '');
  let url = `${cleanBase}/${cleanResource}`;
  if (endpoint) url += `/${endpoint}`;
  if (id != null && id !== '') url += `/${encodeURIComponent(String(id))}`;
  return url;
}

/** 稳定序列化：同一查询参数不同键顺序得到同一缓存键 */
export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

async function readBody(res) {
  let text = '';
  try {
    if (typeof res.text === 'function') text = await res.text();
    else if (typeof res.json === 'function') return await res.json();
  } catch { /* 空响应体 */ }
  if (!text) return undefined;
  try { return JSON.parse(text); } catch { return { error: text }; }
}

const CREDENTIAL_MODES = ['omit', 'same-origin', 'include'];

function assertCredentials(mode) {
  if (mode === undefined) return undefined;
  if (!CREDENTIAL_MODES.includes(mode)) {
    throw new TypeError(`credentials 必须是 ${CREDENTIAL_MODES.join('/')}`);
  }
  return mode;
}

/**
 * 解析鉴权头。支持：
 *  - `{ mode: 'bearer', token }`：token 为字符串或 () => 字符串/Promise；
 *  - `() => headers`：异步取头函数；
 *  - 静态 headers 对象。
 */
async function resolveAuthHeaders(auth) {
  if (!auth) return {};
  if (typeof auth === 'function') {
    const headers = await auth();
    return headers ?? {};
  }
  if (typeof auth === 'object' && auth !== null) {
    if (auth.mode === 'bearer') {
      const token = typeof auth.token === 'function' ? await auth.token() : auth.token;
      if (typeof token !== 'string' || token === '') throw new TypeError('bearer token 必须是非空字符串');
      return { Authorization: `Bearer ${token}` };
    }
    const { mode, token, ...staticHeaders } = auth;
    return staticHeaders;
  }
  throw new TypeError('auth 配置非法：支持 bearer 对象、headers 函数或静态 headers 对象');
}

/**
 * 发一次 wire 请求；非 2xx 抛出 Error（优先用响应里的 `{ error }` 文案）。
 * 离线/断网/CORS 拦截等 fetch 拒绝归一为 TransportError（cause 保留原始错误）。
 * @returns {Promise<unknown>} 解析后的 JSON
 */
export function wireRequest({ baseUrl, resource, fetchImpl, now, auth, credentials, headers: staticHeaders } = {}) {
  if (typeof baseUrl !== 'string' || !baseUrl) throw new TypeError('baseUrl 必须是非空字符串');
  if (typeof resource !== 'string' || !resource) throw new TypeError('resource 必须是非空字符串');
  if (fetchImpl != null && typeof fetchImpl !== 'function') throw new TypeError('fetchImpl 必须是函数');
  const doFetch = fetchImpl ?? globalThis.fetch;
  if (typeof doFetch !== 'function') throw new Error('当前环境没有 fetch，请注入 fetchImpl');
  const credentialsMode = assertCredentials(credentials);

  async function send(method, url, { body, headers: reqHeaders } = {}) {
    const authHeaders = await resolveAuthHeaders(auth);
    const headers = { ...(staticHeaders ?? {}), ...authHeaders, ...(reqHeaders ?? {}) };
    const init = { method, headers, ...(credentialsMode ? { credentials: credentialsMode } : {}) };
    if (body !== undefined) {
      init.headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    let res;
    try {
      res = await doFetch(url, init);
    } catch (cause) {
      throw new TransportError(`请求失败（离线/断网/CORS 或 DNS 异常）：${method} ${url}（${cause?.message ?? '网络异常'}）`, { cause });
    }
    const data = await readBody(res);
    if (!res.ok) {
      const message = data && typeof data === 'object' && typeof data.error === 'string' && data.error
        ? data.error
        : `${method} ${url} -> ${res.status}`;
      const error = new Error(message);
      error.status = res.status;
      if (res.status === 409) error.name = 'ConflictError';
      throw error;
    }
    return data;
  }

  return {
    getEntity: (id) => send('GET', buildResourceUrl(baseUrl, resource, { id })).then(
      (data) => ({ notFound: false, data }),
      async (error) => {
        // get 404 = 不存在（返回 null），其余错误照常抛
        if (error.status === 404) {
          // 404 但带 { error } 文案：契约写 get 404 → null；保持 404 即 null
          return { notFound: true, data: null };
        }
        throw error;
      },
    ),
    list: (query = {}) => {
      const qs = new URLSearchParams();
      if (query.limit != null) qs.set('limit', String(query.limit));
      if (query.offset != null) qs.set('offset', String(query.offset));
      if (query.cursor) qs.set('cursor', String(query.cursor));
      if (query.orderBy) {
        qs.set('orderBy', String(query.orderBy.field));
        qs.set('direction', query.orderBy.direction === 'desc' ? 'desc' : 'asc');
      }
      if (query.where) qs.set('where', JSON.stringify(query.where));
      const suffix = qs.toString();
      return send('GET', `${buildResourceUrl(baseUrl, resource)}${suffix ? `?${suffix}` : ''}`);
    },
    putEntity: (entity, options = {}) => {
      const headers = {};
      if (options.expectVersion != null) headers['if-match'] = `"${options.expectVersion}"`;
      return send('PUT', buildResourceUrl(baseUrl, resource, { id: entity.id }), { body: entity, headers });
    },
    deleteEntity: (id) => send('DELETE', buildResourceUrl(baseUrl, resource, { id })),
    postQuery: (endpoint, spec) => send('POST', buildResourceUrl(baseUrl, resource, { endpoint }), { body: spec ?? {} }),
  };
}
