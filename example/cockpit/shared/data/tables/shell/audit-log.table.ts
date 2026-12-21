/** 壳自管表：审计事件（追加写、按索引可查询；不再由写入路径自动删除历史）。 */
import type { Entity } from '@kernel/ports/data-source.ts'
import { defineTable } from '@kernel/domain/relational.ts'

interface AuditRow extends Entity {
  at: number
  request_id: string
  actor_id: string | null
  actor_label: string
  actor_kind: string
  project_id: string | null
  action: string
  target_type: string | null
  target_id: string | null
  outcome: string
  status: number | null
  permission: string | null
  reason: string | null
  summary: string | null
  metadata: string | null
  ip: string | null
  user_agent: string | null
}

export const table = defineTable<AuditRow>({
  schema: {
    table: 'audit_log',
    columns: [
      { field: 'at', col: 'at', type: 'INTEGER', notNull: true, order: true },
      { field: 'request_id', col: 'request_id', type: 'TEXT', notNull: true, default: "''" },
      { field: 'actor_id', col: 'actor_id', type: 'TEXT' },
      { field: 'actor_label', col: 'actor_label', type: 'TEXT', notNull: true, default: "''" },
      { field: 'actor_kind', col: 'actor_kind', type: 'TEXT', notNull: true, default: "'session'" },
      { field: 'project_id', col: 'project_id', type: 'TEXT' },
      { field: 'action', col: 'action', type: 'TEXT', notNull: true },
      { field: 'target_type', col: 'target_type', type: 'TEXT' },
      { field: 'target_id', col: 'target_id', type: 'TEXT' },
      { field: 'outcome', col: 'outcome', type: 'TEXT', notNull: true, default: "'success'" },
      { field: 'status', col: 'status', type: 'INTEGER' },
      { field: 'permission', col: 'permission', type: 'TEXT' },
      { field: 'reason', col: 'reason', type: 'TEXT' },
      { field: 'summary', col: 'summary', type: 'TEXT' },
      { field: 'metadata', col: 'metadata', type: 'TEXT' },
      { field: 'ip', col: 'ip', type: 'TEXT' },
      { field: 'user_agent', col: 'user_agent', type: 'TEXT' },
    ],
    ddl: [
      `CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log (at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_audit_project_at ON audit_log (project_id, at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_audit_actor_at ON audit_log (actor_id, at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_audit_action_at ON audit_log (action, at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_audit_outcome_at ON audit_log (outcome, at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_audit_request ON audit_log (request_id)`,
    ],
  },
})
