/**
 * F07 内核能力 · Id 端口实现（契约：contracts/D08_port/contracts/id.md）。
 * 业务只依赖 newId(): string；算法（UUID/ULID）可替换，调用方不得依赖内部格式。
 */
import { SecureRandom } from './random.mjs';

/** RFC 9562 UUID v4（默认件之一：无序、通用） */
export class UuidGenerator {
  /** @param {{uuid?: () => string}} [random] */
  constructor(random = new SecureRandom()) {
    this._random = random;
  }

  /** @returns {string} */
  newId() {
    const id = this._random.uuid();
    if (typeof id !== 'string' || !id) throw new Error('UuidGenerator 生成了非法 ID');
    return id;
  }
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const TIME_CHARS = 10;
const RAND_CHARS = 16;

function encodeTime(ms) {
  let v = BigInt(ms);
  let out = '';
  for (let i = 0; i < TIME_CHARS; i++) {
    out = CROCKFORD[Number(v & 31n)] + out;
    v >>= 5n;
  }
  return out;
}

function encodeRandom(bytes) {
  /* 80 bit = 10 字节 → 16 个 base32 字符 */
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += CROCKFORD[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += CROCKFORD[(value << (5 - bits)) & 31];
  return out.slice(0, RAND_CHARS);
}

/**
 * ULID 生成器（默认件之二：时间有序、可排序、便于调试）。
 * 48bit 毫秒时间戳 + 80bit 随机，Crockford Base32，26 字符；同一毫秒内单调递增。
 */
export class UlidGenerator {
  /**
   * @param {{clock?: {now: () => number}, random?: {bytes: (n: number) => Uint8Array}}} [deps]
   */
  constructor(deps = {}) {
    this._clock = deps.clock || { now: () => Date.now() };
    this._random = deps.random || new SecureRandom();
    this._lastMs = -1;
    this._lastRand = 0n;
  }

  /** @returns {string} 26 字符 ULID 字符串 */
  newId() {
    const ms = this._clock.now();
    if (!Number.isInteger(ms) || ms < 0 || ms > 0xffffffffffff) throw new RangeError('ULID 时钟超出 48bit 毫秒范围');
    let rand;
    if (ms === this._lastMs) {
      rand = (this._lastRand + 1n) & ((1n << 80n) - 1n);
      if (rand === 0n) throw new Error('ULID 同毫秒随机位耗尽');
    } else {
      const bytes = this._random.bytes(10);
      rand = 0n;
      for (const b of bytes) rand = (rand << 8n) | BigInt(b);
    }
    this._lastMs = ms;
    this._lastRand = rand;
    let randStr = '';
    let v = rand;
    for (let i = 0; i < RAND_CHARS; i++) {
      randStr = CROCKFORD[Number(v & 31n)] + randStr;
      v >>= 5n;
    }
    return encodeTime(ms) + randStr;
  }
}

/** 测试假件：确定性递增 ID（不保证任何格式语义） */
export class FakeIdGenerator {
  /** @param {{prefix?: string, start?: number}} [opts] */
  constructor({ prefix = 'id', start = 0 } = {}) {
    this._prefix = prefix;
    this._seq = start;
  }

  /** @returns {string} */
  newId() {
    this._seq += 1;
    return `${this._prefix}-${this._seq}`;
  }
}
