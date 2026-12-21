import test from 'node:test'
import assert from 'node:assert/strict'
import { DASHBOARD_RPC_METHODS } from '../shared/app/service.ts'
import { REMOTE_CACHE_POLICY } from '../shared/app/cache-policy.ts'

test('读缓存策略：每个 RPC 方法都被明确归类为读 / 写 / 跳过，防止新增方法漏失效', () => {
  const policy = REMOTE_CACHE_POLICY
  const reads = new Set(Object.keys(policy.reads ?? {}))
  const writes = new Set(Object.keys(policy.writes ?? {}))
  const bypass = new Set(policy.bypass ?? [])
  const all = new Set<string>(DASHBOARD_RPC_METHODS)

  const missing = [...all].filter((m) => !reads.has(m) && !writes.has(m) && !bypass.has(m))
  const extra = [...reads, ...writes, ...bypass].filter((m) => !all.has(m))
  const overlap = [...reads].filter((m) => writes.has(m) || bypass.has(m)).concat([...writes].filter((m) => bypass.has(m)))

  assert.deepEqual(missing, [])
  assert.deepEqual(extra, [])
  assert.deepEqual(overlap, [])
  for (const [name, rule] of Object.entries(policy.reads ?? {})) {
    assert.ok(rule.ttlMs > 0, `${name} ttlMs 必须为正数`)
    if (rule.staleMs != null) assert.ok(rule.staleMs >= 0, `${name} staleMs 不能为负`)
  }
  assert.ok(bypass.has('revealProjectServiceSecret'), '凭据明文必须跳过缓存')
  assert.ok(bypass.has('buildConfig'), '运行配置（可能含密钥）必须跳过缓存')
})
