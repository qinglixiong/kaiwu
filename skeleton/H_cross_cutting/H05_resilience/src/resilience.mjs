/** H05 韧性：重试(退避+抖动)/超时/熔断三态/fallback（resilience4j/Polly 语义，全可注入）。 */

export class TimeoutError extends Error {
  constructor(ms) { super(`timeout after ${ms}ms`); this.name = 'TimeoutError'; }
}
export class BreakerOpenError extends Error {
  constructor(msg = 'circuit open') { super(msg); this.name = 'BreakerOpenError'; }
}

/** 指数退避＋抖动重试；sleep/rng 可注入以便确定性测试。 */
export async function retry(fn, {
  attempts = 3, baseMs = 50, factor = 2, jitter = 0,
  rng = Math.random, sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  retryOn = () => true, signal,
} = {}) {
  let last;
  for (let i = 0; i < attempts; i++) {
    if (signal?.aborted) throw signal.reason ?? new Error('aborted');
    try { return await fn(i); } catch (e) {
      last = e;
      if (i === attempts - 1 || !retryOn(e)) throw e;
      const base = baseMs * Math.pow(factor, i);
      const d = Math.round(base * (1 - jitter + 2 * jitter * rng()));
      await sleep(d);
    }
  }
  throw last;
}

/** 超时包装：factory 收到 AbortSignal；超时抛 TimeoutError 并 abort。 */
export function withTimeout(factory, ms, { signal } = {}) {
  return new Promise((resolve, reject) => {
    const ac = new AbortController();
    const t = setTimeout(() => { ac.abort(); reject(new TimeoutError(ms)); }, ms);
    const onAbort = () => { clearTimeout(t); reject(signal?.reason ?? new Error('aborted')); };
    signal?.addEventListener('abort', onAbort, { once: true });
    Promise.resolve().then(() => factory(ac.signal)).then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); },
    );
  });
}

/** 熔断三态：closed→(失败阈值)→open→(resetMs)→half-open→(成功)→closed / (失败)→open。 */
export function createBreaker({ failureThreshold = 5, resetMs = 1000, halfOpenMax = 1, now = () => Date.now() } = {}) {
  let state = 'closed';
  let failures = 0;
  let openedAt = 0;
  let halfInflight = 0;
  async function exec(fn) {
    if (state === 'open') {
      if (now() - openedAt >= resetMs) { state = 'half-open'; halfInflight = 0; }
      else throw new BreakerOpenError();
    }
    if (state === 'half-open') {
      if (halfInflight >= halfOpenMax) throw new BreakerOpenError('half-open saturated');
      halfInflight++;
    }
    try {
      const v = await fn();
      if (state === 'half-open') { state = 'closed'; }
      failures = 0;
      return v;
    } catch (e) {
      if (state === 'half-open') { state = 'open'; openedAt = now(); }
      else if (++failures >= failureThreshold) { state = 'open'; openedAt = now(); }
      throw e;
    } finally {
      if (state === 'half-open') halfInflight = Math.max(0, halfInflight - 1);
    }
  }
  return { exec, get state() { return state; } };
}

/** 显式 fallback：主路径失败才走兜底。 */
export async function withFallback(fn, fb) {
  try { return await fn(); } catch { return await fb(); }
}
