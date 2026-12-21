/** 帮助文档原子：默认种子在代码，关系表只存覆盖/自建/墓碑增量。 */
import type { HelpAtom } from '../../../domain/types.ts'
import { defineTable } from '@kernel/domain/relational.ts'

export const table = defineTable<HelpAtom>({
  collection: 'help_atoms',
  schema: {
    table: 'help_atoms',
    columns: [
      { field: 'parentId', col: 'parent_id', type: 'TEXT', filter: true },
      { field: 'scope', col: 'scope', type: 'TEXT', filter: true },
      { field: 'order', col: 'sort_order', type: 'INTEGER', order: true },
      { field: 'title', col: 'title', type: 'TEXT' },
      { field: 'content', col: 'content', type: 'TEXT' },
      { field: 'audience', col: 'audience', type: 'TEXT', filter: true },
      { field: 'deleted', col: 'deleted', type: 'INTEGER', filter: true },
      { field: 'updatedAt', col: 'updated_at', type: 'INTEGER', order: true },
    ],
    ddl: [`CREATE INDEX IF NOT EXISTS idx_help_atoms_parent ON help_atoms (parent_id, sort_order)`],
  },
  boolFields: ['deleted'],
  intFields: ['order', 'updatedAt'],
})
