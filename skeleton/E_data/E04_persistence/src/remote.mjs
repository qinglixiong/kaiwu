/**
 * HTTP 数据适配器（E04 · remote）：实现 DataSource 端口，按 B07 remote-wire 契约调用 REST 端点。
 * 零第三方依赖（原生 fetch），fetchImpl 可注入替身供测试；错误响应 { error } 文案原样抛出。
 * 路由：/<resource>、/<resource>/:id、POST /<resource>/{query,grouped,keys,aggregate}。
 */
export class HttpDataSource {
  /**
   * @param {{ baseUrl: string, resource: string, fetchImpl?: Function, fields?: readonly string[] }} options
   */
  constructor(options) {
    this.opts = options;
    if (options.fields) this.fields = Object.freeze([...options.fields]);
  }

  get _fetch() {
    return this.opts.fetchImpl ?? globalThis.fetch;
  }

  _url(id) {
    const cleanBase = String(this.opts.baseUrl).replace(/\/$/, '');
    const resource = encodeURIComponent(this.opts.resource);
    return id === undefined
      ? `${cleanBase}/${resource}`
      : `${cleanBase}/${resource}/${encodeURIComponent(id)}`;
  }

  async _throwFor(res, method, url) {
    let message = '';
    try {
      const data = await res.json();
      if (typeof data?.error === 'string') message = data.error;
    } catch { /* 非 JSON 错误体按状态码报错 */ }
    const error = new Error(message || `${method} ${url} -> ${res.status}`);
    error.status = res.status;
    throw error;
  }

  async get(id) {
    const url = this._url(id);
    const res = await this._fetch(url);
    if (res.status === 404) return null;
    if (!res.ok) await this._throwFor(res, 'GET', url);
    return res.json();
  }

  async list(query = {}) {
    const qs = new URLSearchParams();
    if (query.limit != null) qs.set('limit', String(query.limit));
    if (query.offset != null) qs.set('offset', String(query.offset));
    if (query.cursor != null) qs.set('cursor', String(query.cursor));
    if (query.orderBy) {
      qs.set('orderBy', query.orderBy.field);
      qs.set('direction', query.orderBy.direction);
    }
    if (query.where) qs.set('where', JSON.stringify(query.where));
    const url = `${this._url()}${qs.toString() ? `?${qs.toString()}` : ''}`;
    const res = await this._fetch(url);
    if (!res.ok) await this._throwFor(res, 'GET', url);
    return res.json();
  }

  async _postQuery(path, body) {
    const url = `${this._url()}/${path}`;
    const res = await this._fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    });
    if (!res.ok) await this._throwFor(res, 'POST', url);
    return res.json();
  }

  async select(spec = {}) {
    return this._postQuery('query', spec);
  }

  async selectGrouped(spec) {
    return this._postQuery('grouped', spec);
  }

  async selectKeys(spec = {}) {
    return this._postQuery('keys', spec);
  }

  async aggregate(spec) {
    return this._postQuery('aggregate', spec);
  }

  async save(entity, options = {}) {
    if (options?.expectVersion !== undefined) {
      throw new Error('remote 适配器不支持 expectVersion：B07 wire 未定义比较写字段（由服务端数据源负责并发控制）');
    }
    const url = this._url(entity.id);
    const res = await this._fetch(url, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(entity),
    });
    if (!res.ok) await this._throwFor(res, 'PUT', url);
  }

  async remove(id) {
    const url = this._url(id);
    const res = await this._fetch(url, { method: 'DELETE' });
    if (!res.ok) await this._throwFor(res, 'DELETE', url);
  }
}

export function createHttpDataSource(options) {
  return new HttpDataSource(options);
}