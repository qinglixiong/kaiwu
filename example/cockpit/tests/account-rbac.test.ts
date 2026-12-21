/**
 * 账号域（RBAC + 项目策略）单元测试：用内存 SQLite 模拟 SqlStore（与线上 Turso 同 SQL 方言）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import type { SqlStore } from '@kernel/ports/server.ts'
import {
  ensureAccountSettingsSchema, getPolicy, savePolicy, listRoles, upsertRole, removeRole,
  permissionsForRole, hasPermission, PERMISSIONS, BUILTIN_ROLES, randomPassword, isEmailLike,
} from '../shared/app/account-admin.ts'

function memorySql(): SqlStore {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE IF NOT EXISTS user (id TEXT PRIMARY KEY, role TEXT)`)
  return {
    async exec(text, params = []) {
      const stmt = db.prepare(text)
      const p = params as (string | number | null)[]
      if (/^\s*(select|with|pragma)/i.test(text)) return stmt.all(...p) as Record<string, unknown>[]
      stmt.run(...p)
      return []
    },
    async batch(statements) {
      for (const s of statements) db.exec(s.text)
    },
  }
}

test('项目策略：默认仅邀请；读写往返', async () => {
  const sql = memorySql()
  await ensureAccountSettingsSchema(sql)
  const def = await getPolicy(sql, 'cockpit')
  assert.equal(def.registrationMode, 'closed')
  assert.equal(def.emailMode, 'optional')
  assert.equal(def.phoneMode, 'off')
  assert.equal(def.securityQuestion, false)
  await savePolicy(sql, { ...def, registrationMode: 'approval', emailMode: 'required', securityQuestion: true })
  const saved = await getPolicy(sql, 'cockpit')
  assert.equal(saved.registrationMode, 'approval')
  assert.equal(saved.emailMode, 'required')
  assert.equal(saved.securityQuestion, true)
  assert.ok(saved.updatedAt > 0)
})

test('内置角色三档：种子幂等，admin 全权限，member/viewer 只读或业务写', async () => {
  const sql = memorySql()
  await ensureAccountSettingsSchema(sql)
  await ensureAccountSettingsSchema(sql) // 幂等
  const roles = await listRoles(sql)
  assert.deepEqual(roles.map((r) => r.key).sort(), BUILTIN_ROLES.map((r) => r.key).sort())
  const admin = roles.find((r) => r.key === 'admin')!
  assert.deepEqual(admin.permissions, ['*'])
  const member = roles.find((r) => r.key === 'member')!
  assert.ok(member.permissions.includes('ledger.write'))
  assert.ok(!member.permissions.includes('settings.manage'))
  const viewer = roles.find((r) => r.key === 'viewer')!
  assert.ok(!viewer.permissions.includes('ledger.write'))
  assert.ok(viewer.permissions.includes('ledger.read'))
  // 权限点清单无重复
  assert.equal(new Set(PERMISSIONS.map((p) => p.key)).size, PERMISSIONS.length)
})

test('自定义角色增删改与保护：内置不可改，* 只归 admin，在用不可删', async () => {
  const sql = memorySql()
  await ensureAccountSettingsSchema(sql)
  // 内置不可修改
  await assert.rejects(() => upsertRole(sql, { key: 'admin', name: '管理员', permissions: ['ledger.read'] }), /内置角色/)
  // 新建自定义：过滤未知权限点与非法 *，
  const r = await upsertRole(sql, { key: 'operator', name: '运营', description: '业务运营', permissions: ['ledger.read', '*', 'not-a-permission'] })
  assert.deepEqual(r.permissions, ['ledger.read'])
  assert.equal(r.builtin, false)
  assert.equal(r.name, '运营')
  // 修改
  const r2 = await upsertRole(sql, { key: 'operator', name: '运营主管', permissions: ['ledger.read', 'ledger.write'] })
  assert.equal(r2.name, '运营主管')
  assert.deepEqual((await permissionsForRole(sql, 'operator')).sort(), ['ledger.read', 'ledger.write'])
  // 在用不可删
  await sql.exec(`INSERT INTO user (id, role) VALUES ('u1', 'operator')`)
  await assert.rejects(() => removeRole(sql, 'operator'), /仍有账号/)
  await sql.exec(`UPDATE user SET role = 'member' WHERE id = 'u1'`)
  await removeRole(sql, 'operator')
  assert.ok(!(await listRoles(sql)).some((x) => x.key === 'operator'))
  // 内置不可删
  await assert.rejects(() => removeRole(sql, 'viewer'), /内置角色/)
})

test('权限判定：管理面只认会话（令牌不具备管理面权限），admin 放行，自定义角色按权限点', async () => {
  const sql = memorySql()
  await ensureAccountSettingsSchema(sql)
  await upsertRole(sql, { key: 'auditor', name: '审计', permissions: ['audit.view', 'accounts.view'] })
  assert.equal(await hasPermission(sql, { kind: 'token' }, 'settings.manage'), false)
  assert.equal(await hasPermission(sql, { kind: 'session', role: 'admin' }, 'roles.manage'), true)
  assert.equal(await hasPermission(sql, { kind: 'session', role: 'member' }, 'settings.manage'), false)
  assert.equal(await hasPermission(sql, { kind: 'session', role: 'member' }, 'ledger.write'), true)
  assert.equal(await hasPermission(sql, { kind: 'session', role: 'viewer' }, 'ledger.write'), false)
  assert.equal(await hasPermission(sql, { kind: 'session', role: 'auditor' }, 'audit.view'), true)
  assert.equal(await hasPermission(sql, { kind: 'session', role: 'auditor' }, 'ledger.read'), false)
  assert.equal(await hasPermission(sql, { kind: 'session', role: 'ghost' }, 'ledger.read'), false)
  assert.equal(await hasPermission(sql, { kind: 'session', role: undefined }, 'ledger.read'), false)
})

test('辅助：随机口令强度与邮箱形态校验', () => {
  const a = randomPassword()
  const b = randomPassword()
  assert.equal(a.length, 14)
  assert.notEqual(a, b)
  assert.match(a, /^[A-Za-z0-9]+$/)
  assert.equal(isEmailLike('a@b.co'), true)
  assert.equal(isEmailLike('not-an-email'), false)
  assert.equal(isEmailLike('a@b'), false)
})
