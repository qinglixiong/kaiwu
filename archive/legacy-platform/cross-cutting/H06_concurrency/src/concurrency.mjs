/** H06 并发：上限FIFO/单飞/键控互斥/令牌桶（p-limit/singleflight/async-mutex 语义）。 */

/** 并发上限 n，FIFO 调度；任务抛错不卡队列。 */
export function createLimit(n) {
  let active = 0;
  const q = [];
  function next() {
    if (active >= n || q.length === 0) return;
    const { fn, resolve, reject } = q.shift();
    active++;
    Promise.resolve().then(fn).then(
      (v) => { active--; resolve(v); next(); },
      (e) => { active--; reject(e); next(); },
    );
  }
  const limited = (fn) => new Promise((resolve, reject) => { q.push({ fn, resolve, reject }); next(); });
  Object.defineProperties(limited, {
    active: { get: () => active },
    pending: { get: () => q.length },
  });
  return limited;
}

/** 单飞：同键在途共享一个 Promise； settles 后清除，失败可重试。 */
export function createSingleFlight() {
  const m = new Map();
  return (key, fn) => {
    if (m.has(key)) return m.get(key);
    const p = Promise.resolve().then(fn).finally(() => m.delete(key));
    m.set(key, p);
    return p;
  };
}

/** 键控互斥：同键串行、跨键并行。 */
export function createKeyedMutex() {
  const tails = new Map();
  return (key, fn) => {
    const prev = tails.get(key) ?? Promise.resolve();
    const p = prev.then(fn, fn);
    tails.set(key, p.catch(() => {}));
    return p;
  };
}

/** 令牌桶：容量 capacity、匀速 refillPerSec；now 可注入。 */
export function createTokenBucket({ capacity, refillPerSec, now = () => Date.now() } = {}) {
  let tokens = capacity;
  let last = now();
  function refill() {
    const t = now();
    tokens = Math.min(capacity, tokens + ((t - last) / 1000) * refillPerSec);
    last = t;
  }
  return {
    tryTake(n = 1) { refill(); if (tokens >= n) { tokens -= n; return true; } return false; },
    get tokens() { refill(); return tokens; },
  };
}
