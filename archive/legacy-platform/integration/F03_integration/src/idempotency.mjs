/**
 * F03 集成层 · 幂等键守卫（对标 Stripe Idempotency-Key）
 * 权威来源：Stripe Idempotent requests（键最长 255；同键同参重复请求返回首次结果；同键不同参报错；成功结果保留有效期）。
 * 语义：同 key + 同参数指纹 → 返回缓存结果；同 key + 不同指纹 → IDEMPOTENCY_CONFLICT；执行失败不缓存（允许重试）。
 */
import { IntegrationError } from './errors.mjs';

export const MAX_IDEMPOTENCY_KEY_LENGTH = 255;

/** 稳定序列化：对象键排序，用于参数指纹（JSON 可序列化值）。 */
export function stableStringify(value) {
  if (value === null || typeof value !== 'object') {
    const s = JSON.stringify(value);
    return s === undefined ? 'null' : s;
  }
  if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function createIdempotencyGuard({ now = Date.now, ttlMs = DAY_MS, store } = {}) {
  if (typeof now !== 'function') throw new IntegrationError('INVALID_ARGUMENT', 'now 必须是函数');
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) throw new IntegrationError('INVALID_ARGUMENT', `ttlMs 必须是正数：${String(ttlMs)}`);
  const map = store ?? new Map();
  if (typeof map.get !== 'function' || typeof map.set !== 'function' || typeof map.delete !== 'function') {
    throw new IntegrationError('INVALID_ARGUMENT', 'store 必须是 Map 形状（get/set/delete）');
  }

  /**
   * @template T
   * @param {string} key
   * @param {unknown} params 参数（必须可 JSON 序列化；键顺序不影响指纹）
   * @param {() => Promise<T>} fn
   * @returns {Promise<{ result: T, replayed: boolean }>}
   */
  async function run(key, params, fn) {
    if (typeof key !== 'string' || key.length === 0 || key.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
      throw new IntegrationError('INVALID_ARGUMENT', `幂等键必须是 1..${MAX_IDEMPOTENCY_KEY_LENGTH} 字符的字符串`);
    }
    if (typeof fn !== 'function') throw new IntegrationError('INVALID_ARGUMENT', 'run 需要执行函数');
    let fingerprint;
    try {
      fingerprint = stableStringify(params);
    } catch (err) {
      throw new IntegrationError('INVALID_ARGUMENT', `参数不可序列化：${err?.message ?? String(err)}`);
    }
    const existing = map.get(key);
    if (existing) {
      if (existing.expiresAt <= now()) {
        map.delete(key);
      } else if (existing.fingerprint !== fingerprint) {
        throw new IntegrationError('IDEMPOTENCY_CONFLICT', `幂等键 ${key} 已用于不同参数`);
      } else {
        return { result: structuredClone(existing.result), replayed: true };
      }
    }
    const result = await fn();
    map.set(key, { fingerprint, result: structuredClone(result), expiresAt: now() + ttlMs });
    return { result, replayed: false };
  }

  return Object.freeze({ run, size: () => map.size });
}
