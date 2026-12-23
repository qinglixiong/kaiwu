/**
 * H06 幂等 · 幂等键记录端口（重复提交返回同一结果；不同请求体撞键拒绝；在途请求 409 语义）。
 *
 * 行业口径（Stripe / GitHub 等幂等实践 + RFC 9110 语义）：
 *   - 同一幂等键 + 同一请求体：首次执行并落结果，重放返回同一结果，不再执行生产者；
 *   - 同一幂等键 + 不同请求体：拒绝（IdempotencyConflictError），不覆盖既有记录；
 *   - 记录在途（pending）时重复提交：返回冲突，由调用方决定等待或 409；
 *   - 存储经注入端口（load/upsert），默认内存件；本模块不直接访问数据库/网络。
 */

const KEY_MAX_LENGTH = 128;

/** 幂等键非法（空/超长/非字符串）。 */
export class IdempotencyKeyError extends Error {
  constructor(message) {
    super(message);
    this.name = 'IdempotencyKeyError';
  }
}

/** 幂等键冲突：同键对应不同请求体，或记录在途被重复提交。 */
export class IdempotencyConflictError extends Error {
  constructor(message) {
    super(message);
    this.name = 'IdempotencyConflictError';
  }
}

function validateKey(key) {
  if (typeof key !== 'string' || !key.trim()) throw new IdempotencyKeyError('幂等键不能为空');
  if (key.length > KEY_MAX_LENGTH) throw new IdempotencyKeyError(`幂等键长度不得超过 ${KEY_MAX_LENGTH}`);
}

function cloneValue(value) {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  return structuredClone(value);
}

/**
 * 创建幂等键记录器。
 * @param {{now?: () => number, storage?: {load: (key: string) => object|null, upsert: (record: object) => object}}} [options]
 */
export function createIdempotencyStore(options = {}) {
  const now = options.now || (() => Date.now());
  /** @type {Map<string, object>} */
  const memory = new Map();
  const load = options.storage?.load || ((key) => memory.get(key) || null);
  const upsert = options.storage?.upsert || ((record) => { memory.set(record.key, record); return record; });

  /**
   * 登记一次执行；同键同体返回既有记录，同键异体拒绝。
   * @param {string} key
   * @param {{requestHash?: string|null}} [input]
   */
  function begin(key, input = {}) {
    validateKey(key);
    const requestHash = input.requestHash ?? null;
    const existing = load(key);
    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new IdempotencyConflictError('幂等键已对应不同请求体，拒绝覆盖');
      }
      return existing;
    }
    const record = {
      key,
      requestHash,
      status: 'pending',
      result: null,
      createdAt: now(),
      completedAt: null,
      lastUsedAt: now(),
    };
    return upsert(record);
  }

  /** 标记完成并落结果（深拷贝存储，避免外部改写污染记录）。 */
  function complete(key, result) {
    validateKey(key);
    const existing = load(key);
    if (!existing) throw new IdempotencyKeyError(`幂等键不存在：${key}`);
    const record = { ...existing, status: 'completed', result: cloneValue(result), completedAt: now(), lastUsedAt: now() };
    return upsert(record);
  }

  /** 读取记录（不存在返回 null）。 */
  function get(key) {
    validateKey(key);
    return load(key);
  }

  /**
   * 幂等执行：已完成 → 重放同一结果；在途 → 冲突；首次 → 执行生产者并落结果。
   * @param {string} key
   * @param {() => Promise<unknown>|unknown} producer
   * @param {{requestHash?: string|null}} [input]
   */
  async function resolve(key, producer, input = {}) {
    const existing = load(key);
    if (existing?.status === 'completed') return cloneValue(existing.result);
    if (existing?.status === 'pending') {
      throw new IdempotencyConflictError('请求在途，重复提交待完成');
    }
    begin(key, input);
    const result = await producer();
    complete(key, result);
    return cloneValue(result);
  }

  return { begin, complete, get, resolve };
}
