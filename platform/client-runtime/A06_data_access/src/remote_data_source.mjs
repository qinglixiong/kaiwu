// A06 端侧数据访问层 · HttpDataSource（对 B07 remote-wire 冻结契约实现 DataSource 端口）
// 契约：contracts/B07_contract/contracts/remote-wire.md（路由/查询端点/错误形状/缓存条款）
//       contracts/D08_port/contracts/assembly.md（RemoteCachePolicy：TTL / stale 兜底后台刷新 / 写后失效 / bypass）
// 零第三方依赖，只用 fetch（可注入 fetchImpl 替身）；只做传输与缓存，不藏业务规则。
import { ConflictError } from './errors.mjs';
import { stableStringify, wireRequest } from './http_wire.mjs';

export class HttpDataSource {
  /**
   * @param {{
   *   baseUrl: string,
   *   resource: string,
   *   fetchImpl?: typeof fetch,
   *   auth?: { mode: 'bearer', token: string|(() => string|Promise<string>) } | (() => Promise<Record<string,string>>) | Record<string,string>,
   *   credentials?: 'omit'|'same-origin'|'include',
   *   headers?: Record<string,string>,
   *   cachePolicy?: { reads?: Record<string, {ttlMs:number, staleMs?:number}>, writes?: Record<string, readonly string[]|'*'>, bypass?: readonly string[] },
   *   now?: () => number,
   *   onBackgroundError?: (error: Error, method: string) => void,
   *   fields?: readonly string[]
   * }} options
   */
  constructor(options) {
    if (!options || typeof options !== 'object') throw new TypeError('HttpDataSource 需要配置对象');
    this.options = options;
    this.policy = options.cachePolicy ?? null;
    this.now = options.now ?? (() => Date.now());
    this.bypass = new Set(this.policy?.bypass ?? []);
    this.reads = this.policy?.reads ?? {};
    /** @type {Map<string, {value: unknown, at: number, resource: string}>} */
    this.cache = new Map();
    this.generation = new Map();
    this.refreshing = new Map();
    this.wire = wireRequest({
      baseUrl: options.baseUrl,
      resource: options.resource,
      fetchImpl: options.fetchImpl,
      now: this.now,
      auth: options.auth,
      credentials: options.credentials,
      headers: options.headers,
    });
    if (options.fields) this.fields = [...options.fields];
  }

  resource() {
    return this.options.resource;
  }

  _cacheable(method) {
    return !!this.policy && !this.bypass.has(method) && !!this.reads[method];
  }

  _cacheKey(method, arg) {
    return `${method}:${stableStringify(arg)}`;
  }

  async _cached(method, arg, invoke) {
    if (!this._cacheable(method)) return invoke();
    const rule = this.reads[method];
    const key = this._cacheKey(method, arg);
    const entry = this.cache.get(key);
    const t = this.now();
    if (entry && t - entry.at < rule.ttlMs) return entry.value;
    if (entry && rule.staleMs > 0 && t - entry.at < rule.ttlMs + rule.staleMs) {
      this._refreshInBackground(method, key, invoke);
      return entry.value;
    }
    const value = await invoke();
    this._store(method, key, value);
    return value;
  }

  _store(method, key, value) {
    this.cache.set(key, { value, at: this.now(), resource: this.resource() });
  }

  _refreshInBackground(method, key, invoke) {
    if (this.refreshing.has(key)) return;
    const generation = this.generation.get(key) ?? 0;
    const task = Promise.resolve()
      .then(invoke)
      .then((value) => {
        if ((this.generation.get(key) ?? 0) === generation) this._store(method, key, value);
      })
      .catch((error) => {
        if (typeof this.options.onBackgroundError === 'function') this.options.onBackgroundError(error, method);
      })
      .finally(() => {
        this.refreshing.delete(key);
      });
    this.refreshing.set(key, task);
  }

  /** 测试/切页用：等待后台刷新落定 */
  async whenIdle() {
    while (this.refreshing.size > 0) await Promise.all([...this.refreshing.values()]);
  }

  _invalidateAfterWrite(method) {
    if (!this.policy) return;
    const declared = this.policy.writes?.[method];
    if (!declared) return;
    const targets = declared === '*' ? '*' : new Set(declared);
    for (const [key, entry] of this.cache.entries()) {
      if (targets === '*' || targets.has(entry.resource)) {
        this.cache.delete(key);
        this.generation.set(key, (this.generation.get(key) ?? 0) + 1);
      }
    }
  }

  async get(id) {
    return this._cached('get', { id }, async () => {
      const result = await this.wire.getEntity(id);
      return result.notFound ? null : result.data;
    });
  }

  async list(query = {}) {
    return this._cached('list', query, () => this.wire.list(query));
  }

  async save(entity, options = {}) {
    if (!entity || typeof entity.id !== 'string' || !entity.id) throw new TypeError('保存的实体必须带字符串 id');
    try {
      // expectVersion 走标准条件请求头 If-Match（RFC 9110 §13.1.1）；服务端不匹配回 409
      await this.wire.putEntity(entity, options);
    } catch (error) {
      if (error?.status === 409) throw new ConflictError(error.message);
      throw error;
    }
    this._invalidateAfterWrite('save');
  }

  async remove(id) {
    await this.wire.deleteEntity(id);
    this._invalidateAfterWrite('remove');
  }

  async select(spec = {}) {
    return this._cached('select', spec, () => this.wire.postQuery('query', spec));
  }

  async selectGrouped(spec) {
    return this._cached('selectGrouped', spec, () => this.wire.postQuery('grouped', spec));
  }

  async selectKeys(spec = {}) {
    return this._cached('selectKeys', spec, () => this.wire.postQuery('keys', spec));
  }

  async aggregate(spec) {
    return this._cached('aggregate', spec, () => this.wire.postQuery('aggregate', spec));
  }
}
