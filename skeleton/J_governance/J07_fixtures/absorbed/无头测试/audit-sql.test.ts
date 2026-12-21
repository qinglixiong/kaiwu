/**
 * 审计 SQL 存储与旧表升级迁移测试（需要 SQLite 实现，放地基测试目录）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createSqliteStore } from '../backends/sqlite/sql-store.ts'
import { UlidGenerator } from '../kernel/defaults/id.ts'
import { ensureHubSchema } from '../../projects/cockpit/shared/data/ensure-schema.ts'
import { writeAuditEvent, listAuditEntries } from '../../projects/cockpit/shared/app/server-audit.ts'
import { createAuditRecorder } from '../../projects/cockpit/shared/app/server-guard.ts'

const emptyDb = { get: async () => null, set: () => {}, delete: () => {}, listKeys: async () => [] }

test('审计事件 SQL 存储：追加写、条件查询、分页与脱敏记录器', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'hs-audit-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const sql = createSqliteStore({ file: path.join(dir, 'audit.sqlite') })
  await ensureHubSchema(sql)
  const recorder = createAuditRecorder({ sql, db: emptyDb, clock: { now: () => 1000 }, ids: new UlidGenerator() })
  await recorder.record(null, { action: 'ledger.append', actor: { kind: 'session', label: 'alice', id: 'u1' }, projectId: 'p1', metadata: { password: 'hidden', note: 'ok' }, targetId: 'l1' })
  await writeAuditEvent(sql, emptyDb, { id: 'e2', at: 2000, requestId: 'r2', actorLabel: 'bob', actorKind: 'token', action: 'rpc.listProjects', outcome: 'denied', status: 403, permission: 'projects.view', reason: '无权限', targetType: 'rpc', targetId: null, projectId: null, actorId: null, summary: null, metadata: null, ip: null, userAgent: null })
  await writeAuditEvent(sql, emptyDb, { id: 'e3', at: 3000, requestId: 'r3', actorLabel: 'alice', actorKind: 'session', action: 'ledger.append', outcome: 'failed', status: 400, permission: 'ledger.write', reason: '缺少参数', targetType: 'ledger', targetId: 'l2', projectId: 'p1', actorId: 'u1', summary: null, metadata: null, ip: null, userAgent: null })

  const all = await listAuditEntries(emptyDb, sql)
  assert.deepEqual(all.map((e) => e.at), [3000, 2000, 1000])
  assert.equal((await listAuditEntries(emptyDb, sql, { projectId: 'p1' })).length, 2)
  const denied = await listAuditEntries(emptyDb, sql, { outcome: 'denied' })
  assert.equal(denied.length, 1)
  assert.equal(denied[0]!.action, 'rpc.listProjects')
  assert.equal((await listAuditEntries(emptyDb, sql, { limit: 1, offset: 1 }))[0]!.at, 2000)
  assert.equal(all[2]!.metadata!.password, '[REDACTED]')
  assert.equal(all[2]!.metadata!.note, 'ok')
  assert.equal(all[2]!.actorId, 'u1')
})

test('旧 audit_log（含 by 列）升级迁移：回填 actor_label 并移除旧列，幂等', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'hs-audit-migrate-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const sql = createSqliteStore({ file: path.join(dir, 'legacy.sqlite') })
  await sql.exec(`CREATE TABLE audit_log (id TEXT PRIMARY KEY, at INTEGER NOT NULL, action TEXT NOT NULL, by TEXT NOT NULL DEFAULT 'anonymous')`)
  await sql.exec(`INSERT INTO audit_log (id, at, action, by) VALUES ('old1', 10, 'login', 'admin')`)
  await ensureHubSchema(sql)
  await ensureHubSchema(sql)
  const cols = (await sql.exec(`PRAGMA table_info(audit_log)`)).map((c) => String(c['name']))
  assert.ok(!cols.includes('by'), '旧 by 列应已移除')
  const rows = await sql.exec(`SELECT actor_label, actor_kind, outcome, action FROM audit_log WHERE id = 'old1'`)
  assert.equal(rows[0]!.actor_label, 'admin')
  assert.equal(rows[0]!.actor_kind, 'session')
  assert.equal(rows[0]!.outcome, 'success')
})
