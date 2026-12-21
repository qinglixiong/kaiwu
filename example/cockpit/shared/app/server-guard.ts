/**
 * 壳级统一访问拦截与审计记录器（PEP 执行层）。
 * 只依赖内核纯策略与审计存储；不 import 任何业务动作。
 */
import type { Clock } from '@kernel/ports/clock.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { KeyValueStore, NormalizedRequest, SqlStore } from '@kernel/ports/server.ts'
import type { AccessContext, AccessPolicy, AccessResource, AccessSubject, AuditMode } from '@kernel/domain/policy.ts'
import { decide } from '@kernel/domain/policy.ts'
import type { AuditActorKind, AuditEvent, AuditOutcome } from '@kernel/domain/audit.ts'
import { auditTargetId, auditTargetType, sanitizeAuditMetadata } from '@kernel/domain/audit.ts'
import type { AuditQuery } from '@kernel/domain/audit.ts'
import { writeAuditEvent, listAuditEntries } from './server-audit.ts'

export interface GuardAuth {
  kind: 'session' | 'token'
  label: string
  role?: string
  userId?: string
  mustChangePassword?: boolean
  /** 令牌读写范围：read 的令牌不能触发任何写动作 */
  tokenScope?: 'read' | 'write'
  /** 该会话账号是否已开启两步验证（/me 回给账户页显示状态） */
  mfaEnabled?: boolean
}

export interface AuditInput {
  action: string
  actor?: { kind: AuditActorKind; label: string; id?: string | null } | null
  outcome?: AuditOutcome
  status?: number | null
  projectId?: string | null
  targetType?: string | null
  targetId?: string | null
  permission?: string | null
  reason?: string | null
  summary?: string | null
  metadata?: Record<string, unknown> | null
}

function header(req: NormalizedRequest | null | undefined, name: string): string {
  return req?.headers[name] ?? ''
}

export function actorFromAuth(auth: GuardAuth | null | undefined): NonNullable<AuditInput['actor']> {
  if (!auth) return { kind: 'anonymous', label: 'anonymous' }
  return { kind: auth.kind, label: auth.label, id: auth.userId ?? null }
}

export function clientIp(req: NormalizedRequest | null | undefined): string | null {
  const forwarded = header(req, 'x-forwarded-for').split(',')[0]?.trim()
  return forwarded || header(req, 'x-real-ip') || null
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function extractAuditProjectId(args: Record<string, unknown>, result?: unknown): string | null {
  const fromArgs = args.projectId ?? args.project
  if (typeof fromArgs === 'string' && fromArgs.trim()) return fromArgs.trim()
  if (result && typeof result === 'object') {
    const r = result as Record<string, unknown>
    const direct = r.projectId ?? r.project_id
    if (typeof direct === 'string' && direct.trim()) return direct.trim()
    const nested = r.project
    if (nested && typeof nested === 'object' && typeof (nested as Record<string, unknown>).id === 'string') {
      return String((nested as Record<string, unknown>).id)
    }
  }
  return null
}

export function errorStatus(error: unknown): number {
  if (typeof error === 'object' && error !== null && 'status' in error && typeof (error as { status?: unknown }).status === 'number') {
    return (error as { status: number }).status
  }
  return 500
}

export function createAuditRecorder(deps: { sql?: SqlStore; db: KeyValueStore; clock: Clock; ids: IdGenerator }) {
  const requestIds = new WeakMap<object, string>()
  function requestIdFor(req?: NormalizedRequest | null): string {
    if (!req) return deps.ids.newId()
    const present = (req.headers['x-request-id'] ?? '').trim()
    if (present) return present.slice(0, 128)
    const cached = requestIds.get(req)
    if (cached) return cached
    const id = deps.ids.newId()
    requestIds.set(req, id)
    return id
  }
  async function record(req: NormalizedRequest | null | undefined, input: AuditInput): Promise<AuditEvent> {
    const now = deps.clock.now()
    const actor = input.actor ?? { kind: 'anonymous' as const, label: 'anonymous' }
    const event: AuditEvent = {
      id: deps.ids.newId(),
      at: now,
      requestId: requestIdFor(req),
      actorId: actor.id ?? null,
      actorLabel: actor.label || 'anonymous',
      actorKind: actor.kind,
      projectId: input.projectId ?? null,
      action: input.action,
      targetType: input.targetType ?? auditTargetType(input.action),
      targetId: input.targetId ?? null,
      outcome: input.outcome ?? 'success',
      status: input.status ?? null,
      permission: input.permission ?? null,
      reason: input.reason ?? null,
      summary: input.summary ?? null,
      metadata: input.metadata ? (sanitizeAuditMetadata(input.metadata) as Record<string, unknown>) : null,
      ip: clientIp(req),
      userAgent: header(req, 'user-agent') || null,
    }
    await writeAuditEvent(deps.sql, deps.db, event)
    return event
  }
  async function safeRecord(req: NormalizedRequest | null | undefined, input: AuditInput): Promise<void> {
    try {
      await record(req, input)
    } catch (error) {
      // 审计写入失败必须留运维可见痕迹；不让日志故障吞掉原始错误或阻断业务返回。
      console.error('[audit] write failed:', input.action, error instanceof Error ? error.message : String(error))
    }
  }
  return { record, safeRecord, requestIdFor }
}

export interface SubjectResolver {
  (auth: GuardAuth | null | undefined): Promise<AccessSubject | null>
}

/** 项目入口通道（PEP 侧词汇）→ 判定模型的通道要求；映射只此一处 */
const TRANSPORT_OF = {
  'public': 'public',
  'project-id': 'credential',
  'authed': 'any',
  'manage': 'session',
  'self': 'self',
} as const

export type ActionLevel = keyof typeof TRANSPORT_OF

/** 策略声明 → 判定输入：审计是义务，不参与"是否放行" */
export function toPolicy(rule: {
  level: ActionLevel
  permission: string | null
  audit?: AuditMode
  effect?: 'allow' | 'deny'
  conditions?: AccessPolicy['conditions']
}): AccessPolicy {
  return {
    transport: TRANSPORT_OF[rule.level],
    permission: rule.permission,
    effect: rule.effect,
    conditions: rule.conditions,
    obligations: [{ kind: 'audit', mode: rule.audit ?? 'none' }],
  }
}

/** 从策略的义务里取审计粒度（执行层按此记审计） */
export function auditModeOf(policy: AccessPolicy): AuditMode {
  for (const obligation of policy.obligations ?? []) {
    if (obligation.kind === 'audit') return obligation.mode
  }
  return 'none'
}

/** 统一拦截：调用纯判定；决策原样返回给调用方（拒绝时按 status/reason 回错并记审计） */
export function enforceAccess(
  policy: AccessPolicy,
  subject: AccessSubject | null,
  context: AccessContext = {},
  resource?: AccessResource,
): ReturnType<typeof decide> {
  return decide(policy, subject, context, resource)
}

export { auditTargetId, auditTargetType }
export type { AccessPolicy, AccessSubject, AuditQuery, AuditOutcome }
export { listAuditEntries }
