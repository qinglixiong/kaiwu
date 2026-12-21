/**
 * 端到端：HTTP 头 Idempotency-Key 在真实应用壳上的行为（KV 部署形态）。
 * 重放不重复写、同键异体 422、写接口只产生一条记录。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createProjectApi } from '../../projects/cockpit/shared/app/server-api.ts'
import { HotboxDataSource } from '../backends/kv/data.ts'
import { createMemoryAuthFacade } from '../backends/betterauth/memory.ts'
import { UlidGenerator } from '../kernel/defaults/id.ts'
import type { HotboxDatabase } from '../backends/kv/data.ts'
import type { NormalizedRequest, ApiResult } from '../kernel/ports/server.ts'

class FakeDatabase implements HotboxDatabase {
  readonly map = new Map<string, string>()
  async get(key: string) { return this.map.get(key) ?? null }
  set(key: string, value: string) { this.map.set(key, value) }
  delete(key: string) { this.map.delete(key) }
  async listKeys() { return [...this.map.keys()] }
}

function makeApi() {
  const db = new FakeDatabase()
  const source = <T extends { id: string }>(collection: string) => new HotboxDataSource<T>(db, collection)
  const api = createProjectApi({ bootstrap: 'boot-secret', db, source, clock: { now: () => 1_000_000_000_000 }, ids: new UlidGenerator(), auth: createMemoryAuthFacade() })
  const call = (action: string, body: Record<string, unknown> = {}, opts: { cookie?: string; headers?: Record<string, string> } = {}): Promise<ApiResult> => {
    const headers: Record<string, string> = { ...opts.headers }
    if (opts.cookie) headers.cookie = `better-auth.session_token=${opts.cookie}`
    const req: NormalizedRequest = { method: 'POST', action, query: {}, headers, cookies: opts.cookie ? { 'better-auth.session_token': opts.cookie } : {}, body }
    return api(req)
  }
  return { call }
}

async function login(): Promise<{ call: ReturnType<typeof makeApi>['call']; sid: string }> {
  const ctx = makeApi()
  const setup = await ctx.call('setup', { bootstrap: 'boot-secret', account: 'admin@test.dev', password: 'admin123' })
  assert.equal(setup.status, 200)
  const sid = setup.cookies?.find((c) => c.name === 'better-auth.session_token')?.value ?? ''
  assert.ok(sid)
  return { call: ctx.call, sid }
}

test('同键同体：第二次命中重放，不产生第二条记录', async () => {
  const { call, sid } = await login()
  const headers = { 'idempotency-key': 'ledger-cat-0001' }
  const body = { name: '决策', description: '拍板口径，summary 一句话' }
  const first = await call('ledger.category.add', body, { cookie: sid, headers })
  assert.equal(first.status, 200)
  const second = await call('ledger.category.add', body, { cookie: sid, headers })
  assert.equal(second.status, 200)
  assert.equal(second.headers?.['idempotent-replayed'], 'true')
  assert.deepEqual(second.body, first.body)
  const categories = await call('ledger.categories', {}, { cookie: sid })
  assert.equal((categories.body as { categories: unknown[] }).categories.length, 1)
})

test('同键异体：422，第一次的结果保持不变', async () => {
  const { call, sid } = await login()
  const headers = { 'idempotency-key': 'ledger-cat-0002' }
  await call('ledger.category.add', { name: '决策', description: '甲' }, { cookie: sid, headers })
  const bad = await call('ledger.category.add', { name: '决策', description: '乙' }, { cookie: sid, headers })
  assert.equal(bad.status, 422)
  const categories = await call('ledger.categories', {}, { cookie: sid })
  assert.equal((categories.body as { categories: { description: string }[] }).categories[0]!.description, '甲')
})

test('写流水：同键重试只落一条，不同键正常追加', async () => {
  const { call, sid } = await login()
  await call('ledger.category.add', { name: '报价', description: '价格口径' }, { cookie: sid })
  const body = { projectId: 'global', category: '报价', summary: '铜线 2.5 平方' }
  const a = await call('ledger.append', body, { cookie: sid, headers: { 'idempotency-key': 'ledger-append-0001' } })
  const b = await call('ledger.append', body, { cookie: sid, headers: { 'idempotency-key': 'ledger-append-0001' } })
  assert.equal(a.status, 200)
  assert.equal(b.headers?.['idempotent-replayed'], 'true')
  // 重放走 JSON 往返：undefined 字段会消失，按业务主键断言"是同一条"
  assert.equal((b.body as { id: string }).id, (a.body as { id: string }).id)
  const list = await call('ledger.search', { projectId: 'global' }, { cookie: sid })
  assert.equal((list.body as { entries: unknown[] }).entries.length, 1)
  await call('ledger.append', { ...body, summary: '开关面板' }, { cookie: sid, headers: { 'idempotency-key': 'ledger-append-0002' } })
  const after = await call('ledger.search', { projectId: 'global' }, { cookie: sid })
  assert.equal((after.body as { entries: unknown[] }).entries.length, 2)
})
