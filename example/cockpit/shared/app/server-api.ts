/**
 * 驾驶舱服务端应用壳：认证 → 统一访问拦截（PDP/PEP）→ 动作执行 → 审计 → 分发。
 * 壳自管认证/账户域；业务动作来自 shared/app/actions.ts（经生成物进入），壳不认识业务词汇。
 */
import type { Clock } from '@kernel/ports/clock.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { AuthCapabilities, AuthFacade, PasswordResetHandler } from '@kernel/ports/auth.ts'
import { SystemClock } from '@kernel/defaults/clock.ts'
import { UlidGenerator } from '@kernel/defaults/id.ts'
import type { NormalizedRequest, ApiResult, KeyValueStore, SourceFactory, AiToken } from './generated/project.generated.ts'
import type { SqlStore } from '@kernel/ports/server.ts'
import { permissionGranted } from '@kernel/domain/permission.ts'
import { policyRevision } from '@kernel/domain/policy.ts'
import type { AccessPolicy, AccessSubject } from '@kernel/domain/policy.ts'
import type { ScopeSubject } from '@kernel/domain/scope.ts'
import { assembleDashboard, DASHBOARD_ACTIONS, isActive, isTextOut, normalizeTokenTtl, remainingMs } from './generated/project.generated.ts'
import { createRemoteConfigSource, type RuntimeConfigSource } from './config-provider.ts'
import { createRelationalSource } from '../data/registry.ts'
import { ensureHubSchema } from '../data/ensure-schema.ts'
import { readAiToken as storeReadAiToken, listAiTokens as storeListAiTokens } from './server-store.ts'
import type { AdapterCatalog } from '@kernel/ports/service-adapter.ts'
import { ensureAccountSettingsSchema, permissionsForRole, relationsOf } from './account-admin.ts'
import { handleAccountRoutes } from './account-routes.ts'
import { projectChannels, resolveProjectService } from './service-resolve.ts'
import { sendCockpitResetMail, type MailSender } from './password-reset.ts'
import { handleAuthRoutes } from './server-auth-routes.ts'
import { createIdempotencyGuard } from './server-idempotency.ts'
import { SHELL_ACTION_ACCESS } from './action-access.ts'
import type { AuditInput, GuardAuth } from './server-guard.ts'
import {
  actorFromAuth, auditModeOf, createAuditRecorder, enforceAccess, errorMessage, errorStatus,
  auditTargetId, clientIp, extractAuditProjectId, toPolicy,
} from './server-guard.ts'
import { resolveProjectPolicy } from './server-policy.ts'
import { scopedService } from './scope-service.ts'
import { createRequestGuard } from './server-http-guard.ts'

const COOKIE = 'better-auth.session_token'

export interface ApiDeps {
  bootstrap: string
  db?: KeyValueStore
  source?: SourceFactory
  sql?: SqlStore
  clock?: Clock
  ids?: IdGenerator
  configService?: { url: string; adminToken?: string } | RuntimeConfigSource
  auth?: AuthFacade & AuthCapabilities
  bindAudit?: (sink: (action: string, label: string) => void) => void
  adapterCatalog?: AdapterCatalog
  bindResetHandler?: (handler: PasswordResetHandler) => void
  assumeSchema?: boolean
}

interface AuthInfo extends GuardAuth {
  adminCookie?: string
}

