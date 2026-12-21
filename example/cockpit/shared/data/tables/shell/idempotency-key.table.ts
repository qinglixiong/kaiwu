/** 壳自管表：幂等键记录（同一键重放返回首次响应；in-flight 短锁 + TTL 过期）。 */
import type { Entity } from '@kernel/ports/data-source.ts'
import { defineTable } from '@kernel/domain/relational.ts'

interface IdempotencyRow extends Entity {
  scope: string
  fingerprint: string
  status: string
  response: string | null
  status_code: number | null
  at: number
  expires_at: number
}

export const table = defineTable<IdempotencyRow>({
  schema: {
    table: 'idempotency_keys',
    columns: [
      { field: 'scope', col: 'scope', type: 'TEXT', notNull: true },
      { field: 'fingerprint', col: 'fingerprint', type: 'TEXT', notNull: true },
      { field: 'status', col: 'status', type: 'TEXT', notNull: true, default: "'inflight'" },
      { field: 'response', col: 'response', type: 'TEXT' },
      { field: 'status_code', col: 'status_code', type: 'INTEGER' },
      { field: 'at', col: 'at', type: 'INTEGER', notNull: true, order: true },
      { field: 'expires_at', col: 'expires_at', type: 'INTEGER', notNull: true },
    ],
    ddl: [
      `CREATE INDEX IF NOT EXISTS idx_idem_expires ON idempotency_keys (expires_at)`,
      `CREATE INDEX IF NOT EXISTS idx_idem_scope_at ON idempotency_keys (scope, at DESC)`,
    ],
  },
  intFields: ['at', 'expires_at', 'status_code'],
})
