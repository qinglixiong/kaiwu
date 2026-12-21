/**
 * 驾驶舱账户域路由（从 server-api 拆出，控制文件行数）：账户管理/令牌/审计 + 系统设置/角色权限/RBAC/邀请审批/我的会话/自助注册。
 * 只做路由分发与参数校验；业务规则在 account-admin.ts，认证在 AuthFacade 适配器。
 */
import type { Clock } from '@kernel/ports/clock.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { AuthCapabilities, AuthFacade } from '@kernel/ports/auth.ts'
import type { SqlStore, NormalizedRequest } from '@kernel/ports/server.ts'
import type { KeyValueStore } from './generated/project.generated.ts'
import type { ApiResult } from './generated/project.generated.ts'
import { isActive, remainingMs, normalizeTokenTtl } from './generated/project.generated.ts'
import type { AiToken } from './generated/project.generated.ts'
import { randomToken } from '@kernel/defaults/password.ts'
import type { AdapterCatalog } from '@kernel/ports/service-adapter.ts'
import { getPolicy, savePolicy, listRoles, upsertRole, removeRole, randomPassword, isEmailLike, PERMISSIONS, type ProjectPolicy } from './account-admin.ts'
import { relationsOf, setRelations } from './account-admin.ts'
import { projectChannels, type ServiceSource } from './service-resolve.ts'
import { deriveRequestOrigin } from '@kernel/domain/http-origin.ts'
import { saveAiToken, revokeAiToken, tokenPrefix } from './server-store.ts'
import { listAuditEntries } from './server-audit.ts'
import { clientIp } from './server-guard.ts'
import type { AuditQuery } from '@kernel/domain/audit.ts'
import { toCsv } from '@kernel/domain/csv.ts'

export interface RouteAuth { kind: 'session' | 'token'; label: string; adminCookie?: string; role?: string; userId?: string; mustChangePassword?: boolean }

export interface AccountRouteCtx {
  req: NormalizedRequest
  b: Record<string, unknown>
  sql?: SqlStore
  auth?: AuthFacade & AuthCapabilities
  db: KeyValueStore
  catalog: AdapterCatalog
  source: ServiceSource
  clock: Clock
  requirePerm: (req: NormalizedRequest, perm: string) => Promise<RouteAuth>
  requireSession: (req: NormalizedRequest) => Promise<RouteAuth>
  listTokens: () => Promise<AiToken[]>
  /** 固定窗口限流（计数在 KV） */
  limit: {
    hit: (name: string, limit: number, windowMs: number, key: string) => Promise<{ allowed: boolean; retryAfterSec: number }>
    reset: (name: string, key: string) => Promise<void>
  }
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v)
}

function num(v: unknown): number | undefined {
  if (v == null || v === '') return undefined
  const n = Number(v)
  return Number.isFinite(n) ? n : undefined
}

function fail(status: number, message: string): Error {
  return Object.assign(new Error(message), { status })
}

/** SQL 能力单点守卫：无 SqlStore 的部署形态（如热铁盒云函数）显式 503，不靠 ! 断言硬闯 */
function requireSql(sql: SqlStore | undefined): SqlStore {
  if (!sql) throw fail(503, '当前部署形态未接入 SQL 存储：账户与策略域依赖 SqlStore')
  return sql
}

