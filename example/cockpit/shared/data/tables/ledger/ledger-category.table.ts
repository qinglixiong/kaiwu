/** 流水类别注册：写入与检索前先读的协作契约表。 */
import type { LedgerCategoryReg } from '../../../domain/types.ts'
import { defineTable } from '@kernel/domain/relational.ts'

export const table = defineTable<LedgerCategoryReg>({
  collection: 'ledgerreg',
  schema: {
    table: 'ledger_categories',
    columns: [
      { field: 'name', col: 'name', type: 'TEXT' },
      { field: 'description', col: 'description', type: 'TEXT' },
      { field: 'rule', col: 'rule', type: 'TEXT' },
      { field: 'updatedAt', col: 'updated_at', type: 'INTEGER', order: true },
    ],
  },
  jsonFields: ['rule'],
  intFields: ['updatedAt'],
})
