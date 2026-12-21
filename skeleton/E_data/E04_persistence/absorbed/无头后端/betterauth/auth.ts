/**
 * 账户面适配器（Better Auth = 2026 自托管默认，MIT、存你自己库）：
 * 认证表（user/session/account/verification）落 libsql——线上 Turso 同库、本地回退 SQLite 文件。
 * 实现 kernel AuthFacade 端口；业务只认端口，换认证库 = 换这个适配器。
 */

import { AsyncLocalStorage } from 'node:async_hooks'
import { createClient, type Client } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { deriveRequestOrigin } from '../../kernel/domain/http-origin.ts'
import type { PasswordResetEvent, PasswordResetHandler } from '../../kernel/ports/auth.ts'
import type { ApiCookie } from '../../kernel/ports/server.ts'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { admin, username, twoFactor } from 'better-auth/plugins'
import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core'
import type {
  AccountView,
  AuthCapabilities,
  AuthFacade,
  AuthSession,
  MySessionView,
} from '../../kernel/ports/auth.ts'

// ---------- 表（better-auth 约定形状 + admin 插件扩展列） ----------

const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: text('email_verified').notNull(),
  image: text('image'),
  createdAt: text('created_at'),
  updatedAt: text('updated_at'),
  role: text('role'),
  banned: integer('banned'),
  banReason: text('ban_reason'),
  banExpires: text('ban_expires'),
  username: text('username'),
  displayUsername: text('display_username'),
  mustChangePassword: integer('must_change_password'),
  // twoFactor 插件扩展列（false = 未开启两步验证）
  twoFactorEnabled: integer('two_factor_enabled', { mode: 'boolean' }),
})
/** 两步验证密钥与一次性备份码（twoFactor 插件约定模型名 twoFactor → 表 two_factor） */
const twoFactorTable = sqliteTable('two_factor', {
  id: text('id').primaryKey(),
  secret: text('secret').notNull(),
  backupCodes: text('backup_codes').notNull(),
  userId: text('user_id').notNull(),
  verified: integer('verified'),
  failedVerificationCount: integer('failed_verification_count'),
  lockedUntil: text('locked_until'),
})
const session = sqliteTable('session', {
  id: text('id').primaryKey(),
  expiresAt: text('expires_at').notNull(),
  token: text('token').notNull().unique(),
  createdAt: text('created_at'),
  updatedAt: text('updated_at'),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id').notNull(),
  impersonatedBy: text('impersonated_by'),
})
const account = sqliteTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull(),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: text('access_token_expires_at'),
  refreshTokenExpiresAt: text('refresh_token_expires_at'),
  scope: text('scope'),
  password: text('password'),
  createdAt: text('created_at'),
  updatedAt: text('updated_at'),
})
const verification = sqliteTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at'),
  updatedAt: text('updated_at'),
})

const DDL = [
  `CREATE TABLE IF NOT EXISTS user (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, email_verified TEXT NOT NULL DEFAULT '0', image TEXT, created_at TEXT, updated_at TEXT, role TEXT, banned INTEGER, ban_reason TEXT, ban_expires TEXT, username TEXT, display_username TEXT, must_change_password INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS session (id TEXT PRIMARY KEY, expires_at TEXT NOT NULL, token TEXT NOT NULL UNIQUE, created_at TEXT, updated_at TEXT, ip_address TEXT, user_agent TEXT, user_id TEXT NOT NULL, impersonated_by TEXT)`,
  `CREATE TABLE IF NOT EXISTS account (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, provider_id TEXT NOT NULL, user_id TEXT NOT NULL, access_token TEXT, refresh_token TEXT, id_token TEXT, access_token_expires_at TEXT, refresh_token_expires_at TEXT, scope TEXT, password TEXT, created_at TEXT, updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS verification (id TEXT PRIMARY KEY, identifier TEXT NOT NULL, value TEXT NOT NULL, expires_at TEXT NOT NULL, created_at TEXT, updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS two_factor (id TEXT PRIMARY KEY, secret TEXT NOT NULL, backup_codes TEXT NOT NULL, user_id TEXT NOT NULL, verified INTEGER, failed_verification_count INTEGER, locked_until TEXT)`,
]

/** 两步验证挑战 Cookie（better-auth 约定名：http 场景无 __Secure- 前缀） */
export const TWO_FACTOR_COOKIE = 'better-auth.two_factor'

