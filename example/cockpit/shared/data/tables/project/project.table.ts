/** 项目主表：项目的唯一主表，其余信息按项目挂载。 */
import type { Project } from '../../../domain/types.ts'
import { defineTable } from '@kernel/domain/relational.ts'

export const table = defineTable<Project>({
  collection: 'projects',
  schema: {
    table: 'projects',
    columns: [
      { field: 'name', col: 'name', type: 'TEXT' },
      { field: 'summary', col: 'summary', type: 'TEXT' },
      { field: 'repo', col: 'repo', type: 'TEXT' },
      { field: 'runtimeId', col: 'runtime_id', type: 'TEXT' },
      { field: 'archivedAt', col: 'archived_at', type: 'INTEGER' },
      { field: 'expiresAt', col: 'expires_at', type: 'INTEGER' },
      { field: 'createdAt', col: 'created_at', type: 'INTEGER', order: true },
      { field: 'updatedAt', col: 'updated_at', type: 'INTEGER', order: true },
    ],
  },
  intFields: ['expiresAt', 'createdAt', 'updatedAt', 'archivedAt'],
})
