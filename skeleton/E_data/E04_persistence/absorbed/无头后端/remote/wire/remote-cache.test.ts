import test from 'node:test'
import assert from 'node:assert/strict'
import { createRemoteReadCache, createCachedRpcCaller, stableCacheKey } from './cache.ts'

test('remote read cache: TTL 内命中不重复请求，过期后重新拉取并写回', async () => {
  let now = 1_000
  const cache = createRemoteReadCache({ now: () => now })
  let calls = 0
  const fetcher = async () => ++calls
  const rule = { ttlMs: 100, staleMs: 50 }

  assert.equal(await cache.read('list', 'k', fetcher, rule), 1)
  assert.equal(await cache.read('list', 'k', fetcher, rule), 1)
  assert.equal(calls, 1)

  now += 101
  assert.equal(await cache.read('list', 'k', fetcher, rule), 1) // stale 窗口内先返回旧值
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(calls, 2)

  assert.equal(await cache.read('list', 'k', fetcher, rule), 2)
  assert.equal(cache.stats().hits, 2)
  assert.equal(cache.stats().staleHits, 1)
})

test('remote read cache: 同一请求并发合并，失败不写缓存', async () => {
  const cache = createRemoteReadCache()
  const rule = { ttlMs: 1_000 }
  let calls = 0
  let release: (v: string) => void = () => undefined
  const pending = new Promise<string>((resolve) => { release = resolve })
  const first = cache.read('get', '{"id":1}', async () => { calls += 1; return pending }, rule)
  const second = cache.read('get', '{"id":1}', async () => { calls += 1; return 'fresh' }, rule)
  release('shared')
  assert.equal(await first, 'shared')
  assert.equal(await second, 'shared')
  assert.equal(calls, 1)

  await assert.rejects(() => cache.read('fail', 'k', async () => { throw new Error('boom') }, rule), /boom/)
  let retried = 0
  assert.equal(await cache.read('fail', 'k', async () => { retried += 1; return 'ok' }, rule), 'ok')
  assert.equal(retried, 1)
})

test('remote read cache: 写后失效并丢弃在途旧请求，避免旧值回填', async () => {
  const cache = createRemoteReadCache()
  let releaseOld: (v: string) => void = () => undefined
  const oldFetch = new Promise<string>((resolve) => { releaseOld = resolve })
  const pending = cache.read('items', '[]', () => oldFetch, { ttlMs: 1_000 })
  cache.invalidate('items')
  releaseOld('old')
  assert.equal(await pending, 'old')

  let calls = 0
  const value = await cache.read('items', '[]', async () => { calls += 1; return 'new' }, { ttlMs: 1_000 })
  assert.equal(value, 'new')
  assert.equal(calls, 1)
  assert.equal(await cache.read('items', '[]', async () => { calls += 1; return 'again' }, { ttlMs: 1_000 }), 'new')
})

test('remote read cache: stale 后台刷新失败不影响当前结果', async () => {
  let now = 0
  const cache = createRemoteReadCache({ now: () => now })
  const rule = { ttlMs: 10, staleMs: 100 }
  assert.equal(await cache.read('doc', 'k', async () => 'v1', rule), 'v1')
  now = 20
  assert.equal(await cache.read('doc', 'k', async () => { throw new Error('offline') }, rule), 'v1')
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(await cache.read('doc', 'k', async () => 'v2', rule), 'v1')
  now = 200
  assert.equal(await cache.read('doc', 'k', async () => 'v2', rule), 'v2')
})

test('remote read cache: 策略驱动 RPC 缓存与写后失效，敏感方法透传', async () => {
  const calls: string[] = []
  const rpc = async (method: string) => { calls.push(method); return `${method}:${calls.filter((m) => m === method).length}` }
  const caller = createCachedRpcCaller(rpc, {
    reads: { list: { ttlMs: 60_000 } },
    writes: { save: ['list'] },
    bypass: ['secret'],
  })
  assert.equal(await caller('list', [{ b: 2, a: 1 }]), 'list:1')
  assert.equal(await caller('list', [{ a: 1, b: 2 }]), 'list:1')
  assert.equal(calls.length, 1)
  assert.equal(await caller('save', ['x']), 'save:1')
  assert.equal(await caller('list', [{ a: 1, b: 2 }]), 'list:2')
  assert.equal(await caller('secret', []), 'secret:1')
  assert.equal(await caller('secret', []), 'secret:2')
  assert.equal(stableCacheKey({ b: 2, a: [1, { d: 4, c: 3 }] }), '{"a":[1,{"c":3,"d":4}],"b":2}')
})
