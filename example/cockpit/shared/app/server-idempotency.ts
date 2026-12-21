/**
 * 幂等守卫（应用壳）：把内核纯规则接到存储上，写请求带 `Idempotency-Key` 时只执行一次。
 *
 * 存储形态：有 SqlStore → `idempotency_keys` 表（主键唯一，抢锁靠唯一约束）；
 * 无 SqlStore（KV 部署）→ `hs_idem_<id>` 键，读到写之间无原子抢锁，退化为"先查再执行"（尽力而为，注释写明）。
 */
import type { SqlStore, NormalizedRequest, ApiResult } from '@kernel/ports/server.ts'
import type { KeyValueStore } from './generated/project.generated.ts'
import type { Clock } from '@kernel/ports/clock.ts'
import {
  beginIdempotency,
  completeIdempotency,
  decideIdempotency,
  fingerprintPayload,
  idempotencyExpired,
  isWriteMethod,
  IDEMPOTENCY_HEADER,
  IDEMPOTENCY_TTL_MS,
  type IdempotencyRecord,
} from '@kernel/domain/idempotency.ts'

export interface IdempotencyStore {
  get(id: string): Promise<IdempotencyRecord | null>
  claim(record: IdempotencyRecord): Promise<{ claimed: boolean; record?: IdempotencyRecord }>
  complete(id: string, response: string, statusCode: number, now: number): Promise<void>
  release(id: string): Promise<void>
  sweep(now: number): Promise<void>
}

export function createSqlIdempotencyStore(sql: SqlStore): IdempotencyStore {
  return {
    async get(id) {
      const rows = await sql.exec('SELECT * FROM idempotency_keys WHERE id = ?', [id])
      const row = rows[0]
      if (!row) return null
      return {
        id: String(row['id']),
        scope: String(row['scope'] ?? ''),
        fingerprint: String(row['fingerprint'] ?? ''),
        status: row['status'] === 'done' ? 'done' : 'inflight',
        response: row['response'] == null ? undefined : String(row['response']),
        statusCode: row['status_code'] == null ? undefined : Number(row['status_code']),
        at: Number(row['at'] ?? 0),
        expiresAt: Number(row['expires_at'] ?? 0),
      }
    },
    async claim(record) {
      const existing = await this.get(record.id)
      if (existing && !idempotencyExpired(existing, record.at)) return { claimed: false, record: existing }
      if (existing) {
        // 过期记录可以按新请求重占：用 expires_at 做条件，避免与前一个清理者重复抢
        const taken = await sql.exec(
          `UPDATE idempotency_keys SET scope = ?, fingerprint = ?, status = 'inflight', response = NULL, status_code = NULL, at = ?, expires_at = ? WHERE id = ? AND expires_at <= ? RETURNING id`,
          [record.scope, record.fingerprint, record.at, record.expiresAt, record.id, record.at],
        )
        if (taken.length) return { claimed: true }
        return { claimed: false, record: (await this.get(record.id)) ?? undefined }
      }
      const inserted = await sql.exec(
        `INSERT INTO idempotency_keys (id, scope, fingerprint, status, at, expires_at) VALUES (?, ?, ?, 'inflight', ?, ?) ON CONFLICT(id) DO NOTHING RETURNING id`,
        [record.id, record.scope, record.fingerprint, record.at, record.expiresAt],
      )
      if (inserted.length) return { claimed: true }
      return { claimed: false, record: (await this.get(record.id)) ?? undefined }
    },
    async complete(id, response, statusCode, now) {
      await sql.exec(
        `UPDATE idempotency_keys SET status = 'done', response = ?, status_code = ?, at = ? WHERE id = ?`,
        [response, statusCode, now, id],
      )
    },
    async release(id) {
      await sql.exec(`DELETE FROM idempotency_keys WHERE id = ?`, [id])
    },
    async sweep(now) {
      await sql.exec(`DELETE FROM idempotency_keys WHERE expires_at <= ?`, [now])
    },
  }
}

