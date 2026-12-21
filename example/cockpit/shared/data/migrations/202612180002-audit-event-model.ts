/**
 * 审计事件模型升级：旧 audit_log(at, action, by) → 完整事件字段。
 * 列由声明式同步（syncTableSchemas）先行补齐；本迁移只负责历史数据归位和移除旧列，幂等。
 */
import type { SchemaMigration } from '@kernel/domain/relational.ts'

export const migration: SchemaMigration = {
  id: '202612180002-audit-event-model',
  description: '审计升级为完整事件模型：回填 actor_label / outcome，移除旧 by 列',
  async up(sql) {
    const cols = await sql.exec(`PRAGMA table_info(audit_log)`)
    const hasBy = cols.some((c) => String(c['name'] ?? '') === 'by')
    if (!hasBy) return
    await sql.exec(`UPDATE audit_log SET actor_label = COALESCE(NULLIF(actor_label, ''), by, 'anonymous') WHERE actor_label IS NULL OR actor_label = '' OR actor_label = 'anonymous'`)
    await sql.exec(`UPDATE audit_log SET actor_kind = CASE WHEN actor_label = 'anonymous' THEN 'anonymous' ELSE 'session' END WHERE actor_kind IS NULL OR actor_kind = ''`)
    await sql.exec(`UPDATE audit_log SET outcome = 'success' WHERE outcome IS NULL OR outcome = ''`)
    await sql.exec(`ALTER TABLE audit_log DROP COLUMN by`)
  },
}
