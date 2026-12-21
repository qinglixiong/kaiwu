/** 用户表格视图偏好：按账号跨设备同步；id = ownerId + storageKey 编码，prefs 为视图快照偏好 JSON。 */
import type { UserTableViewRecord } from '../../../domain/types.ts'
import { defineTable } from '@kernel/domain/relational.ts'

export const table = defineTable<UserTableViewRecord>({
  collection: 'tableviews',
  schema: {
    table: 'table_views',
    columns: [
      { field: 'ownerId', col: 'owner_id', type: 'TEXT', filter: true },
      { field: 'storageKey', col: 'storage_key', type: 'TEXT', filter: true },
      { field: 'prefs', col: 'prefs', type: 'TEXT' },
      { field: 'updatedAt', col: 'updated_at', type: 'INTEGER', order: true },
    ],
    ddl: [
      `CREATE INDEX IF NOT EXISTS idx_table_views_owner_key ON table_views (owner_id, storage_key)`,
    ],
  },
  jsonFields: ['prefs'],
  intFields: ['updatedAt'],
})
