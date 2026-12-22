/**
 * F07 内核能力 · 加解密原语（零依赖纯 JS 兜底 + 平台 Web Crypto）。
 * 对标：FIPS 180-4（SHA-256）、RFC 2104（HMAC）、RFC 8018（PBKDF2）、
 *       NIST SP 800-38D（AES-256-GCM）、OWASP Cryptographic Storage Cheat Sheet。
 * 不 import 任何 node 内置模块：可在 Node / 浏览器 / 边缘运行（AES-GCM 需平台 crypto.subtle）。
 */
import { SecureRandom, bytesToHex, bytesToBase64Url, fromHex, fromBase64Url } from './random.mjs';

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const rotr = (v, bits) => (v >>> bits) | (v << (32 - bits));

export function utf8Encode(text) {
  if (typeof text !== 'string') return text;
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text);
  const out = [];
  for (let i = 0; i < text.length; i++) {
    let c = text.codePointAt(i);
    if (c > 0xffff) i++;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

function toBytes(input) {
  return typeof input === 'string' ? utf8Encode(input) : input instanceof Uint8Array ? input : Uint8Array.from(input);
}

function concatBytes(...parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

/** SHA-256（FIPS 180-4），返回 32 字节 */
export function sha256(input) {
  const data = toBytes(input);
  const len = data.length;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(len / 0x20000000));
  view.setUint32(paddedLen - 4, (len << 3) >>> 0);

  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + s1 + ch + K[i] + w[i]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) ov.setUint32(i * 4, H[i]);
  return out;
}

export function sha256Hex(input) {
  return bytesToHex(sha256(input));
}

/** HMAC-SHA256（RFC 2104），返回 32 字节 */
export function hmacSha256(key, message) {
  let k = toBytes(key);
  if (k.length > 64) k = sha256(k);
  const padded = new Uint8Array(64);
  padded.set(k);
  const ipad = new Uint8Array(64);
  const opad = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    ipad[i] = padded[i] ^ 0x36;
    opad[i] = padded[i] ^ 0x5c;
  }
  const inner = sha256(concatBytes(ipad, toBytes(message)));
  return sha256(concatBytes(opad, inner));
}

export function hmacSha256Hex(key, message) {
  return bytesToHex(hmacSha256(key, message));
}

/** PBKDF2-HMAC-SHA256（RFC 8018 §5.2），返回 dkLen 字节 */
export function pbkdf2Sha256(password, salt, iterations, dkLen = 32) {
  if (!Number.isInteger(iterations) || iterations < 1) throw new RangeError('iterations 必须为正整数');
  if (!Number.isInteger(dkLen) || dkLen < 1 || dkLen > 1024) throw new RangeError('dkLen 必须在 1..1024');
  const pw = toBytes(password);
  const s = toBytes(salt);
  const blocks = Math.ceil(dkLen / 32);
  const out = new Uint8Array(blocks * 32);
  for (let block = 1; block <= blocks; block++) {
    const idx = new Uint8Array([(block >>> 24) & 0xff, (block >>> 16) & 0xff, (block >>> 8) & 0xff, block & 0xff]);
    let u = hmacSha256(pw, concatBytes(s, idx));
    const t = u.slice();
    for (let j = 1; j < iterations; j++) {
      u = hmacSha256(pw, u);
      for (let i = 0; i < 32; i++) t[i] ^= u[i];
    }
    out.set(t, (block - 1) * 32);
  }
  return out.slice(0, dkLen);
}

export function pbkdf2Sha256Hex(password, salt, iterations, dkLen = 32) {
  return bytesToHex(pbkdf2Sha256(password, salt, iterations, dkLen));
}

