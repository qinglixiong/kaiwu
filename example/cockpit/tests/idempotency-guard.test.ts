/** 幂等守卫：写请求带 Idempotency-Key 只执行一次；冲突/执行中/坏键都给出明确状态码。 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { KeyValueStore, NormalizedRequest, ApiResult } from '@kernel/ports/server.ts'
import { createIdempotencyGuard } from '../shared/app/server-idempotency.ts'
import { beginIdempotency, fingerprintPayload } from '@kernel/domain/idempotency.ts'
import { MemSource } from './_mem-source.ts'
import { createDashboardService } from '../shared/app/service.ts'
import { ConflictError } from '@kernel/domain/consistency.ts'
import { UlidGenerator } from '@kernel/defaults/id.ts'
import type { Clock } from '@kernel/ports/clock.ts'
import type { LedgerCategoryReg, LedgerEntry } from '../shared/domain/types.ts'

function kv(): KeyValueStore & { size(): number } {
  const map = new Map<string, string>()
  return {
    async get(k) { return map.get(k) ?? null },
    set(k, v) { map.set(k, v) },
    delete(k) { map.delete(k) },
    async listKeys() { return [...map.keys()] },
    size() { return map.size },
  }
}

function req(patch: Partial<NormalizedRequest> = {}): NormalizedRequest {
  return { method: 'POST', action: 'rpc', query: {}, headers: {}, cookies: {}, body: { method: 'ledger.append', input: { summary: 'x' } }, ...patch }
}

const clock: Clock = { now: () => 1_700_000_000_000 }

test('无幂等键 / 读方法：每次都执行，不占存储', async () => {
  const db = kv()
  const guard = createIdempotencyGuard({ db, clock })
  let runs = 0
  const run = async (): Promise<ApiResult> => { runs += 1; return { status: 200, body: { runs } } }
  await guard(req(), 'actor:ai', run)
  await guard(req(), 'actor:ai', run)
  assert.equal(runs, 2)
  await guard(req({ method: 'GET', headers: { 'idempotency-key': 'key-00000001' } }), 'actor:ai', run)
  assert.equal(runs, 3)
  assert.equal(db.size(), 0)
})

test('同键同体：只执行一次，第二次原样重放并标注', async () => {
  const db = kv()
  const guard = createIdempotencyGuard({ db, clock })
  let runs = 0
  const run = async (): Promise<ApiResult> => { runs += 1; return { status: 200, body: { id: 'l1', runs } } }
  const headers = { 'idempotency-key': 'key-00000001' }
  const first = await guard(req({ headers }), 'actor:ai', run)
  const second = await guard(req({ headers }), 'actor:ai', run)
  assert.equal(runs, 1)
  assert.deepEqual(second.body, first.body)
  assert.equal(second.headers?.['idempotent-replayed'], 'true')
  assert.equal(second.status, 200)
})

test('同键异体：422，不改动首次结果', async () => {
  const db = kv()
  const guard = createIdempotencyGuard({ db, clock })
  let runs = 0
  const run = async (): Promise<ApiResult> => { runs += 1; return { status: 200, body: { ok: true } } }
  const headers = { 'idempotency-key': 'key-00000002' }
  await guard(req({ headers }), 'actor:ai', run)
  const conflict = await guard(req({ headers, body: { method: 'ledger.append', input: { summary: 'y' } } }), 'actor:ai', run)
  assert.equal(conflict.status, 422)
  assert.equal(runs, 1)
})

test('首次仍在执行：409 + retry-after，不并发执行', async () => {
  const db = kv()
  const guard = createIdempotencyGuard({ db, clock })
  const body = req().body
  const record = beginIdempotency({ scope: 'actor:ai:rpc:POST', key: 'key-00000003', fingerprint: fingerprintPayload(body), now: clock.now() })
  db.set(`hs_idem_${record.id}`, JSON.stringify(record))
  let runs = 0
  const result = await guard(req({ headers: { 'idempotency-key': 'key-00000003' } }), 'actor:ai', async () => { runs += 1; return { status: 200, body: {} } })
  assert.equal(result.status, 409)
  assert.equal(result.headers?.['retry-after'], '1')
  assert.equal(runs, 0)
})

test('执行失败：释放占位，同一个键可以重试真正失败的请求', async () => {
  const db = kv()
  const guard = createIdempotencyGuard({ db, clock })
  const headers = { 'idempotency-key': 'key-00000004' }
  let runs = 0
  const failing = async (): Promise<ApiResult> => { runs += 1; throw new Error('写库失败') }
  await assert.rejects(() => guard(req({ headers }), 'actor:ai', failing), /写库失败/)
  assert.equal(db.size(), 0)
  const ok = await guard(req({ headers }), 'actor:ai', async () => { runs += 1; return { status: 201, body: { id: 'l2' } } })
  assert.equal(ok.status, 201)
  assert.equal(runs, 2)
})

test('坏键：400，不执行也不落库', async () => {
  const db = kv()
  const guard = createIdempotencyGuard({ db, clock })
  let runs = 0
  const result = await guard(req({ headers: { 'idempotency-key': 'short' } }), 'actor:ai', async () => { runs += 1; return { status: 200, body: {} } })
  assert.equal(result.status, 400)
  assert.equal(runs, 0)
  assert.equal(db.size(), 0)
})

test('不同作用域同键：互不影响（跨用户/跨 rpc 方法不撞键）', async () => {
  const db = kv()
  const guard = createIdempotencyGuard({ db, clock })
  let runs = 0
  const run = async (): Promise<ApiResult> => { runs += 1; return { status: 200, body: { runs } } }
  const headers = { 'idempotency-key': 'key-00000005' }
  await guard(req({ headers }), 'actor:ai:rpc:ledger.append', run)
  await guard(req({ headers }), 'actor:ai:rpc:task.create', run)
  assert.equal(runs, 2)
})

test('流水状态推进：版本自增，陈旧版本写直接 409', async () => {
  let t = 0
  const ledger = new MemSource<LedgerEntry>()
  const svc = createDashboardService({
    projects: new MemSource(), tasks: new MemSource(), leases: new MemSource(), decisions: new MemSource(),
    statuses: new MemSource(), workspaces: new MemSource(), logs: new MemSource(), services: new MemSource(),
    serviceHistory: new MemSource(), configs: new MemSource(), credentials: new MemSource(), helpdocs: new MemSource(),
    controlplanes: new MemSource(), runtimeIds: new MemSource(), ledger,
    ledgerCategories: new MemSource<LedgerCategoryReg>(), artifacts: new MemSource(),
    ids: new UlidGenerator(), clock: { now: () => (t += 1000) },
  } as never)
  await svc.addLedgerCategory('任务待办', '任务卡压缩')
  const entry = await svc.appendLedger({ projectId: 'global', category: '任务待办', summary: 'a', status: 'open' })
  const read = (await ledger.get(entry.id))!
  const saved = await svc.setLedgerStatus(entry.id, 'doing')
  assert.equal(saved.version, (read.version ?? 1) + 1)
  // 两个会话从同一版本出发：后到的那个必须显式冲突，而不是悄悄覆盖
  await assert.rejects(
    () => ledger.save({ ...read, status: 'done' }, { expectVersion: read.version ?? 1 }),
    (error: unknown) => error instanceof ConflictError && error.status === 409,
  )
  assert.equal((await ledger.get(entry.id))!.status, 'doing')
})
