/**
 * 认证入口路由：setup / login / me / logout。
 * 从 server-api 拆出保持壳文件精简；审计由调用方注入 auditAuth 统一记录。
 */
import type { ApiResult, KeyValueStore, NormalizedRequest } from './generated/project.generated.ts'
import type { AuthCapabilities, AuthFacade } from '@kernel/ports/auth.ts'
import type { Clock } from '@kernel/ports/clock.ts'
import type { SqlStore } from '@kernel/ports/server.ts'
import type { AdapterCatalog } from '@kernel/ports/service-adapter.ts'
import type { AccessSubject } from '@kernel/domain/policy.ts'
import type { AuditInput } from './server-guard.ts'
import type { DashboardService } from './service.ts'
import { getPolicy } from './account-admin.ts'
import { projectChannels } from './service-resolve.ts'

export interface AuthRouteCtx {
  req: NormalizedRequest
  b: Record<string, unknown>
  authFacade?: AuthFacade & AuthCapabilities
  bootstrap: string
  sql?: SqlStore
  db: KeyValueStore
  clock: Clock
  catalog: AdapterCatalog
  dashboard: DashboardService
  authenticate: (req: NormalizedRequest) => Promise<{ kind: 'session' | 'token'; label: string; role?: string; userId?: string; mustChangePassword?: boolean; mfaEnabled?: boolean } | null>
  subjectFor: (auth: Awaited<ReturnType<AuthRouteCtx['authenticate']>>) => Promise<AccessSubject | null>
  /** 固定窗口限流（计数在 KV，多实例共享） */
  limit: {
    hit: (name: string, limit: number, windowMs: number, key: string) => Promise<{ allowed: boolean; retryAfterSec: number }>
    reset: (name: string, key: string) => Promise<void>
  }
  auditAuth: (req: NormalizedRequest, action: string, label: string, outcome: AuditInput['outcome'], extra?: Partial<AuditInput>) => Promise<void>
  sessionCookie: (token: string, expiresAt: number) => ApiResult['cookies']
}

const COOKIE = 'better-auth.session_token'
/** 两步验证挑战 Cookie（与 better-auth 的 twoFactor 插件约定同名；第二步验证/失败即清） */
const MFA_COOKIE = 'better-auth.two_factor'
function str(v: unknown): string { return typeof v === 'string' ? v : v == null ? '' : String(v) }
/** 清除两步验证挑战 Cookie（成功验证后挑战凭据一次性作废） */
const clearMfaCookie: ApiResult['cookies'] = [{ name: MFA_COOKIE, value: '', options: { path: '/', maxAge: 0 } }]
function clientIpOf(req: NormalizedRequest): string { return str(req.headers['x-forwarded-for']).split(',')[0]?.trim() || 'local' }

