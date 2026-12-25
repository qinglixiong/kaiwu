/**
 * 审计事件模型（纯类型 + 脱敏 + 匹配，零 IO）。
 * 所有项目共用同一套事件字段：who / what / when / where / target / outcome / requestId。
 * 追加写；敏感字段永不落正文；查询与存储适配器各自实现。
 */
export const AUDIT_MAX_LIMIT = 500;
export const AUDIT_DEFAULT_LIMIT = 100;
const SENSITIVE_KEY = /(pass(word|wd)?|secret|token|authorization|cookie|credential|private[_-]?key|api[_-]?key|session)/i;
const REDACTED = '[REDACTED]';
/** 递归脱敏：对象/数组按敏感键名替换，错误堆栈等超长文本截断，防止审计正文泄漏凭据 */
export function sanitizeAuditMetadata(value, depth = 0) {
    if (depth > 4)
        return '[TRUNCATED]';
    if (value == null)
        return value;
    if (typeof value === 'string')
        return value.length > 500 ? `${value.slice(0, 500)}…` : value;
    if (typeof value === 'number' || typeof value === 'boolean')
        return value;
    if (Array.isArray(value))
        return value.slice(0, 50).map((v) => sanitizeAuditMetadata(v, depth + 1));
    if (typeof value === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(value)) {
            out[k] = SENSITIVE_KEY.test(k) ? REDACTED : sanitizeAuditMetadata(v, depth + 1);
        }
        return out;
    }
    return String(value);
}
/** 从动作名推导目标类型（accounts.invite → account），覆盖不到时返回 action 前缀 */
export function auditTargetType(action) {
    const prefix = action.split('.')[0] ?? '';
    if (!prefix)
        return null;
    const table = {
        accounts: 'account', tokens: 'token', roles: 'role', settings: 'settings',
        audit: 'audit', sessions: 'session', auth: 'auth', login: 'session', setup: 'system',
        project: 'project', projects: 'project', work: 'task', tasks: 'task', task: 'task',
        decisions: 'decision', decision: 'decision', config: 'config', services: 'service', service: 'service',
        ledger: 'ledger', artifact: 'artifact', artifacts: 'artifact', help: 'help', helpdoc: 'help',
        controlplane: 'controlplane', controlplanes: 'controlplane', adapters: 'adapter', rpc: 'rpc',
    };
    return table[prefix] ?? prefix;
}
/** 从常见参数里提取目标 id，供动作分发器自动写审计时使用 */
export function auditTargetId(args) {
    for (const key of ['id', 'userId', 'token', 'key', 'projectId', 'email', 'account', 'refId', 'task']) {
        const v = args[key];
        if (typeof v === 'string' && v.trim())
            return v.trim().slice(0, 160);
        if (typeof v === 'number')
            return String(v);
    }
    return null;
}
/** KV 回退与非 SQL 存储的查询匹配（SQL 存储直接下推 WHERE 条件，不用此函数） */
export function auditEventMatches(event, query) {
    if (query.projectId && event.projectId !== query.projectId)
        return false;
    if (query.action && event.action !== query.action)
        return false;
    if (query.actorId && event.actorId !== query.actorId)
        return false;
    if (query.actorLabel && event.actorLabel !== query.actorLabel)
        return false;
    if (query.outcome && event.outcome !== query.outcome)
        return false;
    if (query.requestId && event.requestId !== query.requestId)
        return false;
    if (query.from != null && event.at < query.from)
        return false;
    if (query.to != null && event.at > query.to)
        return false;
    return true;
}
export function normalizeAuditQuery(input = {}) {
    const limit = typeof input.limit === 'number' && Number.isFinite(input.limit)
        ? Math.max(1, Math.min(AUDIT_MAX_LIMIT, Math.trunc(input.limit)))
        : AUDIT_DEFAULT_LIMIT;
    const offset = typeof input.offset === 'number' && Number.isFinite(input.offset) ? Math.max(0, Math.trunc(input.offset)) : 0;
    return { ...input, limit, offset };
}
