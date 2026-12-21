/** 壳自管表：项目级注册/登录策略（project_policies）；由 account-admin 直接使用 SqlStore。 */
import type { Entity } from '@kernel/ports/data-source.ts'
import { defineTable } from '@kernel/domain/relational.ts'

interface ProjectPolicyRow extends Entity {
  registrationMode: string
  emailMode: string
  phoneMode: string
  securityQuestion: number
  updatedAt: number
}

export const table = defineTable<ProjectPolicyRow>({
  schema: {
    table: 'project_policies',
    columns: [
      { field: 'registrationMode', col: 'registration_mode', type: 'TEXT', notNull: true, default: "'closed'" },
      { field: 'emailMode', col: 'email_mode', type: 'TEXT', notNull: true, default: "'optional'" },
      { field: 'phoneMode', col: 'phone_mode', type: 'TEXT', notNull: true, default: "'off'" },
      { field: 'securityQuestion', col: 'security_question', type: 'INTEGER', notNull: true, default: '0' },
      { field: 'updatedAt', col: 'updated_at', type: 'INTEGER', notNull: true },
    ],
  },
})
