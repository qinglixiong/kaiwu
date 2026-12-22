/**
 * E03 缓存层 · cache-aside 装饰器（任何 DataSource → 带缓存的 DataSource）
 *
 * 层内标准：J_governance/J02_docs/层内结构/E03_缓存层层内结构标准.md
 * 契约：D_domain/D08_port/contracts/consistency.md
 *  - 读：新鲜命中直返；stale 窗口（staleMs>0）返回旧值并后台刷新（同键合并）；miss 回源回填（null 不回填）；
 *  - 写：先写库（await 成功）再失效（item 键＋list 通配），禁 dual-write；库写失败缓存不动；
 *  - 事务：底层有才挂键；回调拿原始事务源（不把未提交行写进缓存）；提交成功后失效 namespace:*；回滚不失效；
 *  - 能力：select/selectGrouped/selectKeys/aggregate 仅在底层有时透出（不走缓存，不伪称命中）。
 */
const MARK = '__kaiwuCacheAside';
const ITEM_PREFIX = 'item';
const LIST_PREFIX = 'list';
const PASSTHROUGH = Object.freeze(['select', 'selectGrouped', 'selectKeys', 'aggregate']);

function stableKey(value) {
  if (value === undefined) return 'undefined';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableKey).join(',')}]`;
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableKey(value[k])}`).join(',')}}`;
}

function createCacheAsideContext(source, options) {
  if (!source || typeof source !== 'object'
    || typeof source.get !== 'function' || typeof source.list !== 'function'
    || typeof source.save !== 'function' || typeof source.remove !== 'function') {
    throw new TypeError('withCacheAside 需要 DataSource 形状的 source（get/list/save/remove）');
  }
  const { cache, ttlMs, staleMs = 0 } = options;
  if (!cache || typeof cache.get !== 'function' || typeof cache.set !== 'function' || typeof cache.invalidate !== 'function') {
    throw new TypeError('withCacheAside 需要 Cache 端口（get/set/invalidate）');
  }
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) throw new TypeError('withCacheAside 需要正数 ttlMs');
  if (!Number.isFinite(staleMs) || staleMs < 0) throw new TypeError('staleMs 必须是非负数');
  const now = options.now ?? (() => Date.now());
  if (typeof now !== 'function') throw new TypeError('now 必须是函数');
  const namespace = options.namespace ?? (typeof source.aggregateName === 'string' ? source.aggregateName : 'data');
  if (typeof namespace !== 'string' || !namespace.trim()) throw new TypeError('namespace 必须是非空字符串');
  return {
    source,
    cache,
    ttlMs,
    staleMs,
    now,
    namespace,
    itemKey: (id) => `${namespace}:${ITEM_PREFIX}:${id}`,
    listKey: (query) => `${namespace}:${LIST_PREFIX}:${stableKey(query ?? {})}`,
    namespacePattern: `${namespace}:*`,
    listPattern: `${namespace}:${LIST_PREFIX}:*`,
    inFlight: new Map(),
    counters: { fills: 0, staleHits: 0, refreshes: 0, refreshFailures: 0, bypasses: 0, invalidations: 0 },
  };
}

async function readCacheEntry(ctx, key) {
  const raw = await ctx.cache.get(key);
  if (!raw || typeof raw !== 'object' || raw[MARK] !== true) return null;
  const t = ctx.now();
  if (t >= raw.staleUntil) {
    await ctx.cache.invalidate(key);
    return null;
  }
  return { value: raw.value, fresh: t < raw.freshUntil };
}

async function writeCacheEntry(ctx, key, value) {
  const t = ctx.now();
  const freshUntil = t + ctx.ttlMs;
  const staleUntil = freshUntil + ctx.staleMs;
  await ctx.cache.set(key, { [MARK]: true, value, freshUntil, staleUntil }, ctx.ttlMs + ctx.staleMs);
  ctx.counters.fills += 1;
}

function refreshCacheEntry(ctx, key, loader) {
  if (ctx.inFlight.has(key)) return ctx.inFlight.get(key);
  const task = Promise.resolve()
    .then(loader)
    .then(async (value) => {
      if (value === null || value === undefined) await ctx.cache.invalidate(key);
      else await writeCacheEntry(ctx, key, value);
      ctx.counters.refreshes += 1;
    })
    .catch(() => {
      // 后台刷新失败：保留旧值（stale 窗口内继续兜底），计数后等下一次
      ctx.counters.refreshFailures += 1;
    })
    .finally(() => {
      ctx.inFlight.delete(key);
    });
  ctx.inFlight.set(key, task);
  return task;
}

async function readCacheThrough(ctx, key, loader) {
  const entry = await readCacheEntry(ctx, key);
  if (entry) {
    if (entry.fresh) return entry.value;
    ctx.counters.staleHits += 1;
    void refreshCacheEntry(ctx, key, loader);
    return entry.value;
  }
  const value = await loader();
  if (value !== null && value !== undefined) await writeCacheEntry(ctx, key, value);
  return value;
}

async function invalidateCacheAfterWrite(ctx, id) {
  let removed = await ctx.cache.invalidate(ctx.itemKey(id));
  removed += await ctx.cache.invalidate(ctx.listPattern);
  ctx.counters.invalidations += removed;
}

export function withCacheAside(source, options = {}) {
  const ctx = createCacheAsideContext(source, options);
  const { counters } = ctx;
  const wrapped = {
    ...(source.fields ? { fields: source.fields } : {}),

    async get(id) {
      return readCacheThrough(ctx, ctx.itemKey(id), () => source.get(id));
    },

    async list(query) {
      return readCacheThrough(ctx, ctx.listKey(query), () => source.list(query));
    },

    async save(entity, saveOptions) {
      await source.save(entity, saveOptions);
      await invalidateCacheAfterWrite(ctx, entity && entity.id);
    },

    async remove(id) {
      await source.remove(id);
      await invalidateCacheAfterWrite(ctx, id);
    },

    /** 维护辅助（非 DataSource 契约能力）：等待后台刷新收尾，返回计数器快照。 */
    async flush() {
      await Promise.all([...ctx.inFlight.values()]);
      return { ...counters };
    },
  };

  for (const method of PASSTHROUGH) {
    if (typeof source[method] === 'function') {
      wrapped[method] = (spec) => {
        counters.bypasses += 1;
        return source[method](spec);
      };
    }
  }

  if (typeof source.transaction === 'function') {
    wrapped.transaction = async (work) => {
      if (typeof work !== 'function') throw new TypeError('transaction 需要回调 work(source)');
      const result = await source.transaction((tx) => work(tx));
      const removed = await ctx.cache.invalidate(ctx.namespacePattern);
      counters.invalidations += removed;
      return result;
    };
  }

  return Object.freeze(wrapped);
}
