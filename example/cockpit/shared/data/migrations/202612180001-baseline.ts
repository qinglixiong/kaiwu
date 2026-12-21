/**
 * 基线迁移：007 真表结构落地后的历史数据归位。
 *
 * 规则：这是第一个版本化迁移，已发布后不可再改内容（生成器会写入校验和）；
 * 后续任何结构/数据演进都新增迁移文件，不把新逻辑塞进这里。
 * 全部语句幂等，可安全重复运行；统一在一个事务内执行。
 */
import type { SchemaMigration } from '@kernel/domain/relational.ts'

export const migration: SchemaMigration = {
  id: '202612180001-baseline',
  description: '基线：旧流水归属 global、服务按绑定回填项目、旧运行配置拆行',
  async up(sql) {
    // ① 旧流水补项目外键，归入内置 global 项目；global 项目行存在，供项目表引用
    await sql.exec(`UPDATE ledger SET project_id = 'global' WHERE project_id IS NULL OR project_id = ''`)
    await sql.exec(`INSERT OR IGNORE INTO projects (id, name, summary, repo) VALUES ('global', '全局', '', '')`)

    // ② 服务归属项目：旧版通过 bindings 绑定，先按最近绑定回填；未绑定的归 cockpit
    await sql.exec(`UPDATE services SET project_id = (
      SELECT b.project_id FROM service_bindings b WHERE b.service_id = services.id ORDER BY b.updated_at DESC LIMIT 1
    ) WHERE (project_id IS NULL OR project_id = '') AND EXISTS (
      SELECT 1 FROM service_bindings b WHERE b.service_id = services.id
    )`)
    await sql.exec(`UPDATE services SET project_id = 'cockpit' WHERE project_id IS NULL OR project_id = ''`)
    await sql.exec(`UPDATE services SET status = 'enabled' WHERE status IS NULL OR status = ''`)
    // 旧版一个服务可绑定多个项目：归属项目保留原记录，其余绑定项目各克隆一条同配置服务
    const extraBindings = await sql.exec(`SELECT b.service_id, b.project_id FROM service_bindings b
      JOIN services s ON s.id = b.service_id WHERE b.project_id != s.project_id AND s.project_id IS NOT NULL AND s.project_id != ''`)
    const seenClone = new Set<string>()
    for (const row of extraBindings) {
      const serviceId = String(row['service_id'] ?? '')
      const projectId = String(row['project_id'] ?? '')
      const cloneId = `${serviceId}:${projectId}`
      if (!serviceId || !projectId || seenClone.has(cloneId)) continue
      seenClone.add(cloneId)
      await sql.exec(
        `INSERT OR IGNORE INTO services (id, project_id, name, kind, adapter, note, secret, status, schema_ver, attrs, expires_at, rotate_at, deleted_at, created_at, updated_at)
         SELECT ?, ?, name, kind, adapter, note, secret, COALESCE(NULLIF(status, ''), 'enabled'), schema_ver, attrs, expires_at, rotate_at, deleted_at, created_at, updated_at
         FROM services WHERE id = ?`,
        [cloneId, projectId, serviceId],
      )
    }
    await sql.exec(`UPDATE service_history SET project_id = (
      SELECT s.project_id FROM services s WHERE s.id = service_history.service_id LIMIT 1
    ) WHERE project_id IS NULL OR project_id = ''`)

    // ③ 旧运行配置（items JSON）迁移为一行一条；fromShared 服务名解析为 fromServiceId
    const oldConfigs = await sql.exec(`SELECT id, project_id, items, updated_at FROM project_configs WHERE items IS NOT NULL AND items != ''`)
    for (const row of oldConfigs) {
      const projectId = String(row['project_id'] ?? '')
      if (!projectId) continue
      let items: Array<Record<string, unknown>> = []
      try { items = JSON.parse(String(row['items'] ?? '[]')) as Array<Record<string, unknown>> } catch { items = [] }
      for (const raw of items) {
        const key = String(raw.key ?? '').trim()
        if (!key) continue
        const label = String(raw.label ?? key)
        const value = raw.value == null ? null : String(raw.value)
        const fromShared = raw.fromShared == null ? null : String(raw.fromShared)
        let fromServiceId = raw.fromServiceId == null ? null : String(raw.fromServiceId)
        if (!fromServiceId && fromShared) {
          const hit = await sql.exec(`SELECT id FROM services WHERE project_id = ? AND name = ? AND deleted_at IS NULL LIMIT 1`, [projectId, fromShared])
          fromServiceId = hit[0] ? String(hit[0]['id']) : null
        }
        const updatedAt = Number(row['updated_at'] ?? Date.now())
        await sql.exec(
          `INSERT OR REPLACE INTO project_configs (id, project_id, config_key, label, value, from_service_id, from_shared, note, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [`cfg:${projectId}:${key}`, projectId, key, label, value, fromServiceId, fromServiceId ? null : fromShared, raw.note == null ? null : String(raw.note), updatedAt, updatedAt],
        )
      }
      await sql.exec(`DELETE FROM project_configs WHERE id = ?`, [String(row['id'])])
    }
  },
}