class HttpError extends Error {
  readonly status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

function str(v: unknown): string { return typeof v === 'string' ? v : v == null ? '' : String(v) }

export function createProjectApi(deps: ApiDeps): (req: NormalizedRequest) => Promise<ApiResult> {
  if (!deps.db) throw new Error('服务端应用壳缺少 KV 注入')
  const db = deps.db
  const clock = deps.clock ?? new SystemClock()
  const ids = deps.ids ?? new UlidGenerator()
  let source = deps.source
  if (!source) throw new Error('服务端应用壳缺少数据源工厂注入')

  const schemaReady = deps.sql && !deps.assumeSchema ? ensureHubSchema(deps.sql) : null
  if (deps.sql) {
    const relational = createRelationalSource(deps.sql)
    const fallback = source
    source = <T extends { id: string }>(collection: string) => relational<T>(collection) ?? fallback<T>(collection)
  }

  const auditLog = createAuditRecorder({ sql: deps.sql, db, clock, ids })
  const idem = createIdempotencyGuard({ sql: deps.sql, db, clock })
  const configSource = deps.configService
    ? 'resolve' in deps.configService ? deps.configService : createRemoteConfigSource(deps.configService.url, deps.configService.adminToken)
    : undefined
  const dashboard = assembleDashboard({
    source, ids, clock, configSource, adapterCatalog: deps.adapterCatalog,
    audit: async (action: string, label: string) => {
      await auditLog.safeRecord(null, { action, actor: { kind: 'session', label }, outcome: 'success', projectId: 'cockpit' })
    },
  })

  const readAiTokenById = (token: string) => storeReadAiToken(deps.sql, db, token, clock)
  const listAiTokenRecords = () => storeListAiTokens(deps.sql, db)

  async function authenticate(req: NormalizedRequest): Promise<AuthInfo | null> {
    const rawCookie = req.headers['cookie'] ?? ''
    if (deps.auth && rawCookie) {
      const session = await deps.auth.resolveSession(rawCookie).catch(() => null)
      if (session) return { kind: 'session', label: session.username ?? session.email, role: session.role, adminCookie: rawCookie, userId: session.userId, mustChangePassword: session.mustChangePassword, mfaEnabled: session.twoFactorEnabled }
    }
    const auth = req.headers.authorization ?? ''
    const token = (/^Bearer\s+(.+)$/i.exec(auth)?.[1] ?? req.query.key ?? req.query.token ?? '').trim()
    const record = token ? await readAiTokenById(token) : null
    if (record) return { kind: 'token', label: record.note || 'ai', tokenScope: record.scope ?? 'write' }
    return null
  }

  async function subjectFor(auth: AuthInfo | null): Promise<AccessSubject | null> {
    if (!auth) return null
    // 判定模型里只有三种身份：用户 / 服务凭证 / 运行面项目；登录方式不进 PDP
    if (auth.kind === 'token') return { id: `service:${auth.label}`, kind: 'service', roles: [], permissions: ['*'] }
    const permissions = auth.role === 'admin'
      ? ['*']
      : deps.sql ? await permissionsForRole(deps.sql, auth.role).catch(() => []) : []
    return {
      id: auth.userId ?? auth.label,
      kind: 'user',
      roles: auth.role ? [auth.role] : [],
      permissions,
      mustChangePassword: auth.mustChangePassword,
    }
  }

  /** 数据范围主体：`*` 全量；其余按 relations 元组的成员关系（内核不认识来源，只吃结果） */
  async function viewerFor(auth: AuthInfo | null, subject: AccessSubject | null): Promise<ScopeSubject | null> {
    if (!subject) return null
    const global = subject.permissions.includes('*')
    const actorId = subject.id
    if (global || !deps.sql || !auth?.userId) return { actorId, global, memberships: {} }
    // 关系层只认元组：项目这一维由调用方（项目侧）定义，壳不认识业务词
    const members = await relationsOf(deps.sql, auth.userId, 'member', 'project').catch(() => [] as string[])
    return { actorId, global, memberships: { project: members } }
  }

  async function can(auth: AuthInfo, perm: string): Promise<boolean> {
    const subject = await subjectFor(auth)
    return Boolean(subject && permissionGranted(subject.permissions, perm))
  }
  async function requireSession(req: NormalizedRequest): Promise<AuthInfo> {
    const auth = await authenticate(req)
    if (!auth || auth.kind !== 'session') throw new HttpError(403, '需要管理员登录')
    return auth
  }
  async function requirePerm(req: NormalizedRequest, perm: string): Promise<AuthInfo> {
    const auth = await requireSession(req)
    if (auth.mustChangePassword) throw new HttpError(403, '首次登录须先修改密码后再操作')
    if (!(await can(auth, perm))) throw new HttpError(403, `无权限：需要 ${perm}`)
    return auth
  }

  function sessionCookie(token: string, expiresAt: number): ApiResult['cookies'] {
    return [{ name: COOKIE, value: token, options: { path: '/', httpOnly: true, sameSite: 'Lax', secure: true, maxAge: Math.max(0, expiresAt - clock.now()) } }]
  }

  deps.bindAudit?.((action, label) => {
    void auditLog.safeRecord(null, { action, actor: { kind: 'session', label }, outcome: 'success', projectId: 'cockpit' })
  })

  const catalog: AdapterCatalog = deps.adapterCatalog ?? {
    descriptors: () => [], has: () => false, capabilityOf: () => undefined,
    create: (key) => { throw new Error(`未知适配器：${key}`) },
  }

  const accountReady: Promise<void> = schemaReady && deps.sql
    ? schemaReady.then(() => ensureAccountSettingsSchema(deps.sql!))
    : Promise.resolve()
  deps.bindResetHandler?.(async (event) => {
    const hit = await resolveProjectService<MailSender>(catalog, dashboard, 'cockpit', 'mail')
    await sendCockpitResetMail(event, async () => hit ? hit.instance : null)
  })
  const guard = createRequestGuard({ db, clock })

  async function auditAuth(req: NormalizedRequest, action: string, label: string, outcome: AuditInput['outcome'], extra: Partial<AuditInput> = {}): Promise<void> {
    await auditLog.safeRecord(req, {
      action, actor: { kind: 'session', label }, outcome, projectId: 'cockpit', ...extra,
    })
  }

  async function route(req: NormalizedRequest): Promise<ApiResult> {
    guard.assertSameOrigin(req)
    if (schemaReady) await schemaReady
    await accountReady
    const action = req.action
    const b = req.body

    const authResult = await handleAuthRoutes(action, {
      req, b, authFacade: deps.auth, bootstrap: deps.bootstrap, sql: deps.sql, db, clock, catalog, dashboard,
      authenticate, subjectFor, limit: guard, auditAuth, sessionCookie,
    })
    if (authResult) return authResult

    // ===== 壳自管动作：统一拦截 → 处理器 → 成功/失败/拒绝全量审计 =====
    const shellPolicy = SHELL_ACTION_ACCESS[action]
    if (shellPolicy) {
      const shellActionPolicy = toPolicy(shellPolicy)
      const shellAudit = auditModeOf(shellActionPolicy)
      const auth = shellPolicy.level === 'public' ? null : await authenticate(req)
      const subject = await subjectFor(auth)
      const decision = enforceAccess(shellActionPolicy, subject, { ip: clientIp(req) ?? undefined, at: clock.now() })
      const fallbackLabel = str(b.email).trim().toLowerCase() || str(b.account).trim()
      const actor: NonNullable<AuditInput['actor']> = auth ? actorFromAuth(auth) : { kind: 'anonymous', label: fallbackLabel || 'anonymous' }
      const projectId = str(b.projectId) || 'cockpit'
      if (!decision.allow) {
        if (shellAudit !== 'none' || shellPolicy.level === 'authed' || shellPolicy.level === 'manage') {
          await auditLog.safeRecord(req, {
            action, actor, outcome: 'denied', status: decision.status, permission: decision.permission,
            reason: decision.reason, projectId, targetId: auditTargetId(b),
          })
        }
        throw new HttpError(decision.status ?? 403, decision.reason ?? '无权限')
      }
      try {
        const accountResult = await handleAccountRoutes(action, {
          req, b, sql: deps.sql, auth: deps.auth, db, catalog, source: dashboard, clock,
          requirePerm, requireSession, listTokens: listAiTokenRecords,
          limit: guard,
        })
        if (accountResult) {
          if (shellAudit !== 'none') {
            await auditLog.safeRecord(req, {
              action, actor, outcome: accountResult.status >= 400 ? 'failed' : 'success', status: accountResult.status,
              permission: shellPolicy.permission, projectId, targetId: auditTargetId(b),
            })
          }
          return accountResult
        }
      } catch (error) {
        if (shellAudit !== 'none') {
          await auditLog.safeRecord(req, {
            action, actor, outcome: 'failed', status: errorStatus(error), permission: shellPolicy.permission,
            reason: errorMessage(error), projectId, targetId: auditTargetId(b),
          })
        }
        throw error
      }
    }

    // ===== 项目动作：显式策略（缺策略=拒绝），按 level + permission 判定 =====
    const projectAction = DASHBOARD_ACTIONS[action]
    if (!projectAction) throw new HttpError(404, `未知动作：${action || '(空)'}`)
    const resolved = resolveProjectPolicy(action, projectAction.level, b)
    const { policy, auditAction, targetArgs } = resolved

    if (policy.transport === 'public') {
      const out = await projectAction.run(scopedService(dashboard, null), b, { holder: '', headers: req.headers, query: req.query, catalog })
      const headers = action === 'help' || action === 'help.atoms' ? { 'cache-control': 'public, max-age=15, stale-while-revalidate=60' } : undefined
      if (isTextOut(out)) return { status: 200, body: out.body, text: true, ...(headers ? { headers } : {}) }
      return { status: 200, body: out, ...(headers ? { headers } : {}) }
    }

    if (policy.transport === 'credential') {
      const projectId = (req.headers['x-project-id'] ?? '').trim()
      const subject: AccessSubject | null = projectId
        ? { id: `project:${projectId}`, kind: 'project', roles: [], permissions: [] }
        : null
      const decision = enforceAccess(policy, subject, { ip: clientIp(req) ?? undefined, at: clock.now() })
      if (!decision.allow) {
        if (auditModeOf(policy) !== 'none') {
          await auditLog.safeRecord(req, { action: auditAction, actor: { kind: 'project', label: projectId || 'project' }, outcome: 'denied', status: decision.status, reason: decision.reason })
        }
        throw new HttpError(decision.status ?? 403, decision.reason ?? '无权限')
      }
      return idem(req, `project:${projectId}`, async () => {
        try {
          const out = await projectAction.run(scopedService(dashboard, { actorId: projectId, global: true, memberships: {} }), b, {
            holder: 'project', headers: req.headers, query: req.query, projectId, catalog,
            viewer: { actorId: projectId, global: true, memberships: {} },
          })
          if (auditModeOf(policy) !== 'none') {
            await auditLog.safeRecord(req, { action: auditAction, actor: { kind: 'project', label: projectId }, outcome: 'success', status: 200, projectId, targetId: auditTargetId(targetArgs) })
          }
          return isTextOut(out) ? { status: 200, body: out.body, text: true } : { status: 200, body: out }
        } catch (error) {
          if (auditModeOf(policy) !== 'none') {
            await auditLog.safeRecord(req, { action: auditAction, actor: { kind: 'project', label: projectId }, outcome: 'failed', status: errorStatus(error), projectId, reason: errorMessage(error) })
          }
          throw error
        }
      })
    }

    const auth = await authenticate(req)
    const subject = await subjectFor(auth)
    const actor: NonNullable<AuditInput['actor']> = auth ? actorFromAuth(auth) : { kind: 'anonymous', label: 'anonymous' }
    // 只读令牌：任何"写"粒度动作一律拒绝（读动作与敏感读照常按权限判定）
    if (auth?.kind === 'token' && auth.tokenScope === 'read' && auditModeOf(policy) === 'write') {
      await auditLog.safeRecord(req, {
        action: auditAction, actor, outcome: 'denied', status: 403, permission: policy.permission,
        reason: '只读令牌不能执行写操作', projectId: extractAuditProjectId(targetArgs),
      })
      throw new HttpError(403, '该令牌是只读的，不能执行写操作')
    }
    const decision = enforceAccess(policy, subject)
    /** 策略版本：审计里带上"当时是哪一版策略放行的"，改策略后能对账 */
    const policyTag = policyRevision({ [action]: policy })
    const metaOf = (): Record<string, unknown> => ({ policy: policyTag, ...(action === 'rpc' ? { method: str(b.method) } : {}) })
    if (resolved.missingPolicy) {
      await auditLog.safeRecord(req, { action: auditAction, actor, outcome: 'denied', status: 403, permission: null, reason: '动作缺少访问策略', projectId: extractAuditProjectId(targetArgs) })
      throw new HttpError(403, `动作缺少访问策略：${action}`)
    }
    if (!decision.allow) {
      await auditLog.safeRecord(req, {
        action: auditAction, actor, outcome: 'denied', status: decision.status, permission: decision.permission,
        reason: decision.reason, projectId: extractAuditProjectId(targetArgs), targetId: auditTargetId(targetArgs),
        metadata: metaOf(),
      })
      throw new HttpError(decision.status ?? 403, decision.reason ?? '无权限')
    }
    const viewer = await viewerFor(auth, subject)
    const idemScope = action === 'rpc' ? `actor:${actor.label}:rpc:${str(b.method)}` : `actor:${actor.label}`
    return idem(req, idemScope, async () => {
      try {
        const out = await projectAction.run(scopedService(dashboard, viewer), b, {
          holder: auth?.label ?? '', headers: req.headers, query: req.query, catalog, viewer,
        })
        if (auditModeOf(policy) !== 'none') {
          await auditLog.safeRecord(req, {
            action: auditAction, actor, outcome: 'success', status: 200, permission: decision.permission,
            projectId: extractAuditProjectId(targetArgs, out), targetId: auditTargetId(targetArgs),
            metadata: metaOf(),
          })
        }
        return isTextOut(out) ? { status: 200, body: out.body, text: true } : { status: 200, body: out }
      } catch (error) {
        if (auditModeOf(policy) !== 'none') {
          await auditLog.safeRecord(req, {
            action: auditAction, actor, outcome: 'failed', status: errorStatus(error), permission: decision.permission,
            reason: errorMessage(error), projectId: extractAuditProjectId(targetArgs), targetId: auditTargetId(targetArgs),
            metadata: metaOf(),
          })
        }
        throw error
      }
    })
  }

  return async function handle(req: NormalizedRequest): Promise<ApiResult> {
    const requestId = auditLog.requestIdFor(req)
    try {
      const result = await route(req)
      return { ...result, headers: { ...(result.headers ?? {}), 'x-request-id': requestId } }
    } catch (error) {
      if (error instanceof HttpError) return { status: error.status, body: { error: error.message }, headers: { 'x-request-id': requestId } }
      const status = (error as { status?: unknown }).status
      return {
        status: typeof status === 'number' ? status : error instanceof Error ? 400 : 500,
        body: { error: error instanceof Error ? error.message : String(error) },
        headers: { 'x-request-id': requestId },
      }
    }
  }
}
