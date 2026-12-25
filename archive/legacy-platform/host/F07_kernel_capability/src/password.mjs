/**
 * F07 内核能力 · 口令哈希（默认件）。
 * 对标 OWASP Password Storage Cheat Sheet：随机盐、PBKDF2-HMAC-SHA256、60 万次迭代（可配）、恒定时间比较。
 * 记录只存算法参数与派生值，永不存明文。
 */
import { SecureRandom, bytesToHex, fromHex } from './random.mjs';
import { pbkdf2Sha256, timingSafeEqual } from './crypto.mjs';

/** OWASP 2023 对 PBKDF2-HMAC-SHA256 的推荐迭代数 */
export const DEFAULT_PBKDF2_ITERATIONS = 600_000;
export const PASSWORD_ALGORITHM = 'pbkdf2-sha256';

function normalizeIterations(iterations) {
  if (!Number.isInteger(iterations) || iterations < 1) throw new RangeError('iterations 必须为正整数');
  return iterations;
}

/**
 * @param {string} password
 * @param {{iterations?: number, salt?: string|Uint8Array, clock?: {now: () => number}, random?: {bytes: (n: number) => Uint8Array}}} [opts]
 * @returns {{algorithm: string, salt: string, hash: string, iterations: number, updatedAt: number}}
 */
export function hashPassword(password, opts = {}) {
  if (typeof password !== 'string' || password.length === 0) throw new TypeError('密码不能为空');
  const iterations = normalizeIterations(opts.iterations ?? DEFAULT_PBKDF2_ITERATIONS);
  let saltBytes;
  if (opts.salt) saltBytes = typeof opts.salt === 'string' ? fromHex(opts.salt) : opts.salt;
  else saltBytes = (opts.random || new SecureRandom()).bytes(16);
  if (!(saltBytes instanceof Uint8Array) || saltBytes.length < 8) throw new RangeError('盐至少 8 字节');
  const dk = pbkdf2Sha256(password, saltBytes, iterations, 32);
  const updatedAt = opts.clock && typeof opts.clock.now === 'function' ? opts.clock.now() : Date.now();
  return {
    algorithm: PASSWORD_ALGORITHM,
    salt: bytesToHex(saltBytes),
    hash: bytesToHex(dk),
    iterations,
    updatedAt,
  };
}

/**
 * 校验口令；记录损坏或算法不识别一律返回 false（不抛错）。
 * @param {string} password
 * @param {{algorithm?: string, salt?: string, hash?: string, iterations?: number} | null | undefined} record
 */
export function verifyPassword(password, record) {
  try {
    if (!record || record.algorithm !== PASSWORD_ALGORITHM) return false;
    if (typeof password !== 'string') return false;
    if (typeof record.salt !== 'string' || typeof record.hash !== 'string') return false;
    const hashBytes = fromHex(record.hash);
    if (hashBytes.length < 16) return false;
    const iterations = Number(record.iterations);
    if (!Number.isInteger(iterations) || iterations < 1) return false;
    const derived = pbkdf2Sha256(password, fromHex(record.salt), iterations, hashBytes.length);
    return timingSafeEqual(derived, hashBytes);
  } catch {
    return false;
  }
}

/**
 * 口令哈希适配器工厂：固定迭代数/时钟/随机源，便于装配与测试注入。
 * @param {{iterations?: number, clock?: {now: () => number}, random?: {bytes: (n: number) => Uint8Array}}} [opts]
 */
export function createPasswordHasher(opts = {}) {
  const iterations = normalizeIterations(opts.iterations ?? DEFAULT_PBKDF2_ITERATIONS);
  return {
    iterations,
    hash(password, overrides = {}) {
      return hashPassword(password, { iterations, clock: opts.clock, random: opts.random, ...overrides });
    },
    verify(password, record) {
      return verifyPassword(password, record);
    },
    /** 记录迭代数低于当前目标 → 需要重算（登录成功后透明升级） */
    needsRehash(record, target = iterations) {
      if (!record || record.algorithm !== PASSWORD_ALGORITHM) return true;
      return Number(record.iterations) < target;
    },
  };
}
