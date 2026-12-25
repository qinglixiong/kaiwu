/**
 * F07 内核能力 · 安全随机数（正确性底座：NIST SP 800-90A / OWASP CSPRNG 要求）。
 * 默认件只依赖 Web Crypto 全局 `crypto.getRandomValues`；测试假件为确定性伪随机。
 */

function webCrypto() {
  const c = globalThis.crypto;
  if (!c || typeof c.getRandomValues !== 'function') {
    throw new Error('当前运行时缺少 crypto.getRandomValues，无法提供安全随机数');
  }
  return c;
}

function assertSize(n) {
  if (!Number.isInteger(n) || n < 0 || n > 65536) throw new RangeError('随机字节数必须是 0..65536 的整数');
}

const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** 默认件：CSPRNG */
export class SecureRandom {
  /** @param {number} n 字节数 @returns {Uint8Array} */
  bytes(n) {
    assertSize(n);
    const out = new Uint8Array(n);
    if (n > 0) webCrypto().getRandomValues(out);
    return out;
  }

  /** @param {number} [nBytes] 字节数 @returns {string} 十六进制 */
  hex(nBytes = 16) {
    return bytesToHex(this.bytes(nBytes));
  }

  /** @param {number} [nBytes] @returns {string} URL 安全 base64（无填充） */
  base64Url(nBytes = 24) {
    return bytesToBase64Url(this.bytes(nBytes));
  }

  /** @returns {string} RFC 9562 UUID v4（平台 CSPRNG） */
  uuid() {
    const c = webCrypto();
    if (typeof c.randomUUID === 'function') return c.randomUUID();
    const b = this.bytes(16);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = bytesToHex(b);
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  /**
   * 无模偏差的 [0, maxExclusive) 整数（拒绝采样）。
   * @param {number} maxExclusive
   */
  int(maxExclusive) {
    if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > 0x100000000) {
      throw new RangeError('maxExclusive 必须是 1..2^32 的整数');
    }
    if (maxExclusive === 1) return 0;
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    const buf = new Uint32Array(1);
    for (;;) {
      webCrypto().getRandomValues(buf);
      if (buf[0] < limit) return buf[0] % maxExclusive;
    }
  }
}

/** 测试假件：mulberry32 确定性伪随机——仅供测试注入，禁止用于生产令牌 */
export class FakeRandom {
  /** @param {number} [seed] 32 位种子 */
  constructor(seed = 1) {
    this._state = (seed >>> 0) || 1;
  }

  /** @param {number} n @returns {Uint8Array} */
  bytes(n) {
    assertSize(n);
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) out[i] = this._next() & 0xff;
    return out;
  }

  hex(nBytes = 16) {
    return bytesToHex(this.bytes(nBytes));
  }

  base64Url(nBytes = 24) {
    return bytesToBase64Url(this.bytes(nBytes));
  }

  uuid() {
    const b = this.bytes(16);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = bytesToHex(b);
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  int(maxExclusive) {
    if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) throw new RangeError('maxExclusive 必须为正整数');
    return this._next() % maxExclusive;
  }

  _next() {
    let t = (this._state += 0x6d2b79f5) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
    t ^= (t + Math.imul(t ^ (t >>> 7), t | 61)) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0);
  }
}

export function bytesToHex(bytes) {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

export function bytesToBase64Url(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    out += B64URL[b0 >> 2];
    out += B64URL[((b0 & 3) << 4) | ((b1 ?? 0) >> 4)];
    if (b1 === undefined) break;
    out += B64URL[((b1 & 15) << 2) | ((b2 ?? 0) >> 6)];
    if (b2 === undefined) break;
    out += B64URL[b2 & 63];
  }
  return out;
}

export function fromHex(hex) {
  const s = String(hex ?? '');
  if (s.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(s)) throw new TypeError('非法十六进制字符串');
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function fromBase64Url(text) {
  const s = String(text ?? '').replace(/=+$/, '');
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new TypeError('非法 base64url 字符串');
  const bytes = [];
  let bits = 0;
  let value = 0;
  for (const ch of s) {
    const idx = B64URL.indexOf(ch);
    value = (value << 6) | idx;
    bits += 6;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Uint8Array.from(bytes);
}
