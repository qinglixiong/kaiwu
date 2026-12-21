/** 服务变更史：每次变更追加改前快照。 */
import type { ServiceHistory } from '../../../domain/types.ts'
import { defineTable } from '@kernel/domain/relational.ts'

export const table = defineTable<ServiceHistory>({
  collection: 'service_history',
  schema: {
    table: 'service_history',
    columns: [
      { field: 'projectId', col: 'project_id', type: 'TEXT', filter: true },
      { field: 'serviceId', col: 'service_id', type: 'TEXT', filter: true, order: true },
      { field: 'by', col: 'by', type: 'TEXT' },
      { field: 'at', col: 'at', type: 'INTEGER', order: true },
      { field: 'prev', col: 'prev', type: 'TEXT' },
    ],
    ddl: [`CREATE INDEX IF NOT EXISTS idx_service_history_sid ON service_history (service_id, at DESC)`],
  },
  jsonFields: ['prev'],
  intFields: ['at'],
})
