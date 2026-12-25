export function consumeRate(state, now, limit, windowMs) {
    const safeLimit = Math.max(1, Math.trunc(limit));
    const safeWindow = Math.max(1000, Math.trunc(windowMs));
    const fresh = !state || !Number.isFinite(state.resetAt) || now >= state.resetAt;
    const current = fresh ? { count: 0, resetAt: now + safeWindow } : { ...state };
    current.count += 1;
    const allowed = current.count <= safeLimit;
    return {
        allowed,
        state: current,
        remaining: Math.max(0, safeLimit - current.count),
        retryAfterSec: allowed ? 0 : Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    };
}
