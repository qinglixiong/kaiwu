/** 壳自管表：角色到权限点的关联（role_permissions）。 */
import type { Entity } from '@kernel/ports/data-source.ts'
import { defineTable } from '@kernel/domain/relational.ts'

interface RolePermissionRow extends Entity {
  roleId: string
  permission: string
}

export const table = defineTable<RolePermissionRow>({
  schema: {
    table: 'role_permissions',
    columns: [
      { field: 'roleId', col: 'role_id', type: 'TEXT', notNull: true },
      { field: 'permission', col: 'permission', type: 'TEXT', notNull: true },
    ],
    ddl: [`CREATE INDEX IF NOT EXISTS idx_role_permissions_role ON role_permissions (role_id)`],
  },
})
