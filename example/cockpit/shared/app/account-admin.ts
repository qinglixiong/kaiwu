/**
 * 账号域配置与授权（RBAC）：项目策略、角色与权限点、审批/注册辅助。
 * 账号与会话表由认证引擎独占；这里只建驾驶舱自管的策略/角色表，全部走 SqlStore。
 */
import { randomBytes, randomUUID } from 'node:crypto'
import type { SqlStore } from '@kernel/ports/server.ts'
import { syncTableSchemas, withTx } from '@kernel/domain/relational.ts'
import { table as projectPolicyTable } from '../data/tables/account/project-policy.table.ts'
import { table as roleTable } from '../data/tables/account/role.table.ts'
import { table as rolePermissionTable } from '../data/tables/account/role-permission.table.ts'
import { table as relationTable } from '../data/tables/account/relation.table.ts'
import { isValidTuple, listObjects, type RelationTuple } from '@kernel/domain/relations.ts'

/** 账号域自管表：只登记在数据层，建表 SQL 由声明统一生成，不在这里手写 DDL。 */
const ACCOUNT_TABLES = [projectPolicyTable, roleTable, rolePermissionTable, relationTable]

export interface PermissionDef { key: string; label: string; group: string }
export const PERMISSIONS: PermissionDef[] = [
  { key: 'accounts.view', label: '查看账户清单', group: '账户' },
  { key: 'accounts.invite', label: '邀请/创建账户、审批注册', group: '账户' },
  { key: 'accounts.role', label: '修改账户角色', group: '账户' },
  { key: 'accounts.ban', label: '停用/启用账户、强制下线', group: '账户' },
  { key: 'accounts.reset', label: '协助重置账户密码', group: '账户' },
  { key: 'accounts.email', label: '修改账户邮箱', group: '账户' },
  { key: 'roles.view', label: '查看角色', group: '角色' },
  { key: 'roles.manage', label: '管理角色与权限', group: '角色' },
  { key: 'credentials.view', label: '查看凭据清单', group: '凭据与服务' },
  { key: 'credentials.reveal', label: '取用凭据明文', group: '凭据与服务' },
  { key: 'credentials.manage', label: '登记/轮换凭据', group: '凭据与服务' },
  { key: 'services.view', label: '查看服务与适配器', group: '凭据与服务' },
  { key: 'services.manage', label: '登记/修改服务与绑定', group: '凭据与服务' },
  { key: 'projects.view', label: '查看项目与业务面', group: '业务面' },
  { key: 'projects.manage', label: '管理项目登记与运行配置', group: '业务面' },
  { key: 'ledger.read', label: '查看信息流水', group: '业务面' },
  { key: 'ledger.write', label: '写信息流水', group: '业务面' },
  { key: 'artifacts.manage', label: '登记交付物', group: '业务面' },
  { key: 'help.view', label: '查看帮助', group: '业务面' },
  { key: 'help.edit', label: '编辑帮助', group: '业务面' },
  { key: 'settings.view', label: '查看系统设置与令牌', group: '系统' },
  { key: 'settings.manage', label: '修改系统设置与管理令牌', group: '系统' },
  { key: 'audit.view', label: '查看审计记录', group: '系统' },
]

/** 内置角色三档：权限点可改，角色本身不可删 */
export const BUILTIN_ROLES: { key: string; name: string; description: string; permissions: string[] }[] = [
  { key: 'admin', name: '管理员', description: '全部权限（含账户、角色、凭据、系统设置）', permissions: ['*'] },
  {
    key: 'member', name: '成员', description: '业务面读写；不能动账户、角色、凭据、服务与系统设置',
    permissions: ['projects.view', 'ledger.read', 'ledger.write', 'artifacts.manage', 'help.view'],
  },
  { key: 'viewer', name: '只读', description: '业务面只读', permissions: ['projects.view', 'ledger.read', 'help.view'] },
]

export interface ProjectPolicy {
  projectId: string
  registrationMode: 'closed' | 'approval' | 'open'
  emailMode: 'off' | 'optional' | 'required'
  phoneMode: 'off' | 'optional' | 'required'
  securityQuestion: boolean
  updatedAt: number
}

export interface RoleView {
  key: string
  name: string
  description: string
  builtin: boolean
  permissions: string[]
}

export async function ensureAccountSettingsSchema(sql: SqlStore): Promise<void> {
  await syncTableSchemas(sql, ACCOUNT_TABLES)
  const exists = await sql.exec(`SELECT id FROM roles WHERE id = 'admin' LIMIT 1`)
  if (exists.length) return
  const now = Date.now()
  for (const r of BUILTIN_ROLES) {
    await sql.exec(`INSERT OR IGNORE INTO roles (id, name, description, builtin, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)`, [r.key, r.name, r.description, now, now])
    for (const perm of r.permissions) {
      await sql.exec(`INSERT INTO role_permissions (id, role_id, permission) VALUES (?, ?, ?)`, [randomUUID(), r.key, perm])
    }
  }
}

