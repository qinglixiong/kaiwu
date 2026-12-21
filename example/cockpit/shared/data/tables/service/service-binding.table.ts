/** 历史兼容：旧项目↔服务关联表，已停止写入；仅供迁移回填读取。 */
import type { ServiceBinding } from '../../../domain/types.ts'
import { defineTable } from '@kernel/domain/relational.ts'

export const table = defineTable<ServiceBinding>({
  collection: 'bindings',
  lifecycle: 'legacy',
  schema: {
    table: 'service_bindings',
    columns: [
      { field: 'projectId', col: 'project_id', type: 'TEXT', filter: true, order: true },
      { field: 'serviceId', col: 'service_id', type: 'TEXT', filter: true },
      { field: 'note', col: 'note', type: 'TEXT' },
      { field: 'createdAt', col: 'created_at', type: 'INTEGER' },
      { field: 'updatedAt', col: 'updated_at', type: 'INTEGER', order: true },
    ],
    ddl: [
      `CREATE INDEX IF NOT EXISTS idx_bindings_project ON service_bindings (project_id)`,
      `CREATE INDEX IF NOT EXISTS idx_bindings_service ON service_bindings (service_id)`,
    ],
  },
  intFields: ['createdAt', 'updatedAt'],
})
