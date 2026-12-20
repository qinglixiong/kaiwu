/**
 * cache-aside 包装器（E03 缓存层 · 最小版）：把任意 DataSource 包成带缓存的一致读源。
 *
 * 一致性铁律（对齐 D08 consistency 契约）：
 *  - 读：缓存命中直返；miss 回源并回填；stale 窗口内返回旧值并后台刷新（stale-while-revalidate）；
 *    同键并发 miss 合并为一次回源（防击穿）。
 *  - 写：先写库，成功后再失效该命名空间缓存；写库失败绝不动缓存（禁止 dual-write）。
 *  - TTL 兜底防永久脏；失效异常只计数不阻断已成功的写。
 *  - 事务：提供底层事务时才提供；事务内读写直通底层源（看到未提交写），提交成功才失效，回滚不失效。
 */
import {
  aggregateSource,
  groupedQuerySource,
  queryKeysSource,
  querySource,
} from '../../E02_orm/src/query-model.mjs';

/** 稳定序列化：对象键排序、undefined 归一 null，保证同一查询（键顺序不同）命中同一缓存键。 */
export function stableKey(value) {
  const normalize = (v) => {
    if (v === undefined) return null;
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(normalize);
    const out = {};
    for (const key of Object.keys(v).sort()) out[key] = normalize(v[key]);
    return out;
  };
  return JSON.stringify(normalize(value));
}

export function createCacheAsideSource(source, options = {}) {
  const { cache, namespace, ttlMs = 60000, staleMs = 0, onError } = options;
  if (!cache || typeof cache.get !== 'function' || typeof cache.set !== 'function' || typeof cache.invalidate !== 'function') {
    throw new Error('createCacheAsideSource 需要实现 Cache 端口（get/set/invalidate）的 cache');
  }
  if (typeof namespace !== 'string' || !namespace) throw new Error('createCacheAsideSource 需要 namespace');
  const readCache = options.readCache !== false;
  const deferInvalidate = options.deferInvalidate === true;
  const onWrite = options.onWrite;

  const stats = {
    hits: 0,
    misses: 0,
    staleHits: 0,
    backfills: 0,
    invalidations: 0,
    invalidationErrors: 0,
    inFlightJoins: 0,
    refreshes: 0,
    refreshErrors: 0,
  };
  const inflight = new Map();

  const itemKey = (id) => `${namespace}:item:${id}`;
  const listKey = (query) => `${namespace}:list:${stableKey(query ?? {})}`;
  const queryKey = (kind, spec) => `${namespace}:${kind}:${stableKey(spec ?? {})}`;

  function reportError(error) {
    try { onError?.(error); } catch { /* 错误回调不得影响主流程 */ }
  }

  function setCache(key, value) {
    try {
      cache.set(key, value, ttlMs, staleMs > 0 ? { staleMs } : undefined);
      stats.backfills += 1;
    } catch (error) {
      reportError(error);
    }
  }

  function invalidateNamespace() {
    if (onWrite) {
      onWrite();
      if (deferInvalidate) return;
    }
    if (deferInvalidate) return;
    try {
      cache.invalidate(`${namespace}:*`);
      stats.invalidations += 1;
    } catch (error) {
      stats.invalidationErrors += 1;
      reportError(error);
    }
  }

  function fetchAndBackfill(key, fetcher) {
    return Promise.resolve()
      .then(fetcher)
      .then((value) => {
        if (value !== undefined && value !== null) setCache(key, value);
        return value;
      })
      .finally(() => {
        inflight.delete(key);
      });
  }

  function backgroundRefresh(key, fetcher) {
    if (inflight.has(key)) {
      stats.inFlightJoins += 1;
      return;
    }
    stats.refreshes += 1;
    const job = Promise.resolve()
      .then(fetcher)
      .then((value) => {
        if (value !== undefined && value !== null) setCache(key, value);
        return value;
      })
      .catch((error) => {
        stats.refreshErrors += 1;
        reportError(error);
      })
      .finally(() => {
        inflight.delete(key);
      });
    inflight.set(key, job);
  }

  function readThrough(key, fetcher) {
    if (!readCache || deferInvalidate) return Promise.resolve().then(fetcher);
    if (typeof cache.peek === 'function') {
      const entry = cache.peek(key);
      if (entry.state === 'fresh') {
        stats.hits += 1;
        return Promise.resolve(entry.value);
      }
      if (entry.state === 'stale') {
        stats.staleHits += 1;
        backgroundRefresh(key, fetcher);
        return Promise.resolve(entry.value);
      }
    } else {
      const cached = cache.get(key);
      if (cached !== undefined) {
        stats.hits += 1;
        return Promise.resolve(cached);
      }
    }
    stats.misses += 1;
    if (inflight.has(key)) {
      stats.inFlightJoins += 1;
      return inflight.get(key);
    }
    const job = fetchAndBackfill(key, fetcher);
    inflight.set(key, job);
    return job;
  }

  const wrapper = {
    get fields() { return source.fields; },

    get(id) {
      return readThrough(itemKey(id), () => source.get(id));
    },

    list(query) {
      return readThrough(listKey(query), () => source.list(query));
    },

    select(spec = {}) {
      return readThrough(queryKey('select', spec), () => querySource(source, spec));
    },

    selectGrouped(spec) {
      return readThrough(queryKey('grouped', spec), () => groupedQuerySource(source, spec));
    },

    selectKeys(spec = {}) {
      return readThrough(queryKey('keys', spec), () => queryKeysSource(source, spec));
    },

    aggregate(spec) {
      return readThrough(queryKey('aggregate', spec), () => aggregateSource(source, spec));
    },

    async save(entity, saveOptions) {
      const result = await source.save(entity, saveOptions);
      invalidateNamespace();
      return result;
    },

    async remove(id) {
      const result = await source.remove(id);
      invalidateNamespace();
      return result;
    },

    stats,
    invalidateAll() { invalidateNamespace(); },
    flush() { return Promise.all([...inflight.values()]); },
  };

  if (source.transaction) {
    wrapper.transaction = (work) => source.transaction(async (tx) => {
      let dirty = false;
      const txWrapper = createCacheAsideSource(tx, {
        cache,
        namespace,
        ttlMs,
        staleMs,
        onError,
        readCache: false,
        deferInvalidate: true,
        onWrite: () => { dirty = true; },
      });
      const result = await work(txWrapper);
      if (dirty) {
        try {
          cache.invalidate(`${namespace}:*`);
          stats.invalidations += 1;
        } catch (error) {
          stats.invalidationErrors += 1;
          reportError(error);
        }
      }
      return result;
    });
  }

  return wrapper;
}