/** 请求追踪基线：透传合法请求 ID，缺失或非法时生成新 ID，贯穿响应头便于排查。 */
export const REQUEST_ID_HEADER = 'x-request-id';
const VALID_REQUEST_ID = /^[A-Za-z0-9._-]{8,128}$/;
export function resolveRequestId(value) {
    const trimmed = (value ?? '').trim();
    if (VALID_REQUEST_ID.test(trimmed))
        return trimmed;
    const random = globalThis.crypto?.randomUUID?.();
    if (random)
        return random;
    return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