/** Set-Cookie 头 → ApiCookie（name/value/options）；value 解码一次（与 session cookie 同一约定） */
function parseSetCookie(header: string): ApiCookie | null {
  const [pair = '', ...attrs] = header.split(';').map((part) => part.trim())
  const eq = pair.indexOf('=')
  if (eq <= 0) return null
  const name = pair.slice(0, eq)
  let value = pair.slice(eq + 1)
  try { value = decodeURIComponent(value) } catch { /* 非法编码保留原值 */ }
  let maxAge: number | undefined
  for (const attr of attrs) {
    const [k, v] = attr.split('=').map((part) => part.trim())
    if ((k ?? '').toLowerCase() === 'max-age') {
      const n = Number(v)
      if (Number.isFinite(n)) maxAge = n * 1000
    }
  }
  return { name, value, options: { path: '/', httpOnly: true, sameSite: 'Lax', secure: true, maxAge } }
}

/** 响应头里全部 Set-Cookie → ApiCookie[]（会话轮换后写回浏览器） */
function sessionCookiesOf(headers: Headers): ApiCookie[] {
  return headers.getSetCookie().map(parseSetCookie).filter((c): c is ApiCookie => Boolean(c))
}

/** better-auth 的 APIError → 用户能看懂的中文错误（保留业务语义，不把英文原文甩给界面） */
function translateAuthError(error: unknown, fallback: string): Error {
  const body = (error as { body?: { code?: string; message?: string } } | null)?.body
  const code = String(body?.code ?? '')
  const map: Record<string, string> = {
    INVALID_CODE: '验证码不正确',
    INVALID_BACKUP_CODE: '备份码不正确或已使用过',
    INVALID_TWO_FACTOR_COOKIE: '验证已过期，请返回登录页重新输入账号密码',
    TOTP_NOT_ENABLED: '该账号尚未开启两步验证',
    TOTP_ALREADY_ENABLED: '该账号已开启两步验证，不能重复开启',
    TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: '尝试次数过多，请返回登录页重新登录',
    ACCOUNT_TEMPORARILY_LOCKED: '尝试次数过多，账号已临时锁定，请稍后再试',
    INVALID_PASSWORD: '密码不正确',
    TWO_FACTOR_NOT_ENABLED: '该账号未开启两步验证',
  }
  if (map[code]) return new Error(map[code])
  const msg = error instanceof Error ? error.message : String(error)
  return new Error(`${fallback}${msg ? `：${msg}` : ''}`)
}

/** better-auth 会话 Cookie 名（http 场景无 __Secure- 前缀） */
export const AUTH_COOKIE = 'better-auth.session_token'

export interface BetterAuthFacadeOptions {
  /** 远端 libsql（Turso）地址与令牌；两者都给才用远端 */
  url?: string
  authToken?: string
  /** 无远端时的本地 SQLite 文件 */
  fallbackFile: string
  /** better-auth baseURL（登录/回调地址推导） */
  baseURL?: string
  /** 允许的前端来源（开发台 5173 经代理调用需要放行） */
  trustedOrigins?: string[]
  /** 密码重置事件回调：只透传 { 邮箱、姓名、token、当次请求来源 }，不产出链接；未配则关闭找回入口 */
  onPasswordResetRequested?: PasswordResetHandler
  /** 账号域审计回调（找回申请/完成、改密等）；由组合根桥接到项目的审计写入器，失败不阻断主流程 */
  onAudit?: (action: string, label: string) => void | Promise<void>
}

