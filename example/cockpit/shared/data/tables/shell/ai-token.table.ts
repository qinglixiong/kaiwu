/**
 * 壳自管表：AI 访问令牌。
 * 不走 DataSource（server-store 直接使用 SqlStore），声明在这里统一参与建表与漂移检查。
 */
import type { Entity } from '@kernel/ports/data-source.ts'
import { defineTable } from '@kernel/domain/relational.ts'

interface AiTokenRow extends Entity {
  token: string
  prefix?: string
  note: string
  createdAt: number
  expiresAt: number
  scope?: string
  lastUsedAt?: number
}

export const table = defineTable<AiTokenRow>({
  schema: {
    table: 'ai_tokens',
    primaryKey: 'token',
    columns: [
      { field: 'token', col: 'token', type: 'TEXT' },
      { field: 'prefix', col: 'prefix', type: 'TEXT' },
      { field: 'note', col: 'note', type: 'TEXT', notNull: true, default: "''" },
      { field: 'createdAt', col: 'created_at', type: 'INTEGER', notNull: true },
      { field: 'expiresAt', col: 'expires_at', type: 'INTEGER', notNull: true },
      { field: 'scope', col: 'scope', type: 'TEXT' },
      { field: 'lastUsedAt', col: 'last_used_at', type: 'INTEGER' },
    ],
  },
  intFields: ['createdAt', 'expiresAt', 'lastUsedAt'],
})
