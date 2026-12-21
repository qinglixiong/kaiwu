/** 交付物登记：只存引用与证据，不存整篇内容。 */
import type { Artifact } from '../../../domain/types.ts'
import { defineTable } from '@kernel/domain/relational.ts'

export const table = defineTable<Artifact>({
  collection: 'artifacts',
  schema: {
    table: 'artifacts',
    columns: [
      { field: 'projectId', col: 'project_id', type: 'TEXT', filter: true },
      { field: 'role', col: 'role', type: 'TEXT', filter: true },
      { field: 'kind', col: 'kind', type: 'TEXT', filter: true },
      { field: 'summary', col: 'summary', type: 'TEXT' },
      { field: 'uri', col: 'uri', type: 'TEXT' },
      { field: 'commit', col: 'commit_id', type: 'TEXT' },
      { field: 'checksum', col: 'checksum', type: 'TEXT' },
      { field: 'verdict', col: 'verdict', type: 'TEXT', filter: true },
      { field: 'evidence', col: 'evidence', type: 'TEXT' },
      { field: 'refIds', col: 'ref_ids', type: 'TEXT' },
      { field: 'requiresHuman', col: 'requires_human', type: 'INTEGER' },
      { field: 'createdAt', col: 'created_at', type: 'INTEGER', order: true },
      { field: 'updatedAt', col: 'updated_at', type: 'INTEGER', order: true },
    ],
    ddl: [
      `CREATE INDEX IF NOT EXISTS idx_artifacts_project_role ON artifacts (project_id, role)`,
      `CREATE INDEX IF NOT EXISTS idx_artifacts_created ON artifacts (created_at DESC)`,
    ],
  },
  jsonFields: ['evidence', 'refIds'],
  boolFields: ['requiresHuman'],
  intFields: ['createdAt', 'updatedAt'],
})
