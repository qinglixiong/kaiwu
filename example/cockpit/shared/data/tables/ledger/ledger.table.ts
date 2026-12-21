/** 信息流水：按项目分类的追加式主表。 */
import type { LedgerEntry } from '../../../domain/types.ts'
import { defineTable } from '@kernel/domain/relational.ts'

export const table = defineTable<LedgerEntry>({
  collection: 'ledger',
  schema: {
    table: 'ledger',
    columns: [
      { field: 'projectId', col: 'project_id', type: 'TEXT', filter: true },
      { field: 'category', col: 'category', type: 'TEXT', filter: true },
      { field: 'subject', col: 'subject', type: 'TEXT', filter: true },
      { field: 'summary', col: 'summary', type: 'TEXT' },
      { field: 'content', col: 'content', type: 'TEXT' },
      { field: 'by', col: 'by', type: 'TEXT' },
      { field: 'at', col: 'at', type: 'INTEGER', filter: true, order: true },
      { field: 'status', col: 'status', type: 'TEXT', filter: true },
      { field: 'refId', col: 'ref_id', type: 'TEXT', filter: true },
      { field: 'version', col: 'version', type: 'INTEGER', notNull: true, default: '1' },
    ],
    ddl: [
      `CREATE INDEX IF NOT EXISTS idx_ledger_project_at ON ledger (project_id, at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_ledger_cat_at ON ledger (category, at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_ledger_subject ON ledger (subject)`,
    ],
  },
  intFields: ['at'],
})
