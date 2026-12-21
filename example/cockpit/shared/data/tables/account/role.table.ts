/** 壳自管表：角色定义（roles）；账号域 RBAC 直接使用 SqlStore。 */
import type { Entity } from '@kernel/ports/data-source.ts'
import { defineTable } from '@kernel/domain/relational.ts'

interface RoleRow extends Entity {
  name: string
  description: string
  builtin: number
  createdAt: number
  updatedAt: number
}

export const table = defineTable<RoleRow>({
  schema: {
    table: 'roles',
    columns: [
      { field: 'name', col: 'name', type: 'TEXT', notNull: true },
      { field: 'description', col: 'description', type: 'TEXT', notNull: true, default: "''" },
      { field: 'builtin', col: 'builtin', type: 'INTEGER', notNull: true, default: '0' },
      { field: 'createdAt', col: 'created_at', type: 'INTEGER', notNull: true },
      { field: 'updatedAt', col: 'updated_at', type: 'INTEGER', notNull: true },
    ],
  },
})
