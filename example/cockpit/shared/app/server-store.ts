/**
 * 壳存储逻辑：AI 令牌读写——SQL 真表优先，KV 回退（审计已独立到 server-audit.ts 的事件存储）。
 */

import { createHash } from 'node:crypto'
import type { Clock } from '@kernel/ports/clock.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { KeyValueStore, SqlStore } from '@kernel/ports/server.ts'
import type { AiToken } from './generated/project.generated.ts'
import { isActive } from './generated/project.generated.ts'

const TOKEN_PREFIX = 'hs_auth_token_'
export interface AuditAuth {
  label: string | undefined
}

export function rowToToken(row: Record<string, unknown>): AiToken {
  const raw = String(row.token)
  return {
    token: raw,
    prefix: row.prefix == null ? tokenPrefix(raw) : String(row.prefix),
    note: String(row.note ?? ''),
    createdAt: Number(row.created_at),
    expiresAt: Number(row.expires_at),
    scope: String(row.scope ?? 'write') === 'read' ? 'read' : 'write',
    lastUsedAt: row.last_used_at == null ? undefined : Number(row.last_used_at),
  }
}

/**
 * 令牌落库形态：只存 sha256 哈希，明文只在创建那一次返回。
 * 历史行仍是明文——读取命中后原地升级（升级失败不影响本次使用）。
 */
export function tokenHash(token: string): string {
  return `sha256:${createHash('sha256').update(token).digest('hex')}`
}

/** 展示用前缀：够辨认是哪把钥匙，又不足以还原明文。 */
export function tokenPrefix(token: string): string {
  return token.length <= 14 ? `${token.slice(0, 6)}…` : `${token.slice(0, 12)}…`
}

function isHashed(token: string): boolean {
  return token.startsWith('sha256:')
}

export async function readAiToken(sql: SqlStore | undefined, db: KeyValueStore, token: string, clock: Clock): Promise<AiToken | null> {
  const now = clock.now()
  if (sql) {
    const hash = tokenHash(token)
    let rows = await sql.exec('SELECT token, prefix, note, created_at, expires_at, scope, last_used_at FROM ai_tokens WHERE token = ?', [hash])
    if (!rows[0] && !isHashed(token)) {
      // 存量明文行：命中后升级为哈希（一次写入，之后不再以明文存在）
      rows = await sql.exec('SELECT token, prefix, note, created_at, expires_at, scope, last_used_at FROM ai_tokens WHERE token = ?', [token])
      if (rows[0]) {
        await sql.exec('UPDATE ai_tokens SET token = ?, prefix = ? WHERE token = ?', [hash, tokenPrefix(token), token]).catch(() => undefined)
      }
    }
    const record = rows[0] ? rowToToken(rows[0]) : null
    if (!record || !isActive(record, now)) return null
    // 使用痕迹：最多 5 分钟写一次，避免每次调用都打库
    if (!record.lastUsedAt || now - record.lastUsedAt > 5 * 60 * 1000) {
      await sql.exec('UPDATE ai_tokens SET last_used_at = ? WHERE token = ?', [now, record.token]).catch(() => undefined)
      record.lastUsedAt = now
    }
    return record
  }
  const hash = tokenHash(token)
  let raw = await db.get(TOKEN_PREFIX + hash)
  if (!raw && !isHashed(token)) raw = await db.get(TOKEN_PREFIX + token)
  if (!raw) return null
  const record = JSON.parse(raw) as AiToken
  return isActive(record, now) ? record : null
}

export async function listAiTokens(sql: SqlStore | undefined, db: KeyValueStore): Promise<AiToken[]> {
  if (sql) {
    const rows = await sql.exec('SELECT token, prefix, note, created_at, expires_at, scope, last_used_at FROM ai_tokens ORDER BY created_at DESC')
    return rows.map(rowToToken)
  }
  const keys = await db.listKeys()
  const out: AiToken[] = []
  for (const key of keys) {
    if (!key.startsWith(TOKEN_PREFIX)) continue
    const raw = await db.get(key)
    if (!raw) continue
    try {
      out.push(JSON.parse(raw) as AiToken)
    } catch {
      // 跳过脏键
    }
  }
  return out.sort((a, b) => b.createdAt - a.createdAt)
}

export async function saveAiToken(sql: SqlStore | undefined, db: KeyValueStore, record: AiToken): Promise<void> {
  const secret = record.token
  const stored: AiToken = {
    ...record,
    token: tokenHash(secret),
    prefix: record.prefix ?? tokenPrefix(secret),
    scope: record.scope ?? 'write',
  }
  if (sql) {
    await sql.exec(
      'INSERT INTO ai_tokens (token, prefix, note, created_at, expires_at, scope, last_used_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [stored.token, stored.prefix, stored.note, stored.createdAt, stored.expiresAt, stored.scope, stored.lastUsedAt ?? null],
    )
    return
  }
  db.set(TOKEN_PREFIX + stored.token, JSON.stringify(stored))
}

/** 撤销：接受哈希（列表返回的就是它）或历史明文，两种都删干净。 */
export async function revokeAiToken(sql: SqlStore | undefined, db: KeyValueStore, token: string): Promise<void> {
  const candidates = [...new Set([token, tokenHash(token)])]
  if (sql) {
    for (const candidate of candidates) await sql.exec('DELETE FROM ai_tokens WHERE token = ?', [candidate])
    return
  }
  for (const candidate of candidates) db.delete(TOKEN_PREFIX + candidate)
}
