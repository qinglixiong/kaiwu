/**
 * 壳自管表：通用关系元组（relations）。
 * 形状与 `@kernel/domain/relations.ts` 一致：`(user, relation, object)`，都是 `类型:标识`。
 * 驾驶舱的"项目成员"只是其中一种关系（`user:u1 —member→ project:p1`），内核不认识具体业务。
 */
import type { Entity } from '@kernel/ports/data-source.ts'
import { defineTable } from '@kernel/domain/relational.ts'

interface RelationRow extends Entity {
  user: string
  relation: string
  object: string
  createdAt: number
  createdBy?: string
}

export const table = defineTable<RelationRow>({
  schema: {
    table: 'relations',
    columns: [
      { field: 'user', col: 'user_id', type: 'TEXT', notNull: true, filter: true },
      { field: 'relation', col: 'relation', type: 'TEXT', notNull: true, filter: true },
      { field: 'object', col: 'object_id', type: 'TEXT', notNull: true, filter: true },
      { field: 'createdAt', col: 'created_at', type: 'INTEGER', notNull: true },
      { field: 'createdBy', col: 'created_by', type: 'TEXT' },
    ],
    ddl: [
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_relations_triple ON relations (user_id, relation, object_id)`,
      `CREATE INDEX IF NOT EXISTS idx_relations_object ON relations (object_id, relation)`,
    ],
  },
  intFields: ['createdAt'],
})