export async function getPolicy(sql: SqlStore, projectId = 'cockpit'): Promise<ProjectPolicy> {
  const rows = await sql.exec(`SELECT * FROM project_policies WHERE id = ?`, [projectId])
  const r = rows[0]
  if (!r) return { projectId, registrationMode: 'closed', emailMode: 'optional', phoneMode: 'off', securityQuestion: false, updatedAt: 0 }
  return {
    projectId,
    registrationMode: (String(r['registration_mode']) as ProjectPolicy['registrationMode']) || 'closed',
    emailMode: (String(r['email_mode']) as ProjectPolicy['emailMode']) || 'optional',
    phoneMode: (String(r['phone_mode']) as ProjectPolicy['phoneMode']) || 'off',
    securityQuestion: Number(r['security_question']) === 1,
    updatedAt: Number(r['updated_at']) || 0,
  }
}

export async function savePolicy(sql: SqlStore, policy: ProjectPolicy): Promise<ProjectPolicy> {
  const next: ProjectPolicy = { ...policy, updatedAt: Date.now() }
  await sql.exec(
    `INSERT INTO project_policies (id, registration_mode, email_mode, phone_mode, security_question, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET registration_mode = excluded.registration_mode, email_mode = excluded.email_mode, phone_mode = excluded.phone_mode, security_question = excluded.security_question, updated_at = excluded.updated_at`,
    [next.projectId, next.registrationMode, next.emailMode, next.phoneMode, next.securityQuestion ? 1 : 0, next.updatedAt],
  )
  return next
}

export async function listRoles(sql: SqlStore): Promise<RoleView[]> {
  const roles = await sql.exec(`SELECT id, name, description, builtin FROM roles ORDER BY builtin DESC, id ASC`)
  const perms = await sql.exec(`SELECT role_id, permission FROM role_permissions ORDER BY role_id, permission`)
  return roles.map((r) => ({
    key: String(r['id']),
    name: String(r['name']),
    description: String(r['description'] ?? ''),
    builtin: Number(r['builtin']) === 1,
    permissions: perms.filter((p) => String(p['role_id']) === String(r['id'])).map((p) => String(p['permission'])),
  }))
}

export async function upsertRole(sql: SqlStore, input: { key: string; name: string; description?: string; permissions: string[] }): Promise<RoleView> {
  const key = input.key.trim()
  if (!/^[a-z][a-z0-9_-]{1,31}$/.test(key)) throw new Error('角色标识须为小写字母开头的英文/数字/下划线，2–32 位')
  const valid = new Set(PERMISSIONS.map((p) => p.key))
  valid.add('*')
  const permissions = [...new Set(input.permissions)].filter((p) => valid.has(p))
  const now = Date.now()
  const existing = (await listRoles(sql)).find((r) => r.key === key)
  if (existing?.builtin) {
    const same = [...existing.permissions].sort().join(',') === [...permissions].sort().join(',')
    if (!same) throw new Error('内置角色权限由代码约定，不可修改；需要不同权限请新建自定义角色')
    return existing
  }
  if (key !== 'admin' && permissions.includes('*')) permissions.splice(permissions.indexOf('*'), 1)
  const name = input.name.trim() || existing?.name || key
  if (existing) {
    await sql.exec(`UPDATE roles SET name = ?, description = ?, updated_at = ? WHERE id = ?`, [name, input.description?.trim() ?? existing.description, now, key])
  } else {
    await sql.exec(`INSERT INTO roles (id, name, description, builtin, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)`, [key, name, input.description?.trim() ?? '', now, now])
  }
  await sql.exec(`DELETE FROM role_permissions WHERE role_id = ?`, [key])
  for (const p of permissions) await sql.exec(`INSERT INTO role_permissions (id, role_id, permission) VALUES (?, ?, ?)`, [randomUUID(), key, p])
  return { key, name, description: input.description?.trim() ?? existing?.description ?? '', builtin: Boolean(existing?.builtin), permissions }
}

export async function removeRole(sql: SqlStore, key: string): Promise<void> {
  const rows = await sql.exec(`SELECT builtin FROM roles WHERE id = ?`, [key])
  if (!rows[0]) throw new Error(`角色不存在：${key}`)
  if (Number(rows[0]['builtin']) === 1) throw new Error('内置角色不可删除（权限可改）')
  const used = await sql.exec(`SELECT COUNT(*) AS c FROM user WHERE role = ?`, [key])
  if (Number(used[0]?.['c'] ?? 0) > 0) throw new Error('仍有账号使用该角色，先从这些账号上换掉再删')
  await sql.exec(`DELETE FROM roles WHERE id = ?`, [key])
  await sql.exec(`DELETE FROM role_permissions WHERE role_id = ?`, [key])
}

