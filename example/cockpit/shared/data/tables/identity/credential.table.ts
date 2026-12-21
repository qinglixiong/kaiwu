/** 历史兼容：旧全局凭据表，已停止写入；保留给迁移与旧数据读取。 */
import type { Credential } from '../../../domain/types.ts'
import { defineTable } from '@kernel/domain/relational.ts'

export const table = defineTable<Credential>({
  collection: 'credentials',
  lifecycle: 'legacy',
  schema: {
    table: 'credentials',
    columns: [
      { field: 'name', col: 'name', type: 'TEXT' },
      { field: 'kind', col: 'kind', type: 'TEXT', filter: true },
      { field: 'level', col: 'level', type: 'TEXT', filter: true },
      { field: 'scope', col: 'scope', type: 'TEXT', filter: true },
      { field: 'value', col: 'value', type: 'TEXT' },
      { field: 'fingerprint', col: 'fingerprint', type: 'TEXT' },
      { field: 'rotatable', col: 'rotatable', type: 'INTEGER' },
      { field: 'rotatedAt', col: 'rotated_at', type: 'INTEGER' },
      { field: 'expiresAt', col: 'expires_at', type: 'INTEGER' },
      { field: 'note', col: 'note', type: 'TEXT' },
      { field: 'createdAt', col: 'created_at', type: 'INTEGER', order: true },
      { field: 'updatedAt', col: 'updated_at', type: 'INTEGER', order: true },
    ],
    ddl: [
      `CREATE INDEX IF NOT EXISTS idx_credentials_scope ON credentials (scope)`,
      `CREATE INDEX IF NOT EXISTS idx_credentials_level ON credentials (level)`,
    ],
  },
  boolFields: ['rotatable'],
  intFields: ['rotatedAt', 'expiresAt', 'createdAt', 'updatedAt'],
})
