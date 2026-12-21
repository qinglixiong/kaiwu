/**
 * 审计事件存储与查询：SQL 表优先，KV 键值适配（保持统一审计模型）。
 * 只做持久化与查询下推；不写业务逻辑，不做隐式清理（保留策略由显式维护任务处理）。
 */
import type { KeyValueStore, SqlStore } from '@kernel/ports/server.ts'
import type { AuditEvent, AuditQuery } from '@kernel/domain/audit.ts'
import { auditEventMatches, normalizeAuditQuery } from '@kernel/domain/audit.ts'

const AUDIT_PREFIX = 'hs_audit_'

function rowToEvent(r: Record<string, unknown>): AuditEvent {
  let metadata: Record<string, unknown> | null = null
  if (r.metadata != null && r.metadata !== '') {
    try { metadata = JSON.parse(String(r.metadata)) as Record<string, unknown> } catch { metadata = null }
  }
  return {
    id: String(r.id),
    at: Number(r.at),
    requestId: String(r.request_id ?? ''),
    actorId: r.actor_id == null ? null : String(r.actor_id),
    actorLabel: String(r.actor_label ?? 'anonymous'),
    actorKind: (String(r.actor_kind ?? 'session') as AuditEvent['actorKind']),
    projectId: r.project_id == null ? null : String(r.project_id),
    action: String(r.action),
    targetType: r.target_type == null ? null : String(r.target_type),
    targetId: r.target_id == null ? null : String(r.target_id),
    outcome: (String(r.outcome ?? 'success') as AuditEvent['outcome']),
    status: r.status == null ? null : Number(r.status),
    permission: r.permission == null ? null : String(r.permission),
    reason: r.reason == null ? null : String(r.reason),
    summary: r.summary == null ? null : String(r.summary),
    metadata,
    ip: r.ip == null ? null : String(r.ip),
    userAgent: r.user_agent == null ? null : String(r.user_agent),
  }
}

/** 追加一条审计事件（只 INSERT，不 UPDATE/DELETE） */
export async function writeAuditEvent(sql: SqlStore | undefined, db: KeyValueStore, event: AuditEvent): Promise<void> {
  if (sql) {
    await sql.exec(
      `INSERT INTO audit_log (
        id, at, request_id, actor_id, actor_label, actor_kind, project_id, action,
        target_type, target_id, outcome, status, permission, reason, summary, metadata, ip, user_agent
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        event.id, event.at, event.requestId, event.actorId ?? null, event.actorLabel, event.actorKind,
        event.projectId ?? null, event.action, event.targetType ?? null, event.targetId ?? null,
        event.outcome, event.status ?? null, event.permission ?? null, event.reason ?? null,
        event.summary ?? null, event.metadata ? JSON.stringify(event.metadata) : null,
        event.ip ?? null, event.userAgent ?? null,
      ],
    )
    return
  }
  const day = new Date(event.at).toISOString().slice(0, 10)
  db.set(`${AUDIT_PREFIX}${day}_${event.id}`, JSON.stringify(event))
}

/** 按条件查询审计事件：SQL 下推过滤/分页；KV 回退走统一匹配函数 */
export async function listAuditEntries(
  db: KeyValueStore,
  sql?: SqlStore,
  input: AuditQuery | number = {},
): Promise<AuditEvent[]> {
  const query = normalizeAuditQuery(typeof input === 'number' ? { limit: input } : input)
  if (sql) {
    const where: string[] = []
    const params: unknown[] = []
    const add = (clause: string, value: unknown) => { where.push(clause); params.push(value) }
    if (query.projectId) add('project_id = ?', query.projectId)
    if (query.action) add('action = ?', query.action)
    if (query.actorId) add('actor_id = ?', query.actorId)
    if (query.actorLabel) add('actor_label = ?', query.actorLabel)
    if (query.outcome) add('outcome = ?', query.outcome)
    if (query.requestId) add('request_id = ?', query.requestId)
    if (query.from != null) add('at >= ?', query.from)
    if (query.to != null) add('at <= ?', query.to)
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const rows = await sql.exec(
      `SELECT id, at, request_id, actor_id, actor_label, actor_kind, project_id, action,
              target_type, target_id, outcome, status, permission, reason, summary, metadata, ip, user_agent
       FROM audit_log ${whereSql} ORDER BY at DESC, id DESC LIMIT ? OFFSET ?`,
      [...params, query.limit, query.offset],
    )
    return rows.map(rowToEvent)
  }
  const keys = await db.listKeys()
  const rows: AuditEvent[] = []
  for (const k of keys) {
    if (!k.startsWith(AUDIT_PREFIX)) continue
    try {
      const raw = await db.get(k)
      if (!raw) continue
      const parsed = JSON.parse(raw) as Partial<AuditEvent> & { by?: string }
      const event: AuditEvent = {
        id: String(parsed.id ?? k.slice(k.lastIndexOf('_') + 1)),
        at: Number(parsed.at ?? 0),
        requestId: String(parsed.requestId ?? ''),
        actorId: parsed.actorId ?? null,
        actorLabel: String(parsed.actorLabel ?? parsed.by ?? 'anonymous'),
        actorKind: (parsed.actorKind ?? 'session') as AuditEvent['actorKind'],
        projectId: parsed.projectId ?? null,
        action: String(parsed.action ?? ''),
        targetType: parsed.targetType ?? null,
        targetId: parsed.targetId ?? null,
        outcome: (parsed.outcome ?? 'success') as AuditEvent['outcome'],
        status: parsed.status ?? null,
        permission: parsed.permission ?? null,
        reason: parsed.reason ?? null,
        summary: parsed.summary ?? null,
        metadata: parsed.metadata ?? null,
        ip: parsed.ip ?? null,
        userAgent: parsed.userAgent ?? null,
      }
      if (auditEventMatches(event, query)) rows.push(event)
    } catch {
      // 跳过脏键，不影响其余记录
    }
  }
  rows.sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
  return rows.slice(query.offset, query.offset + query.limit)
}
