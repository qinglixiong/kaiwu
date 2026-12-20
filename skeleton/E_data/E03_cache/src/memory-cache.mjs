/**
 * 内存 TTL 缓存（E03 缓存层 · 最小版）：实现 multi-source 契约的 Cache 端口
 * get(key) / set(key, value, ttlMs) / invalidate(key|pattern)。
 * 额外提供 peek(key) 返回 fresh/stale/miss 供 cache-aside 做 stale-while-revalidate；
 * set 第 4 参可选 { staleMs } 声明 stale 窗口；注入 now 便于确定性测试；LRU 上限防内存膨胀。
 */
const clone = (value) => {
  try {
    return typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value));
  } catch {
    return value;
  }
};

function patternMatcher(pattern) {
  if (!pattern.includes('*') && !pattern.includes('?')) return null;
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  const regex = new RegExp(`^${escaped}$`);
  return (key) => regex.test(key);
}

export function createMemoryCache(options = {}) {
  const now = options.now ?? (() => Date.now());
  const maxEntries = options.maxEntries ?? 1000;
  const entries = new Map();
  const counts = { hits: 0, misses: 0, staleHits: 0, sets: 0, invalidations: 0, evictions: 0, removed: 0 };

  const cache = {
    get(key) {
      if (typeof key !== 'string' || !key) throw new Error('缓存键必须是非空字符串');
      const entry = entries.get(key);
      if (!entry) { counts.misses += 1; return undefined; }
      if (now() < entry.freshUntil) { counts.hits += 1; return clone(entry.value); }
      counts.misses += 1;
      return undefined;
    },

    /** 供 cache-aside 判断 fresh/stale；stale 命中不消费 get 的命中计数。 */
    peek(key) {
      const entry = entries.get(key);
      if (!entry) return { state: 'miss' };
      const ts = now();
      if (ts < entry.freshUntil) return { state: 'fresh', value: clone(entry.value) };
      if (ts < entry.staleUntil) return { state: 'stale', value: clone(entry.value) };
      entries.delete(key);
      return { state: 'miss' };
    },

    set(key, value, ttlMs, setOptions = {}) {
      if (typeof key !== 'string' || !key) throw new Error('缓存键必须是非空字符串');
      const ttl = Number(ttlMs);
      if (!Number.isFinite(ttl) || ttl <= 0) {
        entries.delete(key);
        return;
      }
      const staleMs = Math.max(0, Number(setOptions?.staleMs ?? 0) || 0);
      const ts = now();
      const freshUntil = ts + ttl;
      const staleUntil = freshUntil + staleMs;
      entries.delete(key);
      entries.set(key, { value: clone(value), freshUntil, staleUntil });
      counts.sets += 1;
      while (entries.size > maxEntries) {
        const oldest = entries.keys().next().value;
        entries.delete(oldest);
        counts.evictions += 1;
      }
    },

    /** 失效：精确键，或含 * / ? 的通配 pattern（如 notes:*）；'*' 清空全部。返回删除条数。 */
    invalidate(pattern) {
      counts.invalidations += 1;
      if (pattern === undefined || pattern === null || pattern === '*') {
        const removed = entries.size;
        entries.clear();
        counts.removed += removed;
        return removed;
      }
      const matcher = patternMatcher(pattern);
      let removed = 0;
      if (!matcher) {
        if (entries.delete(pattern)) removed = 1;
      } else {
        for (const key of [...entries.keys()]) {
          if (matcher(key)) {
            entries.delete(key);
            removed += 1;
          }
        }
      }
      counts.removed += removed;
      return removed;
    },

    has(key) {
      const entry = entries.get(key);
      return entry !== undefined && now() < entry.freshUntil;
    },

    clear() {
      return cache.invalidate('*');
    },

    get size() { return entries.size; },

    get stats() { return { ...counts, size: entries.size }; },
  };

  return cache;
}