export async function handleAccountRoutes(action: string, ctx: AccountRouteCtx): Promise<ApiResult | null> {
  const { req, b, sql, auth: authFacade, catalog, source, clock, requirePerm, requireSession } = ctx
    // ===== 管理（仅会话）：账户管理 / 口令管理 =====
    if (action === 'accounts.list') {
      const auth = await requirePerm(req, 'accounts.view')
      if (!ctx.auth) throw fail(503, '未接入账户体系')
      return { status: 200, body: { accounts: await ctx.auth.listUsers(auth.adminCookie!) } }
    }

    // 通用关系（元组）管理：壳只认 user / relation / 对象类型，业务词（如 project）由调用方给
    if (action === 'relations.list') {
      await requirePerm(req, 'accounts.view')
      if (!ctx.sql) throw fail(503, '未接入关系库')
      const userId = str(b.userId).trim()
      const relation = str(b.relation).trim() || 'member'
      const type = str(b.type).trim()
      if (!userId) throw fail(400, '请提供 userId')
      if (!type) throw fail(400, '请提供对象类型 type')
      return { status: 200, body: { userId, relation, type, ids: await relationsOf(ctx.sql, userId, relation, type) } }
    }

    if (action === 'relations.set') {
      await requirePerm(req, 'accounts.role')
      if (!ctx.sql) throw fail(503, '未接入关系库')
      const userId = str(b.userId).trim()
      const relation = str(b.relation).trim() || 'member'
      const type = str(b.type).trim()
      if (!userId) throw fail(400, '请提供 userId')
      if (!type) throw fail(400, '请提供对象类型 type')
      const ids = Array.isArray(b.ids) ? b.ids.map((v) => str(v).trim()).filter(Boolean) : null
      if (!ids) throw fail(400, 'ids 必须是数组')
      return { status: 200, body: { userId, relation, type, ids: await setRelations(ctx.sql, userId, relation, type, ids, str(b.addedBy) || 'admin') } }
    }

    if (action === 'accounts.create') {
      const auth = await requirePerm(req, 'accounts.invite')
      if (!ctx.auth) throw fail(503, '未接入账户体系')
      const account = str(b.account).trim()
      if (!account) throw fail(400, '请填写账号')
      if (str(b.password).length < 8) throw fail(400, '密码至少 8 位')
      await ctx.auth.createUser(auth.adminCookie!, { account, password: str(b.password), name: str(b.name) || undefined })
      return { status: 200, body: { ok: true } }
    }

    if (action === 'accounts.password') {
      const auth = await requirePerm(req, 'accounts.reset')
      if (!ctx.auth) throw fail(503, '未接入账户体系')
      if (str(b.password).length < 8) throw fail(400, '密码至少 8 位')
      await ctx.auth.setUserPassword(auth.adminCookie!, str(b.userId), str(b.password))
      return { status: 200, body: { ok: true } }
    }

    if (action === 'accounts.ban') {
      const auth = await requirePerm(req, 'accounts.ban')
      if (!ctx.auth) throw fail(503, '未接入账户体系')
      const userId = str(b.userId).trim()
      if (!userId) throw fail(400, '缺少账号标识')
      const banning = b.banned !== false
      if (banning && userId === auth.userId) throw fail(400, '不能封禁当前登录的账号')
      if (banning) {
        // 最后一个可用管理员被封 = 全员锁死，必须先换人再封
        const sql = requireSql(ctx.sql)
        const rows = await sql.exec(`SELECT role FROM user WHERE id = ?`, [userId])
        if (!rows[0]) throw fail(404, '账号不存在')
        if (String(rows[0]['role'] ?? '') === 'admin') {
          const others = await sql.exec(
            `SELECT COUNT(*) AS c FROM user WHERE role = 'admin' AND id <> ? AND (banned IS NULL OR banned = 0)`,
            [userId],
          )
          if (Number(others[0]?.['c'] ?? 0) === 0) throw fail(400, '至少要保留一个未被封禁的管理员账号')
        }
      }
      await ctx.auth.setBanned(auth.adminCookie!, userId, banning)
      return { status: 200, body: { ok: true } }
    }

    if (action === 'tokens.list') {
      await requirePerm(req, 'settings.view')
      const now = clock.now()
      const tokens = (await ctx.listTokens()).map((t) => ({
        // token 是哈希（撤销句柄），不是明文；明文只在创建那一次返回
        token: t.token,
        prefix: t.prefix ?? tokenPrefix(t.token),
        note: t.note,
        scope: t.scope ?? 'write',
        lastUsedAt: t.lastUsedAt ?? null,
        createdAt: t.createdAt,
        expiresAt: t.expiresAt,
        remainingMs: remainingMs(t, now),
        active: isActive(t, now),
      }))
      return { status: 200, body: { tokens } }
    }

    if (action === 'tokens.create') {
      const auth = await requirePerm(req, 'settings.manage')
      const now = clock.now()
      const secret = randomToken(24)
      const scope: 'read' | 'write' = str(b.scope) === 'read' ? 'read' : 'write'
      const record: AiToken = {
        token: secret,
        prefix: tokenPrefix(secret),
        note: str(b.note),
        scope,
        createdAt: now,
        // 默认 30 天（调用方可传 ttlMs 覆盖）：长期有效令牌是最常见的凭据事故来源
        expiresAt: now + normalizeTokenTtl(num(b.ttlMs) ?? 30 * 24 * 60 * 60 * 1000),
      }
      await saveAiToken(ctx.sql, ctx.db, record)
      // 明文只在这里出现一次；列表与库内都只有哈希与前缀
      return { status: 200, body: { ...record, token: secret } }
    }

    if (action === 'tokens.revoke') {
      const auth = await requirePerm(req, 'settings.manage')
      const token = str(b.token)
      if (token) await revokeAiToken(ctx.sql, ctx.db, token)
      return { status: 200, body: { ok: true } }
    }

    if (action === 'audit.list') {
      await requirePerm(req, 'audit.view')
      const q = { ...req.query, ...b }
      const outcome = str(q.outcome)
      const query = {
        projectId: str(q.projectId) || undefined,
        action: str(q.action) || undefined,
        actorId: str(q.actorId) || undefined,
        actorLabel: str(q.actorLabel) || undefined,
        outcome: (outcome === 'success' || outcome === 'denied' || outcome === 'failed' ? outcome : undefined) as AuditQuery['outcome'],
        requestId: str(q.requestId) || undefined,
        from: num(q.from),
        to: num(q.to),
        limit: num(q.limit),
        offset: num(q.offset),
      }
      return { status: 200, body: { entries: await listAuditEntries(ctx.db, ctx.sql, query) } }
    }

    if (action === 'audit.export') {
      await requirePerm(req, 'audit.view')
      const q = { ...req.query, ...b }
      // 导出是一次有界读取：5000 行为上限，配合时间范围做归档；CSV 已做公式注入转义。
      const entries = await listAuditEntries(ctx.db, ctx.sql, {
        projectId: str(q.projectId) || undefined,
        action: str(q.action) || undefined,
        outcome: ['success', 'denied', 'failed'].includes(str(q.outcome)) ? (str(q.outcome) as AuditQuery['outcome']) : undefined,
        from: num(q.from),
        to: num(q.to),
        limit: Math.min(5000, num(q.limit) ?? 5000),
        offset: num(q.offset) ?? 0,
      })
      const csv = toCsv(
        ['时间', '请求ID', '动作', '结果', '状态码', '操作者', '操作者类型', '项目', '目标', '原因'],
        entries.map((e) => [
          new Date(e.at).toISOString(), e.requestId, e.action, e.outcome, e.status ?? '',
          e.actorLabel, e.actorKind, e.projectId ?? '', e.targetId ?? '', e.reason ?? '',
        ]),
      )
      return {
        status: 200, body: csv, text: true,
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': `attachment; filename="audit-${new Date().toISOString().slice(0, 10)}.csv"`,
        },
      }
    }

    // ===== 账户域：系统设置 / 角色权限 / 邀请与审批 / 管理员重置 / 我的会话 =====
    // 站点来源运行时推导（不写死 localhost、不做手工配置）；拿不到合法来源直接拒绝
    const originOf = () => {
      const origin = deriveRequestOrigin(req.headers)
      if (!origin) throw fail(400, '无法确定站点地址：请从正常页面发起操作')
      return origin
    }

    // ===== 登录态无关的找回密码，以及登录态内的自助改密（热铁盒/本地统一走这些动作） =====
    if (action === 'auth.forgot') {
      const self = ctx.auth?.selfService
      if (!self) throw fail(503, '未接入账户体系')
      const email = str(b.email).trim().toLowerCase()
      if (!isEmailLike(email)) throw fail(400, '请填写有效邮箱')
      // 邮件是被反复触发就会产生真实成本与骚扰的通道：同邮箱+IP 每小时 5 次
      const gate = await ctx.limit.hit('forgot', 5, 60 * 60 * 1000, `${clientIp(req) ?? 'local'}|${email}`)
      if (!gate.allowed) throw fail(429, `请求过于频繁，请 ${gate.retryAfterSec} 秒后再试`)
      const channels = await projectChannels(catalog, source, 'cockpit').catch(() => null)
      if (!channels?.email.available) throw fail(503, '未配置可用的邮件服务：请先在「服务与配置」登记并绑定邮件服务')
      await self.requestPasswordReset(email, originOf())
      return { status: 200, body: { ok: true } }
    }

    if (action === 'auth.reset') {
      const self = ctx.auth?.selfService
      if (!self) throw fail(503, '未接入账户体系')
      const token = str(b.token).trim()
      const next = str(b.newPassword)
      if (!token) throw fail(400, '缺少重置令牌')
      if (next.length < 8) throw fail(400, '密码至少 8 位')
      await self.resetPassword(token, next)
      return { status: 200, body: { ok: true } }
    }

    if (action === 'auth.changePassword') {
      const auth = await requireSession(req)
      const self = ctx.auth?.selfService
      if (!self) throw fail(503, '未接入账户体系')
      const next = str(b.newPassword)
      if (next.length < 8) throw fail(400, '密码至少 8 位')
      await self.changePassword(auth.adminCookie ?? req.headers['cookie'] ?? '', str(b.oldPassword), next)
      return { status: 200, body: { ok: true } }
    }

    if (action === 'settings.get') {
      await requirePerm(req, 'settings.view')
      const projectId = str(b.projectId) || 'cockpit'
      const policy = await getPolicy(requireSql(sql), projectId)
      const channels = await projectChannels(catalog, source, projectId).catch(() => null)
      return { status: 200, body: { policy, channels } }
    }

    if (action === 'settings.update') {
      const auth = await requirePerm(req, 'settings.manage')
      const projectId = str(b.projectId) || 'cockpit'
      const prev = await getPolicy(requireSql(sql), projectId)
      const registrationMode = str(b.registrationMode) || prev.registrationMode
      if (!['closed', 'approval', 'open'].includes(registrationMode)) throw fail(400, '注册策略不合法（closed / approval / open）')
      const emailMode = str(b.emailMode) || prev.emailMode
      if (!['off', 'optional', 'required'].includes(emailMode)) throw fail(400, '邮箱字段策略不合法（off / optional / required）')
      const phoneMode = str(b.phoneMode) || prev.phoneMode
      if (!['off', 'optional', 'required'].includes(phoneMode)) throw fail(400, '手机字段策略不合法（off / optional / required）')
      const securityQuestion = b.securityQuestion === undefined ? prev.securityQuestion : (b.securityQuestion === true || b.securityQuestion === 'true' || b.securityQuestion === 1)
      const policy = await savePolicy(requireSql(sql), {
        projectId, registrationMode: registrationMode as ProjectPolicy['registrationMode'],
        emailMode: emailMode as ProjectPolicy['emailMode'], phoneMode: phoneMode as ProjectPolicy['phoneMode'],
        securityQuestion, updatedAt: prev.updatedAt,
      })
      return { status: 200, body: { policy } }
    }

    if (action === 'roles.list') {
      await requirePerm(req, 'roles.view')
      return { status: 200, body: { roles: await listRoles(requireSql(sql)), permissions: PERMISSIONS } }
    }

    if (action === 'roles.upsert') {
      const auth = await requirePerm(req, 'roles.manage')
      const permissions = Array.isArray(b.permissions) ? b.permissions.filter((x): x is string => typeof x === 'string') : []
      const role = await upsertRole(requireSql(sql), { key: str(b.key), name: str(b.name), description: str(b.description) || undefined, permissions })
      return { status: 200, body: { role } }
    }

    if (action === 'roles.remove') {
      const auth = await requirePerm(req, 'roles.manage')
      await removeRole(requireSql(sql), str(b.key))
      return { status: 200, body: { ok: true } }
    }

    if (action === 'accounts.invite') {
      const auth = await requirePerm(req, 'accounts.invite')
      if (!ctx.auth) throw fail(503, '未接入账户体系')
      const email = str(b.email).trim().toLowerCase()
      if (!isEmailLike(email)) throw fail(400, '请填写有效邮箱')
      const role = str(b.role) || 'member'
      if (!(await listRoles(requireSql(sql))).some((r) => r.key === role)) throw fail(400, `角色不存在：${role}`)
      const existing = await requireSql(sql).exec('SELECT id FROM user WHERE email = ?', [email])
      if (existing.length) throw fail(400, '该邮箱已有账号')
      const temp = randomPassword()
      await ctx.auth.createUser(auth.adminCookie!, { account: email, password: temp, name: str(b.name) || undefined })
      const rows = await requireSql(sql).exec('SELECT id FROM user WHERE email = ?', [email])
      const userId = String(rows[0]?.['id'] ?? '')
      if (!userId) throw fail(400, '创建账户失败')
      if (ctx.auth?.accountControl) await ctx.auth.accountControl.setUserRole(auth.adminCookie!, userId, role)
      await requireSql(sql).exec('UPDATE user SET must_change_password = 1 WHERE id = ?', [userId])
      const channels = await projectChannels(catalog, source, 'cockpit').catch(() => null)
      let mode: 'email' | 'password' = 'password'
      if (channels?.email.available && ctx.auth?.selfService) {
        try { await ctx.auth.selfService.requestPasswordReset(email, originOf()); mode = 'email' } catch { mode = 'password' }
      }
      return { status: 200, body: mode === 'email' ? { ok: true, mode, userId } : { ok: true, mode, userId, initialPassword: temp } }
    }

    if (action === 'accounts.setRole') {
      const auth = await requirePerm(req, 'accounts.role')
      if (!ctx.auth?.accountControl) throw fail(503, '未接入账户体系')
      const userId = str(b.userId)
      const role = str(b.role)
      if (!(await listRoles(requireSql(sql))).some((r) => r.key === role)) throw fail(400, `角色不存在：${role}`)
      const cur = await requireSql(sql).exec('SELECT role FROM user WHERE id = ?', [userId])
      if (!cur[0]) throw fail(404, '账号不存在')
      if (String(cur[0]['role'] ?? '') === 'admin' && role !== 'admin') {
        const admins = await requireSql(sql).exec(`SELECT COUNT(*) AS c FROM user WHERE role = 'admin' AND (banned IS NULL OR banned = 0)`)
        if (Number(admins[0]?.['c'] ?? 0) <= 1) throw fail(400, '至少要保留一个管理员账号')
      }
      await ctx.auth.accountControl.setUserRole(auth.adminCookie!, userId, role)
      return { status: 200, body: { ok: true } }
    }

    if (action === 'accounts.resetPassword') {
      const auth = await requirePerm(req, 'accounts.reset')
      if (!ctx.auth) throw fail(503, '未接入账户体系')
      const userId = str(b.userId)
      const rows = await requireSql(sql).exec('SELECT id, email FROM user WHERE id = ?', [userId])
      const u = rows[0]
      if (!u) throw fail(404, '账号不存在')
      const email = String(u['email'] ?? '')
      const channels = await projectChannels(catalog, source, 'cockpit').catch(() => null)
      if (channels?.email.available && ctx.auth?.selfService && isEmailLike(email)) {
        await ctx.auth.selfService.requestPasswordReset(email, originOf())
        return { status: 200, body: { ok: true, mode: 'email' } }
      }
      const temp = randomPassword()
      await ctx.auth.setUserPassword(auth.adminCookie!, userId, temp)
      await requireSql(sql).exec('UPDATE user SET must_change_password = 1 WHERE id = ?', [userId])
      return { status: 200, body: { ok: true, mode: 'password', initialPassword: temp } }
    }

    if (action === 'accounts.revoke') {
      const auth = await requirePerm(req, 'accounts.ban')
      if (!ctx.auth?.accountControl) throw fail(503, '未接入账户体系')
      await ctx.auth.accountControl.revokeUserSessions(str(b.userId))
      return { status: 200, body: { ok: true } }
    }

    if (action === 'accounts.approve') {
      const auth = await requirePerm(req, 'accounts.invite')
      if (!ctx.auth?.accountControl) throw fail(503, '未接入账户体系')
      await ctx.auth.accountControl.setPending(str(b.userId), false)
      return { status: 200, body: { ok: true } }
    }

    if (action === 'accounts.reject') {
      const auth = await requirePerm(req, 'accounts.invite')
      await requireSql(sql).exec(`UPDATE user SET banned = 1, ban_reason = 'rejected' WHERE id = ?`, [str(b.userId)])
      return { status: 200, body: { ok: true } }
    }

    if (action === 'sessions.list') {
      const auth = await requireSession(req)
      if (!ctx.auth?.selfService) throw fail(503, '未接入账户体系')
      return { status: 200, body: { sessions: await ctx.auth.selfService.listMySessions(auth.adminCookie!) } }
    }

    if (action === 'sessions.revokeOthers') {
      const auth = await requireSession(req)
      if (!ctx.auth?.selfService) throw fail(503, '未接入账户体系')
      await ctx.auth.selfService.revokeOtherSessions(auth.adminCookie!)
      return { status: 200, body: { ok: true } }
    }

    // ===== 两步验证（TOTP + 一次性备份码）：自助管理，需已登录会话 =====
    if (action === 'auth.mfa.enable' || action === 'auth.mfa.confirm' || action === 'auth.mfa.disable') {
      const me = await requireSession(req)
      const mfa = ctx.auth?.mfa
      if (!mfa) throw fail(503, '当前认证方式未启用两步验证')
      const cookie = me.adminCookie ?? req.headers['cookie'] ?? ''
      const call = async <T>(work: () => Promise<T>): Promise<T> => {
        try { return await work() } catch (e) { throw fail(400, e instanceof Error ? e.message : String(e)) }
      }
      if (action === 'auth.mfa.enable') {
        const password = str(b.password)
        if (!password) throw fail(400, '请输入当前密码以确认身份')
        const out = await call(() => mfa.enableTwoFactor(cookie, password))
        return { status: 200, body: { ok: true, totpURI: out.totpURI, backupCodes: out.backupCodes } }
      }
      if (action === 'auth.mfa.confirm') {
        const code = str(b.code).trim()
        if (!code) throw fail(400, '请输入验证器 App 中的 6 位验证码')
        const rotated = await call(() => mfa.confirmEnableTwoFactor(cookie, code))
        return { status: 200, body: { ok: true }, cookies: rotated }
      }
      const password = str(b.password)
      if (!password) throw fail(400, '请输入当前密码以确认身份')
      const rotated = await call(() => mfa.disableTwoFactor(cookie, password))
      return { status: 200, body: { ok: true }, cookies: rotated }
    }

    if (action === 'auth.register') {
      if (!ctx.auth) throw fail(503, '未接入账户体系')
      const email = str(b.email).trim().toLowerCase()
      if (!isEmailLike(email)) throw fail(400, '请填写有效邮箱')
      const password = str(b.password)
      if (password.length < 6) throw fail(400, '密码至少 6 位')
      const policy = await getPolicy(requireSql(sql), 'cockpit')
      if (policy.registrationMode === 'closed') throw fail(403, '当前未开放自助注册，请联系管理员邀请')
      const exists = await requireSql(sql).exec('SELECT id FROM user WHERE email = ?', [email])
      if (exists.length) throw fail(400, '该邮箱已有账号')
      await ctx.auth.createUser('', { account: email, password, name: str(b.name) || undefined })
      const rows = await requireSql(sql).exec('SELECT id FROM user WHERE email = ?', [email])
      const userId = String(rows[0]?.['id'] ?? '')
      if (!userId) throw fail(400, '注册失败')
      if (ctx.auth?.accountControl) await ctx.auth.accountControl.setUserRole('', userId, 'member')
      if (policy.registrationMode === 'approval' && ctx.auth?.accountControl) await ctx.auth.accountControl.setPending(userId, true)
      return { status: 200, body: { ok: true, mode: policy.registrationMode } }
    }

  return null
}