export function createKvIdempotencyStore(db: KeyValueStore): IdempotencyStore {
  const key = (id: string) => `hs_idem_${id}`
  const parse = (raw: string | null): IdempotencyRecord | null => {
    if (!raw) return null
    try {
      const v = JSON.parse(raw) as IdempotencyRecord
      return v && typeof v.id === 'string' ? v : null
    } catch {
      return null
    }
  }
  return {
    async get(id) {
      return parse(await db.get(key(id)))
    },
    async claim(record) {
      // KV 无原子条件写：先读后写，极端并发下可能双执行；SQL 部署走上面的唯一约束抢锁
      const existing = await this.get(record.id)
      if (existing && !idempotencyExpired(existing, record.at)) return { claimed: false, record: existing }
      db.set(key(record.id), JSON.stringify(record))
      return { claimed: true }
    },
    async complete(id, response, statusCode, now) {
      const existing = await this.get(id)
      if (!existing) return
      const next = completeIdempotency(existing, response, statusCode, now)
      db.set(key(id), JSON.stringify(next))
    },
    async release(id) {
      db.delete(key(id))
    },
    async sweep(now) {
      for (const k of await db.listKeys()) {
        if (!k.startsWith('hs_idem_')) continue
        const record = parse(await db.get(k))
        if (record && idempotencyExpired(record, now)) db.delete(k)
      }
    },
  }
}

export interface IdempotencyGuardDeps {
  sql?: SqlStore
  db: KeyValueStore
  clock: Clock
}

/**
 * 写请求包装器：
 * - 无 `Idempotency-Key` 或读方法 → 直接执行；
 * - 同键同体已完成 → 原样重放（响应头 `idempotent-replayed: true`）；
 * - 同键同体仍在执行 → 409 + `retry-after: 1`；
 * - 同键不同体 → 422（用法错误）；
 * - 执行抛错 → 释放占位，允许调用方用同一个键重试真正失败的请求。
 */
export function createIdempotencyGuard(deps: IdempotencyGuardDeps) {
  const store: IdempotencyStore = deps.sql ? createSqlIdempotencyStore(deps.sql) : createKvIdempotencyStore(deps.db)
  return async function runOnce(
    req: NormalizedRequest,
    scopeLabel: string,
    run: () => Promise<ApiResult>,
  ): Promise<ApiResult> {
    const key = (req.headers[IDEMPOTENCY_HEADER] ?? '').trim()
    if (!isWriteMethod(req.method) || !key) return run()
    const now = deps.clock.now()
    const scope = `${scopeLabel}:${req.action}:${req.method.toUpperCase()}`
    let record: IdempotencyRecord
    try {
      record = beginIdempotency({ scope, key, fingerprint: fingerprintPayload(req.body), now, ttlMs: IDEMPOTENCY_TTL_MS })
    } catch (error) {
      return { status: 400, body: { error: error instanceof Error ? error.message : String(error) } }
    }
    const existing = await store.get(record.id)
    const decision = decideIdempotency(existing, record.fingerprint, now)
    if (decision.kind === 'replay') {
      const replay: IdempotencyRecord = decision.record
      const body = replay.response ? safeParse(replay.response) : null
      return { status: replay.statusCode ?? 200, body, headers: { 'idempotent-replayed': 'true' } }
    }
    if (decision.kind === 'in-flight') {
      return { status: 409, body: { error: '同一幂等键的请求正在处理，请稍后重试' }, headers: { 'retry-after': '1' } }
    }
    if (decision.kind === 'mismatch') {
      return { status: 422, body: { error: '同一幂等键对应了不同的请求体，请换一个键' } }
    }
    const claim = await store.claim(record)
    if (!claim.claimed) {
      const current = claim.record
      if (!current) return { status: 409, body: { error: '同一幂等键的请求正在处理，请稍后重试' }, headers: { 'retry-after': '1' } }
      const raced = decideIdempotency(current, record.fingerprint, now)
      if (raced.kind === 'replay') {
        return { status: raced.record.statusCode ?? 200, body: raced.record.response ? safeParse(raced.record.response) : null, headers: { 'idempotent-replayed': 'true' } }
      }
      if (raced.kind === 'mismatch') return { status: 422, body: { error: '同一幂等键对应了不同的请求体，请换一个键' } }
      return { status: 409, body: { error: '同一幂等键的请求正在处理，请稍后重试' }, headers: { 'retry-after': '1' } }
    }
    try {
      const result = await run()
      // 只缓存可重放的 JSON 结果；文本响应（如导出）不缓存，直接给
      if (!result.text) {
        await store.complete(record.id, JSON.stringify(result.body ?? null), result.status, deps.clock.now())
      } else {
        await store.release(record.id)
      }
      void store.sweep(now).catch(() => {})
      return result
    } catch (error) {
      await store.release(record.id)
      throw error
    }
  }
}

function safeParse(text: string): unknown {
  try { return JSON.parse(text) } catch { return text }
}
