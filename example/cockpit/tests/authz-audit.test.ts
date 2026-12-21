/**
 * 权限与审计基础层测试：动作策略完整、失败关闭判定、审计脱敏、SQL 查询与旧表迁移。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decide, type AccessPolicy } from '@kernel/domain/policy.ts'
import { auditEventMatches, normalizeAuditQuery, sanitizeAuditMetadata, type AuditEvent } from '@kernel/domain/audit.ts'
import { DASHBOARD_ACTIONS, DASHBOARD_RPC_METHODS } from '../shared/app/generated/project.generated.ts'
import { PERMISSIONS } from '../shared/app/account-admin.ts'
import { PROJECT_ACTION_ACCESS, RPC_METHOD_ACCESS, SHELL_ACTION_ACCESS } from '../shared/app/action-access.ts'
import { createAuditRecorder } from '../shared/app/server-guard.ts'
import { listAuditEntries } from '../shared/app/server-audit.ts'
import { UlidGenerator } from '@kernel/defaults/id.ts'

const permissionKeys = new Set(PERMISSIONS.map((p) => p.key))

test('动作访问策略：所有项目动作、rpc 方法与壳动作显式声明，权限点全部已登记', () => {
  const projectKeys = Object.keys(DASHBOARD_ACTIONS).filter((k) => k !== 'rpc')
  assert.deepEqual(projectKeys.sort(), Object.keys(PROJECT_ACTION_ACCESS).sort(), '项目动作策略不得漏项或多余')
  for (const key of projectKeys) {
    const level = DASHBOARD_ACTIONS[key]!.level
    const access = PROJECT_ACTION_ACCESS[key]!
    if (level === 'public' || level === 'project-id') {
      assert.equal(access.permission, null, `${key} 公开/运行面动作不应要求权限点`)
    } else {
      assert.ok(access.permission, `${key} 必须声明权限点（失败关闭）`)
      assert.ok(permissionKeys.has(access.permission!), `${key} 使用了未登记的权限点 ${access.permission}`)
    }
  }
  assert.deepEqual([...DASHBOARD_RPC_METHODS].sort(), Object.keys(RPC_METHOD_ACCESS).sort(), 'rpc 方法策略必须与注册表一一对应')
  for (const [method, access] of Object.entries(RPC_METHOD_ACCESS)) {
    assert.ok(permissionKeys.has(access.permission), `rpc.${method} 权限点未登记：${access.permission}`)
  }
  for (const [action, access] of Object.entries(SHELL_ACTION_ACCESS)) {
    if (access.permission) assert.ok(permissionKeys.has(access.permission), `${action} 权限点未登记：${access.permission}`)
    if (access.level === 'public' || access.level === 'self') assert.equal(access.permission, null, `${action} 不应声明权限点`)
  }
})

test('统一判定：公开/运行面/会话/服务凭证/权限点/首登改密全部失败关闭', () => {
  const policy = (transport: AccessPolicy['transport'], permission: string | null, extra: Partial<AccessPolicy> = {}): AccessPolicy =>
    ({ transport, permission, obligations: [{ kind: 'audit', mode: 'none' }], ...extra })
  const user = (permissions: string[], extra: Record<string, unknown> = {}) =>
    ({ id: 'u1', kind: 'user' as const, roles: ['member'], permissions, ...extra })

  assert.equal(decide(policy('public', null), null).allow, true)
  assert.equal(decide(policy('credential', null), null).allow, false)
  assert.equal(decide(policy('credential', null), { id: 'p1', kind: 'project', roles: [], permissions: [] }).allow, true)
  assert.equal(decide(policy('any', 'projects.view'), null).allow, false)
  assert.equal(decide(policy('any', 'projects.view'), user(['projects.view'])).allow, true)
  assert.equal(decide(policy('any', 'ledger.write'), user(['projects.view'])).allow, false)
  assert.equal(decide(policy('any', 'projects.view'), user(['projects.view'], { mustChangePassword: true })).allow, false)
  assert.equal(decide(policy('self', null), user([], { mustChangePassword: true })).allow, true, '首登改密本人动作必须允许')
  const service = { id: 'service:ai', kind: 'service' as const, roles: [], permissions: ['*'] }
  assert.equal(decide(policy('any', 'ledger.write'), service).allow, true)
  assert.equal(decide(policy('session', 'settings.manage'), service).allow, false, '服务凭证不能进入管理面')
  assert.equal(decide(policy('session', 'settings.manage'), user(['settings.manage'])).allow, true, '会话通道不要求管理员')
  assert.equal(decide(policy('session', 'settings.manage', { conditions: [{ kind: 'roleIn', roles: ['admin'] }] }), user(['settings.manage'])).allow, false)
  assert.equal(decide(policy('session', 'settings.manage', { conditions: [{ kind: 'roleIn', roles: ['admin'] }] }), user(['*'], { roles: ['admin'] })).allow, true)
  assert.equal(decide(policy('any', null, { effect: 'deny' }), user(['*'])).allow, false, 'deny 优先')
})

test('审计脱敏与查询匹配：敏感键不落正文，超长截断，过滤条件组合生效', () => {
  const cleaned = sanitizeAuditMetadata({ password: 'p', token: 't', nested: { secretKey: 's', note: 'ok' }, cookie: 'c' }) as Record<string, unknown>
  assert.equal(cleaned.password, '[REDACTED]')
  assert.equal(cleaned.token, '[REDACTED]')
  assert.equal(cleaned.cookie, '[REDACTED]')
  assert.equal((cleaned.nested as Record<string, unknown>).secretKey, '[REDACTED]')
  assert.equal((cleaned.nested as Record<string, unknown>).note, 'ok')
  assert.equal(sanitizeAuditMetadata('x'.repeat(600)), `${'x'.repeat(500)}…`)
  const event: AuditEvent = {
    id: 'e1', at: 100, requestId: 'r1', actorLabel: 'a', actorKind: 'session', action: 'ledger.append',
    outcome: 'success', projectId: 'p1',
  }
  assert.equal(auditEventMatches(event, { projectId: 'p1', action: 'ledger.append', outcome: 'success' }), true)
  assert.equal(auditEventMatches(event, { outcome: 'denied' }), false)
  assert.equal(normalizeAuditQuery({ limit: 9999 }).limit, 500)
  assert.equal(normalizeAuditQuery({ limit: 0 }).limit, 1)
})

test('审计记录器 KV 适配：同事件模型、敏感字段脱敏、可按条件查询', async () => {
  const map = new Map<string, string>()
  const db = {
    get: async (key: string) => map.get(key) ?? null,
    set: (key: string, value: string) => { map.set(key, value) },
    delete: (key: string) => { map.delete(key) },
    listKeys: async () => [...map.keys()],
  }
  const recorder = createAuditRecorder({ db, clock: { now: () => 1000 }, ids: new UlidGenerator() })
  await recorder.record(null, { action: 'ledger.append', actor: { kind: 'session', label: 'alice', id: 'u1' }, projectId: 'p1', metadata: { password: 'hidden', note: 'ok' }, targetId: 'l1' })
  const rows = await listAuditEntries(db, undefined, { projectId: 'p1' })
  assert.equal(rows.length, 1)
  assert.equal(rows[0]!.action, 'ledger.append')
  assert.equal(rows[0]!.actorLabel, 'alice')
  assert.equal(rows[0]!.metadata!.password, '[REDACTED]')
  assert.equal(rows[0]!.metadata!.note, 'ok')
  assert.equal((await listAuditEntries(db, undefined, { outcome: 'denied' })).length, 0)
})
