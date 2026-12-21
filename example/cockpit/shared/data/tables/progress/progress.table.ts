/** 开发过程进展：start/change/progress/handoff，只增不改。 */
import type { ProgressEntry } from '../../../domain/types.ts'
import { defineTable } from '@kernel/domain/relational.ts'

export const table = defineTable<ProgressEntry>({
  collection: 'progress',
  schema: {
    table: 'progress',
    columns: [
      { field: 'projectId', col: 'project_id', type: 'TEXT', filter: true },
      { field: 'at', col: 'at', type: 'INTEGER', filter: true, order: true },
      { field: 'actor', col: 'actor', type: 'TEXT' },
      { field: 'type', col: 'type', type: 'TEXT', filter: true },
      { field: 'taskId', col: 'task_id', type: 'TEXT', filter: true },
      { field: 'content', col: 'content', type: 'TEXT' },
      { field: 'nextStep', col: 'next_step', type: 'TEXT' },
      { field: 'leaseToken', col: 'lease_token', type: 'INTEGER' },
    ],
    ddl: [`CREATE INDEX IF NOT EXISTS idx_progress_project_at ON progress (project_id, at DESC)`],
  },
  intFields: ['at', 'leaseToken'],
})
