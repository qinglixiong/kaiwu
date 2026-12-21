import test from 'node:test'
import assert from 'node:assert/strict'
import { createApiCaller } from './client.ts'

test('远程调用：超时中止并给出可重试提示', async () => {
  const original = globalThis.fetch
  globalThis.fetch = ((_input: unknown, init?: RequestInit) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => {
      const error = new Error('aborted')
      error.name = 'AbortError'
      reject(error)
    })
  })) as typeof fetch
  try {
    const call = createApiCaller('http://example.test/api', { timeoutMs: 20, retryDelayMs: 1 })
    await assert.rejects(() => call('me'), /请求超时/)
  } finally {
    globalThis.fetch = original
  }
})

test('远程调用：5xx 按重试基数重试后成功', async () => {
  const original = globalThis.fetch
  let calls = 0
  globalThis.fetch = (async () => {
    calls += 1
    if (calls === 1) return new Response(JSON.stringify({ error: '临时故障' }), { status: 503 })
    return new Response(JSON.stringify({ ok: true }), { status: 200 })
  }) as typeof fetch
  try {
    const call = createApiCaller('http://example.test/api', { timeoutMs: 200, retryDelayMs: 1 })
    assert.deepEqual(await call('me'), { ok: true })
    assert.equal(calls, 2)
  } finally {
    globalThis.fetch = original
  }
})