export function createBetterAuthFacade(
  opts: BetterAuthFacadeOptions,
): AuthFacade & Required<AuthCapabilities> & { handler: (req: Request) => Promise<Response> } {
  const client: Client = opts.url && opts.authToken
    ? createClient({ url: opts.url, authToken: opts.authToken })
    : createClient({ url: `file:${opts.fallbackFile}` })
  const db = drizzle(client)

  const auth = betterAuth({
    baseURL: opts.baseURL,
    trustedOrigins: opts.trustedOrigins,
    database: drizzleAdapter(db, { provider: 'sqlite', schema: { user, session, account, verification, twoFactor: twoFactorTable } }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      resetPasswordTokenExpiresIn: 1800,
      // 重置密码成功后吊销该用户全部会话（旧设备立即失效）
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: async ({ user: u }: { user: { email: string } }) => {
        await emit('password.reset.completed', u.email)
      },
      ...(opts.onPasswordResetRequested
        ? {
            sendResetPassword: async ({ user, token }: { user: { email: string; name?: string | null }; token: string }) => {
              await emit('password.reset.requested', user.email)
              const event: PasswordResetEvent = {
                email: user.email, name: user.name ?? undefined, token,
                origin: originContext.getStore()?.origin,
              }
              await opts.onPasswordResetRequested!(event)
            },
          }
        : {}),
    },
    plugins: [admin(), username(), twoFactor()],
  })

  async function ensureTables(): Promise<void> {
    for (const sql of DDL) await client.execute(sql)
    // 存量库迁移：username 插件需要的列（已存在则忽略）
    for (const sql of [`ALTER TABLE user ADD COLUMN username TEXT`, `ALTER TABLE user ADD COLUMN display_username TEXT`, `ALTER TABLE user ADD COLUMN must_change_password INTEGER DEFAULT 0`, `ALTER TABLE user ADD COLUMN two_factor_enabled INTEGER`]) {
      await client.execute(sql).catch(() => {})
    }
  }
  // 建表只做一次（幂等 DDL），失败留给你检查库权限
  void ensureTables().catch((e) => console.error('✗ 认证表初始化失败：', e))

  const adminHeaders = (adminCookie: string) => new Headers({ cookie: adminCookie })

  /** 从 Set-Cookie 列表中取 better-auth 会话 token（解码一次；与 cookieHeader 的编码约定对称） */
  function sessionTokenOf(setCookies: readonly string[]): string {
    const hit = setCookies.find((c) => c.startsWith(`${AUTH_COOKIE}=`))
    if (!hit) return ''
    const raw = hit.slice(AUTH_COOKIE.length + 1).split(';')[0] ?? ''
    try { return decodeURIComponent(raw) } catch { return raw }
  }

  /** 按会话 token 查过期时间（查不到给 7 天默认值） */
  async function sessionExpiresAt(token: string): Promise<number> {
    const sess = await auth.api.getSession({ headers: new Headers({ cookie: `${AUTH_COOKIE}=${encodeURIComponent(token)}` }) }).catch(() => null)
    const raw = sess?.session?.expiresAt as unknown
    const parsed = raw ? Date.parse(String(raw)) : NaN
    return Number.isFinite(parsed) ? parsed : Date.now() + 7 * 24 * 60 * 60 * 1000
  }

  /** 审计发射：失败吞掉，不影响认证主流程 */
  async function emit(action: string, label: string): Promise<void> {
    try { await opts.onAudit?.(action, label) } catch { /* 审计是尽力而为 */ }
  }

  /** 吊销某用户全部会话（改密/重置/停用后旧设备立即失效） */
  async function revokeUserSessions(userId: string): Promise<void> {
    await client.execute({ sql: 'DELETE FROM session WHERE user_id = ?', args: [userId] })
  }

  /** 用户名归一：username 插件只接受字母/数字/下划线，且必须以合法字符起头 */
  function safeUsername(raw: string): string {
    let u = raw.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '')
    if (!u) u = 'user'
    if (!/^[a-z]/.test(u)) u = `u_${u}`
    return u.slice(0, 24)
  }

  /** 账号归一：含 @ 视为邮箱，否则视为用户名（内部占位邮箱，仅用于登录映射） */
  function splitAccount(account: string): { email: string; username: string } {
    const name = account.trim()
    if (name.includes('@')) return { email: name.toLowerCase(), username: safeUsername(name.split('@')[0]!) }
    return { email: `${name.toLowerCase()}@users.local`, username: safeUsername(name) }
  }

  // 登录失败计数（进程内）：key = 账号|IP，5 次失败锁 15 分钟
  const signInFails = new Map<string, { n: number; until: number }>()
  // 当次请求的站点来源（异步上下文传递，避免并发找回串台）：handler 与 requestPasswordReset 都在各自上下文里运行
  const originContext = new AsyncLocalStorage<{ origin?: string }>()

  return {
    async hasUsers() {
      const r = await client.execute('SELECT COUNT(*) AS c FROM user')
      return Number(r.rows[0]?.c ?? 0) > 0
    },
    async initAdmin(account, password, boundEmail) {
      if (await this.hasUsers()) throw new Error('已存在账户，禁止重复初始化')
      const { email: derivedEmail, username } = splitAccount(account)
      const email = (boundEmail?.trim().toLowerCase() || derivedEmail)
      const res = await auth.api.signUpEmail({
        body: { email, password, name: username, username },
      })
      if (!res?.user?.id) throw new Error('初始化失败：注册未返回用户')
      await client.execute({ sql: `UPDATE user SET role = 'admin' WHERE email = ?`, args: [email] })
    },
    async login(account, password) {
      const res = account.includes('@')
        ? await auth.api.signInEmail({ body: { email: account.trim().toLowerCase(), password }, returnHeaders: true })
        : await auth.api.signInUsername({ body: { username: account.trim(), password }, returnHeaders: true })
      const setCookies = res.headers?.getSetCookie?.() ?? []
      // 账号已开两步验证：密码正确但尚未建立会话；把短期挑战凭据（Cookie）交回浏览器，等第二步验证
      if ((res.response as { twoFactorRedirect?: boolean } | undefined)?.twoFactorRedirect) {
        const challenge = setCookies.map(parseSetCookie).find((c): c is ApiCookie => Boolean(c && c.name === TWO_FACTOR_COOKIE && c.value))
        if (!challenge) throw new Error('登录失败：两步验证挑战未签发')
        return { status: 'twoFactorRequired' as const, challengeCookies: [challenge] }
      }
      const token = sessionTokenOf(setCookies)
      if (!token) throw new Error('登录失败：未取得会话')
      return { status: 'ok' as const, token, expiresAt: await sessionExpiresAt(token) }
    },
    async resolveSession(cookie): Promise<AuthSession | null> {
      if (!cookie) return null
      const sess = await auth.api.getSession({ headers: new Headers({ cookie }) }).catch(() => null)
      if (!sess?.user) return null
      const u = sess.user as { username?: string }
      // 扩展列（must_change_password / role / username / two_factor_enabled）不在 Better Auth 默认返回字段里，直接从同库补读
      const extra = await client.execute({ sql: 'SELECT username, role, must_change_password, two_factor_enabled FROM user WHERE id = ?', args: [sess.user.id] }).catch(() => null)
      const row = extra?.rows?.[0] as Record<string, unknown> | undefined
      return {
        userId: sess.user.id, email: sess.user.email,
        username: String(row?.username ?? u.username ?? '') || undefined,
        role: String(row?.role ?? sess.user.role ?? 'user'),
        mustChangePassword: Number(row?.must_change_password ?? 0) === 1,
        twoFactorEnabled: Number(row?.two_factor_enabled ?? 0) === 1,
      }
    },
    async logout(token) {
      await auth.api.signOut({ headers: new Headers({ cookie: `${AUTH_COOKIE}=${token}` }) })
    },
    async listUsers(adminCookie): Promise<AccountView[]> {
      if (!adminCookie) {
        // AI 令牌通道没有会话 Cookie：直接读同一张表（只读，字段与 admin 插件返回一致）
        const r = await client.execute('SELECT id, name, email, username, role, banned, ban_reason, must_change_password FROM user ORDER BY created_at DESC LIMIT 200')
        return r.rows.map((x) => ({
          id: String(x.id ?? ''), account: String(x.username ?? x.email ?? ''), email: String(x.email ?? ''),
          name: String(x.name ?? ''), role: String(x.role ?? 'user'), banned: Number(x.banned ?? 0) === 1,
          pending: Number(x.banned ?? 0) === 1 && String(x.ban_reason ?? '') === 'pending',
          mustChangePassword: Number(x.must_change_password ?? 0) === 1,
        }))
      }
      const r = await auth.api.listUsers({ query: { limit: 100 }, headers: adminHeaders(adminCookie) })
      const db = await client.execute('SELECT id, username, role, banned, ban_reason, must_change_password FROM user')
      const byId = new Map(db.rows.map((x) => [String(x.id ?? ''), x as Record<string, unknown>]))
      return (r.users ?? []).map((u) => {
        const row = byId.get(u.id)
        const banned = row ? Number(row.banned ?? 0) === 1 : Boolean(u.banned)
        return {
          id: u.id, account: String(row?.username ?? u.email), email: u.email,
          name: u.name, role: String(row?.role ?? u.role ?? 'user'), banned,
          pending: banned && String(row?.ban_reason ?? '') === 'pending',
          mustChangePassword: Number(row?.must_change_password ?? 0) === 1,
        }
      })
    },
    async createUser(adminCookie, input) {
      // 走公开注册端点建号（username 插件钩子只挂在这里）；把关由壳的会话校验承担
      const { email, username } = splitAccount(input.account)
      let res: Awaited<ReturnType<typeof auth.api.signUpEmail>> | undefined
      try {
        res = await auth.api.signUpEmail({ body: { email, password: input.password, name: input.name || username, username } })
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        if (!/username/i.test(msg)) throw e
        // 用户名撞名（不同邮箱同前缀）：追加短随机后缀重试一次
        const alt = `${username}_${Math.random().toString(36).slice(2, 6)}`
        res = await auth.api.signUpEmail({ body: { email, password: input.password, name: input.name || alt, username: alt } })
      }
      if (!res?.user?.id) throw new Error('创建账户失败')
    },
    async setUserPassword(adminCookie, userId, password) {
      await auth.api.setUserPassword({ body: { userId, newPassword: password }, headers: adminHeaders(adminCookie) })
      await revokeUserSessions(userId)
    },
    async setBanned(adminCookie, userId, banned) {
      if (banned) {
        await auth.api.banUser({ body: { userId }, headers: adminHeaders(adminCookie) })
        await revokeUserSessions(userId)
      } else {
        await auth.api.unbanUser({ body: { userId }, headers: adminHeaders(adminCookie) })
      }
    },
    accountControl: {
      async setUserRole(_adminCookie, userId, role) {
        await client.execute({ sql: 'UPDATE user SET role = ? WHERE id = ?', args: [role, userId] })
      },
      async setPending(userId, pending) {
        if (pending) await client.execute({ sql: `UPDATE user SET banned = 1, ban_reason = 'pending' WHERE id = ?`, args: [userId] })
        else await client.execute({ sql: `UPDATE user SET banned = 0, ban_reason = NULL WHERE id = ?`, args: [userId] })
      },
      async revokeUserSessions(userId) {
        await revokeUserSessions(userId)
      },
    },
    selfService: {
      async requestPasswordReset(email, origin) {
        // 不传 redirectTo（框架不再负责邮件链接）；只把站点来源放进本次异步上下文供事件回调读取
        await originContext.run({ origin }, async () => {
          await auth.api.requestPasswordReset({ body: { email: email.toLowerCase() } })
        })
      },
      async resetPassword(token, newPassword) {
        await originContext.run({}, async () => {
          await auth.api.resetPassword({ body: { token, newPassword } })
        })
      },
      async changePassword(cookie, oldPassword, newPassword) {
        await auth.api.changePassword({
          body: { currentPassword: oldPassword, newPassword, revokeOtherSessions: true },
          headers: new Headers({ cookie }),
        })
        const sess = await auth.api.getSession({ headers: new Headers({ cookie }) }).catch(() => null)
        const userId = String(sess?.user?.id ?? '')
        if (userId) await client.execute({ sql: 'UPDATE user SET must_change_password = 0 WHERE id = ?', args: [userId] }).catch(() => {})
        await emit('password.changed', String(sess?.user?.username ?? sess?.user?.email ?? 'unknown'))
      },
      async listMySessions(cookie): Promise<MySessionView[]> {
        const headers = new Headers({ cookie })
        const [res, cur] = await Promise.all([
          auth.api.listSessions({ headers }),
          auth.api.getSession({ headers }).catch(() => null),
        ])
        const curId = String((cur?.session as { id?: string } | undefined)?.id ?? '')
        return ((res ?? []) as Array<Record<string, unknown>>).map((x) => ({
          id: String(x.id ?? ''),
          createdAt: x.createdAt ? String(x.createdAt) : undefined,
          expiresAt: x.expiresAt ? String(x.expiresAt) : undefined,
          ipAddress: x.ipAddress ? String(x.ipAddress) : undefined,
          userAgent: x.userAgent ? String(x.userAgent) : undefined,
          current: curId !== '' && String(x.id ?? '') === curId,
        }))
      },
      async revokeOtherSessions(cookie) {
        await auth.api.revokeOtherSessions({ headers: new Headers({ cookie }) })
      },
    },
    mfa: {
      async verifyLogin(cookie, code) {
        const trimmed = code.trim()
        // 6 位纯数字 = 验证器 TOTP；其余形态按一次性备份码（XXXXX-XXXXX）校验
        const headers = new Headers({ cookie })
        let res: { headers: Headers }
        try {
          res = /^\d{6}$/.test(trimmed)
            ? await auth.api.verifyTOTP({ body: { code: trimmed }, headers, returnHeaders: true })
            : await auth.api.verifyBackupCode({ body: { code: trimmed }, headers, returnHeaders: true })
        } catch (error) {
          throw translateAuthError(error, '两步验证失败')
        }
        const token = sessionTokenOf(res.headers.getSetCookie())
        if (!token) throw new Error('两步验证失败：未取得会话')
        return { token, expiresAt: await sessionExpiresAt(token) }
      },
      async enableTwoFactor(cookie, password) {
        try {
          const out = await auth.api.enableTwoFactor({ body: { password }, headers: new Headers({ cookie }) })
          if (out.method !== 'totp') throw new Error('仅支持验证器 App（TOTP）方式')
          return { totpURI: out.totpURI, backupCodes: out.backupCodes }
        } catch (error) {
          throw translateAuthError(error, '开启两步验证失败')
        }
      },
      async confirmEnableTwoFactor(cookie, code) {
        try {
          // 激活会换发会话（better-auth replaceSession）：取回 Set-Cookie 交调用方写回浏览器
          const res = await auth.api.verifyTOTP({ body: { code: code.trim() }, headers: new Headers({ cookie }), returnHeaders: true })
          return sessionCookiesOf(res.headers)
        } catch (error) {
          throw translateAuthError(error, '确认开启失败')
        }
      },
      async disableTwoFactor(cookie, password) {
        try {
          const res = await auth.api.disableTwoFactor({ body: { password }, headers: new Headers({ cookie }), returnHeaders: true })
          return sessionCookiesOf(res.headers)
        } catch (error) {
          throw translateAuthError(error, '关闭两步验证失败')
        }
      },
    },
    handler: async (req: Request) => originContext.run({ origin: deriveRequestOrigin(req.headers) }, async () => {
      // 自助改密（Better Auth 原生端点）在响应成功后补审计；身份在改密前解析（改密后旧会话即被吊销）
      const isChangePassword = req.method === 'POST' && new URL(req.url).pathname.endsWith('/change-password')
      let label = ''
      let userId = ''
      if (isChangePassword) {
        const sess = await auth.api.getSession({ headers: req.headers }).catch(() => null)
        const u = sess?.user as { id?: string; username?: string; email?: string } | undefined
        label = u?.username || u?.email || ''
        userId = u?.id || ''
      }
      // 登录失败限流（兜底：不依赖前端走哪条入口，直连 /api/auth/sign-in/* 同样受限；5 次失败锁 15 分钟）
      const pathname = new URL(req.url).pathname
      const isSignIn = req.method === 'POST' && (pathname.endsWith('/sign-in/email') || pathname.endsWith('/sign-in/username'))
      let lockKey = ''
      if (isSignIn) {
        const raw = await req.clone().text()
        let ident = ''
        try { const j = JSON.parse(raw) as { email?: string; username?: string }; ident = String(j.email ?? j.username ?? '').toLowerCase() } catch { /* 非法 JSON 交给下游报错 */ }
        const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0]?.trim() || 'local'
        lockKey = `${ident}|${ip}`
        const now = Date.now()
        const rec = signInFails.get(lockKey)
        if (rec && rec.until > now) {
          return new Response(JSON.stringify({ message: '登录失败次数过多，请 15 分钟后再试' }), { status: 429, headers: { 'content-type': 'application/json' } })
        }
        const res0 = await auth.handler(req)
        if (!res0.ok) {
          const n = (rec?.n ?? 0) + 1
          if (n >= 5) signInFails.set(lockKey, { n, until: now + 15 * 60 * 1000 })
          else signInFails.set(lockKey, { n, until: 0 })
        } else {
          signInFails.delete(lockKey)
        }
        return res0
      }
      const res = await auth.handler(req)
      if (isChangePassword && res.ok) {
        if (userId) await client.execute({ sql: 'UPDATE user SET must_change_password = 0 WHERE id = ?', args: [userId] }).catch(() => {})
        await emit('password.changed', label || 'unknown')
      }
      return res
    }),
  }
}