export async function handleAuthRoutes(action: string, ctx: AuthRouteCtx): Promise<ApiResult | null> {
  const { req, b, authFacade, clock } = ctx
  if (action === 'setup') {
    if (!authFacade) return { status: 503, body: { error: '未接入账户体系' } }
    if (await authFacade.hasUsers()) return { status: 403, body: { error: '已初始化，请直接登录' } }
    if (!ctx.bootstrap) return { status: 403, body: { error: '未配置部署口令，禁止初始化' } }
    if (str(b.bootstrap) !== ctx.bootstrap) return { status: 403, body: { error: '部署口令不正确' } }
    const password = str(b.password)
    if (password.length < 6) return { status: 400, body: { error: '密码至少 6 位' } }
    const account = str(b.account).trim()
    if (!account) return { status: 400, body: { error: '请填写账号' } }
    await authFacade.initAdmin(account, password, str(b.email).trim() || undefined)
    await ctx.auditAuth(req, 'setup', account, 'success')
    const login = await authFacade.login(account, password)
    if (login.status !== 'ok') return { status: 200, body: { ok: true, twoFactorRequired: true }, cookies: login.challengeCookies }
    return { status: 200, body: { ok: true }, cookies: ctx.sessionCookie(login.token, login.expiresAt) }
  }

  if (action === 'login') {
    if (!authFacade) return { status: 503, body: { error: '未接入账户体系' } }
    if (!(await authFacade.hasUsers())) return { status: 400, body: { error: '尚未初始化，请先完成首次初始化' } }
    const account = str(b.account).trim()
    const ip = str(req.headers['x-forwarded-for']).split(',')[0]?.trim() || 'local'
    const lockKey = `${account.toLowerCase()}|${ip}`
    // 5 次 / 15 分钟：账号+IP 双维度，计数落 KV（重启不丢、多实例共享）
    const gate = await ctx.limit.hit('login', 5, 15 * 60 * 1000, lockKey)
    if (!gate.allowed) {
      await ctx.auditAuth(req, 'login.locked', account || 'unknown', 'denied', { reason: '连续失败触发锁定' })
      return { status: 429, body: { error: `登录失败次数过多，请 ${gate.retryAfterSec} 秒后再试` } }
    }
    let login
    try {
      login = await authFacade.login(account, str(b.password))
    } catch {
      await ctx.auditAuth(req, 'login.failed', account || 'unknown', 'failed', { reason: '账号或密码不正确' })
      return { status: 401, body: { error: '账号或密码不正确' } }
    }
    await ctx.limit.reset('login', lockKey)
    // 密码正确但账号已开两步验证：不建会话，下发短期挑战凭据，等第二步 TOTP / 备份码
    if (login.status === 'twoFactorRequired') {
      await ctx.auditAuth(req, 'login.mfa.challenge', account, 'success', { reason: '密码已通过，等待两步验证' })
      return { status: 200, body: { ok: false, twoFactorRequired: true }, cookies: login.challengeCookies }
    }
    await ctx.auditAuth(req, 'login', account, 'success')
    return { status: 200, body: { ok: true }, cookies: ctx.sessionCookie(login.token, login.expiresAt) }
  }

  // 登录第二步：验证器 6 位码或一次性备份码；挑战凭据在 Cookie 里（10 分钟有效、一次即废）
  if (action === 'auth.mfa') {
    const mfa = authFacade?.mfa
    if (!mfa) return { status: 400, body: { error: '当前认证方式未启用两步验证' } }
    const code = str(b.code).trim()
    const label = str(b.account).trim() || 'two-factor'
    if (!code) return { status: 400, body: { error: '请填写验证码或备份码' } }
    const ip = clientIpOf(req)
    // 防跨挑战爆破：同一来源 10 次 / 5 分钟（挑战内 5 次与账号级锁定由认证引擎自身再兜一层）
    const gate = await ctx.limit.hit('mfa', 10, 5 * 60 * 1000, ip)
    if (!gate.allowed) {
      await ctx.auditAuth(req, 'login.mfa.locked', label, 'denied', { reason: '两步验证尝试过于频繁' })
      return { status: 429, body: { error: `验证失败次数过多，请 ${gate.retryAfterSec} 秒后再试` } }
    }
    try {
      const done = await mfa.verifyLogin(req.headers['cookie'] ?? '', code)
      await ctx.limit.reset('mfa', ip)
      await ctx.auditAuth(req, 'login.mfa', label, 'success')
      return { status: 200, body: { ok: true }, cookies: [...(ctx.sessionCookie(done.token, done.expiresAt) ?? []), ...(clearMfaCookie ?? [])] }
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e)
      await ctx.auditAuth(req, 'login.mfa.failed', label, 'failed', { reason })
      return { status: 401, body: { error: reason || '两步验证失败' } }
    }
  }

  if (action === 'me') {
    const authP = ctx.authenticate(req)
    const initializedP = authFacade ? authFacade.hasUsers().catch(() => false) : Promise.resolve(false)
    const channelsP = projectChannels(ctx.catalog, ctx.dashboard, 'cockpit').catch(() => null)
    const policyP = ctx.sql ? getPolicy(ctx.sql, 'cockpit').catch(() => null) : Promise.resolve(null)
    const auth = await authP
    const mfaAvailable = Boolean(authFacade?.mfa)
    if (!auth) {
      const [initialized, policy, channels] = await Promise.all([initializedP, policyP, channelsP])
      return { status: 200, body: { authenticated: false, initialized, registrationMode: policy?.registrationMode ?? 'closed', channels: channels ?? undefined, mfa: { available: mfaAvailable, enabled: false } } }
    }
    const subjectP = ctx.subjectFor(auth)
    const [initialized, channels, policy, subject] = await Promise.all([initializedP, channelsP, policyP, subjectP])
    return { status: 200, body: {
      authenticated: true, kind: auth.kind, label: auth.label, role: auth.role, initialized,
      mustChangePassword: Boolean(auth.mustChangePassword), permissions: subject?.permissions ?? [],
      registrationMode: policy?.registrationMode ?? 'closed', channels: channels ?? undefined,
      mfa: { available: mfaAvailable, enabled: Boolean(auth.mfaEnabled) },
    } }
  }

  if (action === 'logout') {
    const pair = (req.headers['cookie'] ?? '').split(';').map((s) => s.trim()).find((s) => s.startsWith(`${COOKIE}=`))
    const token = pair ? decodeURIComponent(pair.slice(COOKIE.length + 1)) : ''
    if (token) await authFacade?.logout(token)
    return { status: 200, body: { ok: true }, cookies: [{ name: COOKIE, value: '', options: { path: '/', maxAge: 0 } }] }
  }
  return null
}
