/**
 * 关系元组化：项目成员从专用表 project_members 迁到通用关系表 relations。
 * 形状 `(user:账号id, member, project:项目id)`；旧表在新库不存在时跳过，幂等。
 */
import { randomUUID } from 'node:crypto'
import type { SchemaMigration } from '@kernel/domain/relational.ts'

export const migration: SchemaMigration = {
  id: '202612180003-relations',
  description: '项目成员迁移为通用关系元组（relations），移除专用表 project_members',
  async up(sql) {
    const tables = await sql.exec(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'project_members'`)
    if (!tables.length) return
    const rows = await sql.exec(`SELECT account_id, project_id, added_at, added_by FROM project_members`)
    for (const row of rows) {
      const accountId = String(row['account_id'] ?? '').trim()
      const projectId = String(row['project_id'] ?? '').trim()
      if (!accountId || !projectId) continue
      await sql.exec(
        `INSERT OR IGNORE INTO relations (id, user_id, relation, object_id, created_at, created_by) VALUES (?, ?, 'member', ?, ?, ?)`,
        [randomUUID(), `user:${accountId}`, `project:${projectId}`, Number(row['added_at'] ?? Date.now()), row['added_by'] ?? null],
      )
    }
    await sql.exec(`DROP TABLE project_members`)
  },
}
