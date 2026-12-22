/**
 * E03 缓存层 · 进程内 Cache 端口实现（最小版）
 *
 * 层内标准：J_governance/J02_docs/层内结构/E03_缓存层层内结构标准.md
 * 契约：D_domain/D08_port/contracts/consistency.md（Cache 端口形状：get(key) / set(key, value, ttlMs) / invalidate(key|pattern)）
 * 说明：值克隆隔离（structuredClone）；TTL 到点即未命中；invalidate 无参清空，含 `*` 按 glob 前缀/通配匹配。
 */

function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

function patternToRegExp(pattern) {
  const escaped = String(pattern).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`);
}

export function createMemoryCache({ now = () => Date.now(), maxEntries = 1000 } = {}) {
  if (typeof now !== 'function') throw new TypeError('now 必须是函数');
  if (!Number.isInteger(maxEntries) || maxEntries < 1) throw new TypeError('maxEntries 必须是正整数');
  const entries = new Map();
  const counters = { hits: 0, misses: 0, sets: 0, invalidations: 0, evictions: 0, expired: 0 };

  const remove = (key) => {
    const existed = entries.has(key);
    entries.delete(key);
    return existed;
  };

  const cache = {
    async get(key) {
      const entry = entries.get(key);
      if (!entry) {
        counters.misses += 1;
        return undefined;
      }
      if (now() >= entry.expiresAt) {
        entries.delete(key);
        counters.misses += 1;
        counters.expired += 1;
        return undefined;
      }
      counters.hits += 1;
      return clone(entry.value);
    },

    async set(key, value, ttlMs) {
      if (typeof key !== 'string' || !key) throw new TypeError('cache key 必须是非空字符串');
      if (!Number.isFinite(ttlMs) || ttlMs <= 0) throw new TypeError('ttlMs 必须是正数');
      if (entries.has(key)) entries.delete(key);
      entries.set(key, { value: clone(value), expiresAt: now() + ttlMs });
      counters.sets += 1;
      while (entries.size > maxEntries) {
        const oldest = entries.keys().next().value;
        entries.delete(oldest);
        counters.evictions += 1;
      }
    },

    async invalidate(keyOrPattern) {
      if (keyOrPattern === undefined || keyOrPattern === null) {
        const count = entries.size;
        entries.clear();
        counters.invalidations += count;
        return count;
      }
      const pattern = String(keyOrPattern);
      if (!pattern.includes('*')) {
        const removed = remove(pattern) ? 1 : 0;
        counters.invalidations += removed;
        return removed;
      }
      const regex = patternToRegExp(pattern);
      let count = 0;
      for (const key of [...entries.keys()]) {
        if (regex.test(key)) {
          entries.delete(key);
          count += 1;
        }
      }
      counters.invalidations += count;
      return count;
    },

    size() {
      return entries.size;
    },

    stats() {
      return { ...counters, size: entries.size };
    },
  };
  return Object.freeze(cache);
}
