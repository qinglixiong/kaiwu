/** 项目服务与凭据：按项目归属的子表，支持同能力多实例。 */
import type { ProjectService } from '../../../domain/types.ts'
import { defineTable } from '@kernel/domain/relational.ts'

export const table = defineTable<ProjectService>({
  collection: 'services',
  schema: {
    table: 'services',
    columns: [
      { field: 'projectId', col: 'project_id', type: 'TEXT', filter: true },
      { field: 'name', col: 'name', type: 'TEXT', filter: true },
      { field: 'kind', col: 'kind', type: 'TEXT', filter: true },
      { field: 'adapter', col: 'adapter', type: 'TEXT' },
      { field: 'note', col: 'note', type: 'TEXT' },
      { field: 'secret', col: 'secret', type: 'TEXT' },
      { field: 'status', col: 'status', type: 'TEXT', filter: true },
      { field: 'schemaVer', col: 'schema_ver', type: 'INTEGER' },
      { field: 'attrs', col: 'attrs', type: 'TEXT' },
      { field: 'expiresAt', col: 'expires_at', type: 'INTEGER' },
      { field: 'rotateAt', col: 'rotate_at', type: 'INTEGER' },
      { field: 'deletedAt', col: 'deleted_at', type: 'INTEGER', filter: true },
      { field: 'createdAt', col: 'created_at', type: 'INTEGER', order: true },
      { field: 'updatedAt', col: 'updated_at', type: 'INTEGER', order: true },
    ],
    ddl: [`CREATE INDEX IF NOT EXISTS idx_services_project ON services (project_id, updated_at DESC)`],
  },
  jsonFields: ['attrs'],
  intFields: ['schemaVer', 'expiresAt', 'rotateAt', 'deletedAt', 'createdAt', 'updatedAt'],
})
