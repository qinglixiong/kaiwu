/**
 * 浏览器端通用读缓存（与具体业务无关）：
 * - 同一资源/参数在 TTL 内直接命中，避免切页/重复挂载反复打远端；
 * - 同一请求并发合并（in-flight dedupe）；
 * - TTL 过期后若还在 stale 窗口内，先返回旧数据并后台刷新（stale-while-revalidate）；
 * - 写操作成功后按声明失效对应资源；失效时递增版本，避免旧请求回写覆盖新结果；
 * - 只缓存成功结果，失败不写缓存；敏感接口由策略明确 bypass。
 */

import type { RemoteCachePolicy, RemoteReadCacheRule } from '../../../kernel/ports/assembly.ts'

interface CacheEntry {
  value: unknown
  freshUntil: number
  staleUntil: number
  storedAt: number
}

export interface RemoteReadCacheStats {
  hits: number
  staleHits: number
  misses: number
  invalidations: number
}

export interface RemoteReadCache {
  read<T>(resource: string, key: string, fetcher: () => Promise<T>, rule: RemoteReadCacheRule): Promise<T>
  invalidate(resource?: string): void
  clear(): void
  stats(): RemoteReadCacheStats
}

const MAX_ENTRIES_PER_RESOURCE = 100

/** 稳定序列化参数：对象键排序，保证同一请求语义得到同一个缓存键。 */
export function stableCacheKey(value: unknown): string {
  try {
    return JSON.stringify(sortValue(value)) ?? 'undefined'
  } catch {
    return String(value)
  }
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue)
  if (value && typeof value === 'object') {
    const source = value as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(source).sort()) out[key] = sortValue(source[key])
    return out
  }
  return value
}

export function createRemoteReadCache(options: { now?: () => number } = {}): RemoteReadCache {
  const now = options.now ?? (() => Date.now())
  const buckets = new Map<string, Map<string, CacheEntry>>()
  const inflight = new Map<string, Promise<unknown>>()
  const versions = new Map<string, number>()
  const stats: RemoteReadCacheStats = { hits: 0, staleHits: 0, misses: 0, invalidations: 0 }

  const inflightKey = (resource: string, key: string) => `${resource}\u0000${key}`
  const versionOf = (resource: string) => versions.get(resource) ?? 0

  function bumpVersion(resource: string): void {
    versions.set(resource, versionOf(resource) + 1)
    const prefix = `${resource}\u0000`
    for (const k of inflight.keys()) if (k.startsWith(prefix)) inflight.delete(k)
  }

  function put(resource: string, key: string, value: unknown, rule: RemoteReadCacheRule, fetchedAt: number): void {
    let bucket = buckets.get(resource)
    if (!bucket) {
      bucket = new Map()
      buckets.set(resource, bucket)
    }
    const ttl = Math.max(0, rule.ttlMs)
    const stale = Math.max(0, rule.staleMs ?? 0)
    bucket.delete(key)
    bucket.set(key, {
      value,
      storedAt: fetchedAt,
      freshUntil: fetchedAt + ttl,
      staleUntil: fetchedAt + ttl + stale,
    })
    while (bucket.size > MAX_ENTRIES_PER_RESOURCE) {
      const oldest = bucket.keys().next().value
      if (oldest === undefined) break
      bucket.delete(oldest)
    }
  }

  function load<T>(resource: string, key: string, fetcher: () => Promise<T>, rule: RemoteReadCacheRule): Promise<T> {
    const ik = inflightKey(resource, key)
    const existing = inflight.get(ik)
    if (existing) return existing as Promise<T>
    const startedVersion = versionOf(resource)
    const p = fetcher().then((value) => {
      if (versionOf(resource) === startedVersion) put(resource, key, value, rule, now())
      return value
    })
    const tracked = p.finally(() => {
      if (inflight.get(ik) === tracked) inflight.delete(ik)
    })
    inflight.set(ik, tracked)
    return tracked
  }

  function refreshBackground<T>(resource: string, key: string, fetcher: () => Promise<T>, rule: RemoteReadCacheRule): void {
    // 后台刷新失败不影响已展示的旧数据；结果只写回缓存，不打扰当前页面状态。
    void load(resource, key, fetcher, rule).catch(() => undefined)
  }

  return {
    read<T>(resource: string, key: string, fetcher: () => Promise<T>, rule: RemoteReadCacheRule): Promise<T> {
      const at = now()
      const entry = buckets.get(resource)?.get(key)
      if (entry) {
        if (at < entry.freshUntil) {
          stats.hits += 1
          return Promise.resolve(entry.value as T)
        }
        if (at < entry.staleUntil) {
          stats.staleHits += 1
          refreshBackground(resource, key, fetcher, rule)
          return Promise.resolve(entry.value as T)
        }
      }
      stats.misses += 1
      return load(resource, key, fetcher, rule).catch((error) => {
        // 网络/服务异常时，允许用尚未彻底过期的旧数据兜底（已失败不写缓存）。
        const fallback = buckets.get(resource)?.get(key)
        if (fallback && at < fallback.staleUntil) return fallback.value as T
        throw error
      })
    },
    invalidate(resource?: string): void {
      stats.invalidations += 1
      if (resource === undefined) {
        const all = new Set<string>([...buckets.keys(), ...versions.keys(), ...[...inflight.keys()].map((k) => k.split('\u0000')[0] ?? '')])
        buckets.clear()
        inflight.clear()
        for (const r of all) if (r) versions.set(r, versionOf(r) + 1)
        return
      }
      buckets.delete(resource)
      bumpVersion(resource)
    },
    clear(): void {
      this.invalidate()
    },
    stats: () => ({ ...stats }),
  }
}

/** 按项目声明的策略包装 RPC 方法：读缓存、写后失效、未声明的方法直接透传。 */
export function createCachedRpcCaller(
  callRpc: (method: string, args: unknown[]) => Promise<unknown>,
  policy: RemoteCachePolicy = {},
  cache: RemoteReadCache = createRemoteReadCache(),
): (method: string, args: unknown[]) => Promise<unknown> {
  const reads = policy.reads ?? {}
  const writes = policy.writes ?? {}
  return async (method, args) => {
    const readRule = reads[method]
    if (readRule) {
      return cache.read(method, stableCacheKey(args), () => callRpc(method, args), readRule)
    }
    const targets = writes[method]
    if (targets) {
      const result = await callRpc(method, args)
      if (targets === '*') cache.invalidate()
      else for (const target of targets) cache.invalidate(target)
      return result
    }
    return callRpc(method, args)
  }
}