/** 恒定时间比较（长度差异也计入结果；对字符串先 UTF-8 编码） */
export function timingSafeEqual(a, b) {
  const x = typeof a === 'string' ? utf8Encode(a) : toBytes(a);
  const y = typeof b === 'string' ? utf8Encode(b) : toBytes(b);
  const n = Math.max(x.length, y.length);
  let diff = x.length ^ y.length;
  for (let i = 0; i < n; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** 派生用途隔离的子密钥：HMAC-SHA256(master, label) 截断到 length（简单域分离） */
export function deriveSubkey(master, label, length = 32) {
  if (!Number.isInteger(length) || length < 16 || length > 64) throw new RangeError('子密钥长度需在 16..64 字节');
  return hmacSha256(master, `kaiwu-subkey:${label}`).slice(0, length);
}

/* ---------- AES-256-GCM（走平台 Web Crypto） ---------- */

function requireSubtle() {
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (!subtle) throw new Error('当前运行时缺少 Web Crypto crypto.subtle，无法执行 AES-GCM');
  return subtle;
}

function toKeyBytes(key) {
  const bytes = typeof key === 'string' ? fromBase64Url(key) : toBytes(key);
  if (bytes.length !== 32) throw new RangeError('AES-256-GCM 密钥必须是 32 字节');
  return bytes;
}

function toAad(aad) {
  if (aad === undefined || aad === null || aad === '') return undefined;
  return typeof aad === 'string' ? utf8Encode(aad) : toBytes(aad);
}

/**
 * AES-256-GCM 加密。明文/附加数据可为 string 或 Uint8Array；IV 默认 12 字节 CSPRNG。
 * @param {{key: Uint8Array|string, plaintext: string|Uint8Array, aad?: string|Uint8Array, iv?: Uint8Array, random?: {bytes: (n: number) => Uint8Array}}} opts
 * @returns {Promise<{iv: string, ciphertext: string}>} base64url 编码（auth tag 已拼接在密文尾部）
 */
export async function aesGcmEncrypt({ key, plaintext, aad, iv, random }) {
  const keyBytes = toKeyBytes(key);
  const ivBytes = iv ? toBytes(iv) : (random || new SecureRandom()).bytes(12);
  if (ivBytes.length !== 12) throw new RangeError('GCM IV 必须是 12 字节（严禁复用同一密钥+IV）');
  const subtle = requireSubtle();
  const cryptoKey = await subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt']);
  const params = { name: 'AES-GCM', iv: ivBytes, tagLength: 128 };
  const ad = toAad(aad);
  if (ad) params.additionalData = ad;
  const ct = new Uint8Array(await subtle.encrypt(params, cryptoKey, typeof plaintext === 'string' ? utf8Encode(plaintext) : toBytes(plaintext)));
  return { iv: bytesToBase64Url(ivBytes), ciphertext: bytesToBase64Url(ct) };
}

/** AES-256-GCM 解密；篡改密文/IV/附加数据或密钥错误一律抛错 */
export async function aesGcmDecrypt({ key, iv, ciphertext, aad }) {
  const keyBytes = toKeyBytes(key);
  const ivBytes = typeof iv === 'string' ? fromBase64Url(iv) : toBytes(iv);
  if (ivBytes.length !== 12) throw new RangeError('GCM IV 必须是 12 字节');
  const ct = typeof ciphertext === 'string' ? fromBase64Url(ciphertext) : toBytes(ciphertext);
  const subtle = requireSubtle();
  const cryptoKey = await subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['decrypt']);
  const params = { name: 'AES-GCM', iv: ivBytes, tagLength: 128 };
  const ad = toAad(aad);
  if (ad) params.additionalData = ad;
  try {
    const pt = new Uint8Array(await subtle.decrypt(params, cryptoKey, ct));
    return new TextDecoder().decode(pt);
  } catch {
    throw new Error('解密失败：密文被篡改或密钥不匹配');
  }
}

/** 便捷封装：紧凑字符串格式 `v1.<iv>.<ciphertext>`（base64url） */
export function createAesGcmCipher({ key, random } = {}) {
  const keyBytes = toKeyBytes(key);
  return {
    async encrypt(plaintext, { aad } = {}) {
      const { iv, ciphertext } = await aesGcmEncrypt({ key: keyBytes, plaintext, aad, random });
      return `v1.${iv}.${ciphertext}`;
    },
    async decrypt(token, { aad } = {}) {
      const parts = String(token ?? '').split('.');
      if (parts.length !== 3 || parts[0] !== 'v1') throw new Error('密文格式非法');
      return aesGcmDecrypt({ key: keyBytes, iv: parts[1], ciphertext: parts[2], aad });
    },
  };
}

export { fromHex, fromBase64Url, bytesToHex, bytesToBase64Url };
