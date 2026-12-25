// 确定性重试策略（可注入，不散落魔法数字；测试通过 FakeClock 推进，不依赖墙钟）
export const RETRY_POLICY = Object.freeze({
  maxAttempts: 5,
  backoffSeconds: [5, 30, 120, 600],
  maxWaitSeconds: 900,
  retryableCodes: new Set(['PROVIDER_RATE_LIMITED', 'PROVIDER_UNAVAILABLE', 'PROVIDER_TIMEOUT']),
});

export function computeRetry({ attemptNumber, errorCode, nowIso, retryAfterSeconds = null, policy = RETRY_POLICY } = {}) {
  if (!policy.retryableCodes.has(errorCode)) return { retryable: false, nextAttemptAt: null, exhausted: false };
  if (attemptNumber >= policy.maxAttempts) return { retryable: false, nextAttemptAt: null, exhausted: true };
  const backoff = policy.backoffSeconds[Math.min(attemptNumber - 1, policy.backoffSeconds.length - 1)];
  const suggested = Number.isInteger(retryAfterSeconds) && retryAfterSeconds >= 0 ? retryAfterSeconds : 0;
  const wait = Math.min(Math.max(backoff, suggested), policy.maxWaitSeconds);
  const next = new Date(Date.parse(nowIso) + wait * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  return { retryable: true, nextAttemptAt: next, exhausted: false };
}