const USER_PREFIX = 'user:'

/** 元组主语：`user:<账号 id>`（壳只认"用户"这个类型，对象类型由调用方定义） */
export function subjectOf(accountId: string): string {
  return `${USER_PREFIX}${accountId.trim()}`
}

/** 某账号的全部元组（通用形状，内核关系层直接吃） */
export async function relationTuplesOf(sql: SqlStore, accountId: string): Promise<RelationTuple[]> {
  const id = accountId.trim()
  if (!id) return []
  const rows = await sql.exec(`SELECT user_id, relation, object_id FROM relations WHERE user_id = ?`, [subjectOf(id)])
  return rows.map((r) => ({
    user: String(r['user_id']),
    relation: String(r['relation']),
    object: String(r['object_id']),
  }))
}

/**
 * 某账号在某关系下挂的对象标识（读路径走内核关系层反查，不认识 SQL 细节）。
 * `type` 是对象类型前缀（如 'project'），返回时剥掉前缀；壳不认识业务词。
 */
export async function relationsOf(
  sql: SqlStore,
  accountId: string,
  relation: string,
  type: string,
): Promise<string[]> {
  const id = accountId.trim()
  if (!id) return []
  const tuples = await relationTuplesOf(sql, id)
  return listObjects(tuples, subjectOf(id), relation, type)
}

/** 覆盖式设置某账号在某关系、某对象类型下的标识（只动这个命名空间；空数组 = 清空） */
export async function setRelations(
  sql: SqlStore,
  accountId: string,
  relation: string,
  type: string,
  ids: readonly string[],
  addedBy?: string,
): Promise<string[]> {
  const id = accountId.trim()
  if (!id) throw new Error('账号标识必填')
  if (!relation.trim()) throw new Error('关系名必填')
  if (!type.trim()) throw new Error('对象类型必填')
  const now = Date.now()
  // 类型里只允许标识字符：LIKE 前缀会拼进 SQL，`%`/`_` 会把别的类型一起删掉。
  const typeName = type.trim()
  if (!/^[A-Za-z0-9_-]+$/.test(typeName)) throw new Error(`对象类型不合法：${type}`)
  const prefix = `${typeName}:`
  const wanted = [...new Set(ids.map((v) => v.trim()).filter(Boolean))]
  const user = subjectOf(id)
  // 先验一遍再动库：任何一条不合法都不该走到"删旧授权"这一步。
  const tuples: RelationTuple[] = wanted.map((objectId) => ({ user, relation: relation.trim(), object: `${prefix}${objectId}` }))
  for (const tuple of tuples) {
    if (!isValidTuple(tuple)) throw new Error(`关系元组不合法：${tuple.user} ${tuple.relation} ${tuple.object}`)
  }
  // 先删后插必须原子：中途失败会把人授权清空（半写就是坏数据）。
  await withTx(sql, async (tx) => {
    await tx.exec(`DELETE FROM relations WHERE user_id = ? AND relation = ? AND object_id LIKE ?`, [user, relation, `${prefix}%`])
    for (const tuple of tuples) {
      await tx.exec(
        `INSERT OR IGNORE INTO relations (id, user_id, relation, object_id, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)`,
        [randomUUID(), user, relation, tuple.object, now, addedBy ?? null],
      )
    }
  })
  return wanted
}

export async function permissionsForRole(sql: SqlStore, roleKey: string | undefined): Promise<string[]> {
  if (!roleKey) return []
  const rows = await sql.exec(`SELECT permission FROM role_permissions WHERE role_id = ?`, [roleKey])
  return rows.map((r) => String(r['permission']))
}

/** 判定权限：只对账号会话生效（管理面专属路由只认管理员会话；AI 令牌不能管理口令与账户）；admin 放行全部，其余按角色权限点 */
export async function hasPermission(
  sql: SqlStore,
  auth: { kind: 'session' | 'token'; role?: string },
  permission: string,
): Promise<boolean> {
  if (auth.kind !== 'session') return false
  if ((auth.role ?? '') === 'admin') return true
  const perms = await permissionsForRole(sql, auth.role)
  return perms.includes('*') || perms.includes(permission)
}

export function randomPassword(len = 14): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const buf = randomBytes(len)
  let out = ''
  for (let i = 0; i < len; i++) out += chars[buf[i]! % chars.length]
  return out
}

export function isEmailLike(s: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.trim())
}
