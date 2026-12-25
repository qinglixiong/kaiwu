/**
 * A06 端侧数据访问层 · CrudClient（对应 B07 资源动作协议）。
 * 只做动作路由调用与错误翻译，不藏业务规则；fetch 可注入，便于脱离后端测试。
 */
import { ConflictError } from './errors.mjs';

export class CrudRequestError extends Error {
  constructor(message, status = 500, code = 'REQUEST_FAILED', fields = undefined) {
    super(message);
    this.name = 'CrudRequestError';
    this.status = status;
    this.code = code;
    if (fields && typeof fields === 'object') this.fields = fields;
  }
}

function actionUrl(baseUrl, resource, verb) {
  const base = String(baseUrl ?? '/api').replace(/\/+$/, '');
  const name = String(resource ?? '').replace(/^\/+|\/+$/g, '');
  if (!name) throw new TypeError('CrudClient 需要 resource 名称');
  return `${base}/${name}/${verb}`;
}

// fetch 凭证策略取值与 WHATWG Fetch 规范 credentials 枚举一致。
const VALID_CREDENTIALS = Object.freeze(['same-origin', 'include', 'omit']);

export class CrudClient {
  /**
   * @param {{
   *   baseUrl?: string,
   *   resource: string,
   *   fetchImpl?: typeof fetch,
   *   headers?: Record<string,string>,
   *   getAuthHeaders?: () => (Record<string,string>|Promise<Record<string,string>>),
   *   credentials?: 'same-origin'|'include'|'omit',
   * }} options
   */
  constructor(options = {}) {
    if (!options || typeof options !== 'object') throw new TypeError('CrudClient 需要配置对象');
    if (typeof options.resource !== 'string' || !options.resource.trim()) throw new TypeError('CrudClient 需要 resource 名称');
    this.baseUrl = options.baseUrl ?? '/api';
    this.resource = options.resource.trim();
    this.fetchImpl = options.fetchImpl === undefined ? globalThis.fetch : options.fetchImpl;
    if (typeof this.fetchImpl !== 'function') throw new TypeError('CrudClient 需要 fetch 实现或 fetchImpl');
    this.headers = options.headers ?? {};
    this.getAuthHeaders = options.getAuthHeaders;
    const credentials = options.credentials ?? 'same-origin';
    if (!VALID_CREDENTIALS.includes(credentials)) {
      throw new TypeError(`CrudClient credentials 取值须为 ${VALID_CREDENTIALS.join(' / ')}`);
    }
    this.credentials = credentials;
  }

  async call(verb, payload = {}) {
    const url = actionUrl(this.baseUrl, this.resource, verb);
    const auth = typeof this.getAuthHeaders === 'function' ? await this.getAuthHeaders() : {};
    const headers = { 'content-type': 'application/json', ...this.headers, ...auth };
    const response = await this.fetchImpl(url, {
      method: 'POST',
      headers,
      credentials: this.credentials,
      body: JSON.stringify(payload ?? {}),
    });
    let data = null;
    const text = await response.text();
    if (text) {
      try { data = JSON.parse(text); } catch { data = null; }
    }
    if (!response.ok) {
      const message = (data && typeof data.error === 'string' && data.error) || `请求失败（HTTP ${response.status}）`;
      const code = (data && typeof data.code === 'string' && data.code) || 'REQUEST_FAILED';
      const fields = data && typeof data.fields === 'object' ? data.fields : undefined;
      if (response.status === 409) throw new ConflictError(message);
      throw new CrudRequestError(message, response.status, code, fields);
    }
    return data;
  }

  page(query = {}) { return this.call('page', query); }
  list(query = {}) { return this.call('list', query); }
  info(id, options = {}) {
    const payload = { id };
    if (options.include !== undefined) payload.include = options.include;
    return this.call('info', payload);
  }
  add(values) { return this.call('add', values); }
  update(id, values, options = {}) {
    const payload = { id, values };
    if (options.version !== undefined) payload.version = options.version;
    return this.call('update', payload);
  }
  remove(id, options = {}) {
    const payload = { id };
    if (options.version !== undefined) payload.version = options.version;
    return this.call('remove', payload);
  }
  restore(id, options = {}) {
    const payload = { id };
    if (options.version !== undefined) payload.version = options.version;
    return this.call('restore', payload);
  }
  purge(id, options = {}) {
    const payload = { id };
    if (options.version !== undefined) payload.version = options.version;
    return this.call('purge', payload);
  }
  batchUpdate(ids, values, options = {}) {
    const payload = { ids, values };
    if (options.versions !== undefined) payload.versions = options.versions;
    return this.call('batchUpdate', payload);
  }
  batchRemove(ids, options = {}) {
    const payload = { ids };
    if (options.versions !== undefined) payload.versions = options.versions;
    return this.call('batchRemove', payload);
  }
  importRows(payload) {
    if (typeof payload === 'string') return this.call('import', { csv: payload });
    return this.call('import', payload ?? {});
  }
  exportRows(query = {}) { return this.call('export', query); }
  runAction(action, payload = {}) { return this.call(action, payload); }
  dispatch(verb, payload = {}) { return this.call(verb, payload); }
}

export function createCrudClient(options) {
  return new CrudClient(options);
}
