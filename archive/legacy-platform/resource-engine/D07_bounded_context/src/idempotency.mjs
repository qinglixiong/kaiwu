/**
 * 幂等规则（纯规则 + 存储模型）：同一幂等键 + 同一请求体，重放返回首次结果，不重复执行。
 *
 * 行业口径（Stripe / IETF draft-ietf-httpapi-idempotency-key）：
 *  - 键由调用方给（HTTP 头 Idempotency-Key），服务端按 作用域 + 键 唯一；
 *  - 同键不同请求体 = 用法错误，直接 422，绝不"按新请求执行"；
 *  - 首次执行中再来同键 = 409（正在处理），让调用方稍后重试，避免双写；
 *  - 记录有 TTL（默认 24h），过期后可重新使用同一个键；
 *  - 只对写方法生效，读请求天然幂等，不占存储。
 */
export const IDEMPOTENCY_HEADER = 'idempotency-key';
export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_FINGERPRINT = 4000;
const KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;
export class IdempotencyError extends Error {
    status;
    constructor(status, message) { super(message); this.status = status; }
}
/** 键格式：8–128 位 ASCII（字母数字 . _ : -），挡掉空键、超长键和不可见字符 */
export function isValidIdempotencyKey(key) {
    return KEY_PATTERN.test(key);
}
/** 存储主键：作用域 + 键（作用域本身已含动作与调用者） */
export function idempotencyId(scope, key) {
    if (!isValidIdempotencyKey(key))
        throw new IdempotencyError(400, '幂等键格式不合法（8–128 位字母数字 . _ : -）');
    if (!scope.trim())
        throw new IdempotencyError(400, '幂等作用域不能为空');
    return `${scope}#${key}`;
}
/** 稳定序列化：对象键排序，保证同一请求体总是同一指纹 */
export function canonicalJson(value) {
    if (value === null || typeof value !== 'object')
        return JSON.stringify(value) ?? 'null';
    if (Array.isArray(value))
        return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
    const entries = Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}
export function fingerprintPayload(payload) {
    const text = canonicalJson(payload);
    return text.length > MAX_FINGERPRINT ? `${text.slice(0, MAX_FINGERPRINT)}…#truncated:${text.length}` : text;
}
/** 是否写方法（只对这些方法做幂等）；GET/HEAD/OPTIONS 天然幂等 */
export function isWriteMethod(method) {
    const m = method.toUpperCase();
    return m === 'POST' || m === 'PUT' || m === 'PATCH' || m === 'DELETE';
}
export function idempotencyExpired(record, now) {
    return record.expiresAt <= now;
}
/**
 * 判定这次请求该怎么走：
 * - 没记录 / 已过期 → 执行；
 * - 记录在但指纹不同 → 用法错误（422）；
 * - 首次还在执行中 → 409；
 * - 已完成 → 原样重放。
 */
export function decideIdempotency(record, fingerprint, now) {
    if (!record || idempotencyExpired(record, now))
        return { kind: 'execute' };
    if (record.fingerprint !== fingerprint)
        return { kind: 'mismatch', record };
    if (record.status === 'inflight')
        return { kind: 'in-flight', record };
    return { kind: 'replay', record };
}
/** 记录工厂：首次执行前先落 inflight，执行完成后补 response */
export function beginIdempotency(input) {
    return {
        id: idempotencyId(input.scope, input.key),
        scope: input.scope,
        fingerprint: input.fingerprint,
        status: 'inflight',
        at: input.now,
        expiresAt: input.now + (input.ttlMs ?? IDEMPOTENCY_TTL_MS),
    };
}
export function completeIdempotency(record, response, statusCode, now) {
    return { ...record, status: 'done', response, statusCode, at: now };
}
