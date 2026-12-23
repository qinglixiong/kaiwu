/**
 * F04 认证 · MFA 能力组（TOTP RFC 6238 + 一次性备份码）。
 *
 * 标准口径：
 *   - TOTP：RFC 6238（HMAC-SHA1，30 秒步长，6 位数字），±1 步长容忍窗口；
 *   - 备份码：10 枚一次性恢复码，明文仅在开启时返回一次，库内只存 SHA-256 摘要；
 *   - 挑战凭据：两步登录挑战一次性、10 分钟有效，用后即废。
 *
 * 本模块只实现 MFA 规则与校验；存储经注入的 store 端口（表 user/mfa/challenge/session），
 * 不直接访问数据库/网络。契约分组：mfa 能力组整组给或不给（对齐 D08 auth 能力组口径）。
 */
import { createHmac } from 'node:crypto';
import { sha256Hex, timingSafeEqual } from '#f07';
import { AUTH_COOKIE, extractSessionToken, readCookie } from './policy.mjs';

/** 两步登录挑战 Cookie 名（与会话 Cookie 同口径前缀）。 */
export const TWO_FACTOR_COOKIE = 'better-auth.two_factor';

/** 挑战凭据有效期：10 分钟。 */
export const CHALLENGE_TTL_MS = 10 * 60 * 1000;

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(bytes) {
  let bits = 0;
  let value = 0;
  const out = [];
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out.push(BASE32_ALPHABET[(value >>> (bits - 5)) & 31]);
      bits -= 5;
    }
  }
  if (bits > 0) out.push(BASE32_ALPHABET[(value << (5 - bits)) & 31]);
  return out.join('');
}

function base32Decode(input) {
  const clean = String(input ?? '').replace(/=+$/, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Uint8Array.from(out);
}

/** 生成 TOTP 共享密钥（160 bit，base32 大写无填充，对齐 Google Authenticator 口径）。 */
export function generateTotpSecret(random) {
  return base32Encode(random.bytes(20));
}

/** RFC 6238：按时间计数器计算 6 位 TOTP 数字（HMAC-SHA1，动态截断）。 */
export function totpCode(secret, counter) {
  const key = base32Decode(secret);
  if (key.length === 0) throw new Error('TOTP 密钥非法');
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const bin = ((hmac[offset] & 0x7f) << 24)
    | (hmac[offset + 1] << 16)
    | (hmac[offset + 2] << 8)
    | hmac[offset + 3];
  return String(bin % 1_000_000).padStart(6, '0');
}

/**
 * 校验 TOTP 数字；默认 ±1 步长（30s）容忍窗口，恒定时间比较。
 * @param {string} secret base32 密钥
 * @param {string} code 6 位数字
 * @param {{time?: number, stepMs?: number, window?: number}} [opts]
 */
export function verifyTotp(secret, code, { time = Date.now(), stepMs = 30_000, window = 1 } = {}) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return false;
  const counter = Math.floor(time / stepMs);
  for (let w = -window; w <= window; w += 1) {
    const c = counter + w;
    if (c < 0) continue;
    if (timingSafeEqual(totpCode(secret, c), code)) return true;
  }
  return false;
}

/** 构造 otpauth:// URI（RFC 4648 参数；label/issuer 供认证器展示）。 */
export function buildTotpURI(secret, { label, issuer } = {}) {
  const enc = encodeURIComponent;
  const labelPart = label ? enc(issuer ? `${issuer}:${label}` : label) : 'account';
  const params = new URLSearchParams({ secret, algorithm: 'SHA1', digits: '6', period: '30' });
  if (issuer) params.set('issuer', issuer);
  return `otpauth://totp/${labelPart}?${params.toString()}`;
}

const BACKUP_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 去除易混字符（0/O、1/I/L）

/** 生成一枚备份码：5-5 分组的 10 位码（大写）。 */
export function generateBackupCode(random) {
  const chars = [];
  for (let i = 0; i < 10; i += 1) chars.push(BACKUP_ALPHABET[random.int(BACKUP_ALPHABET.length)]);
  return `${chars.slice(0, 5).join('')}-${chars.slice(5).join('')}`;
}

/** 生成 10 枚一次性备份码（明文返回一次；库内只存摘要）。 */
export function generateBackupCodes(random) {
  return Array.from({ length: 10 }, () => generateBackupCode(random));
}

/** 备份码归一（去分隔符/空白、大写）后摘要匹配。 */
function hashBackupCode(code) {
  return sha256Hex(String(code ?? '').replace(/[\s-]/g, '').toUpperCase());
}

/** 开启/确认/关闭两步验证（登记侧）。 */
function buildMfaEnrollment(deps) {
  const { store, now, random, verifyPasswordOf, currentSession, issueSession, revokeUserSessions } = deps;
  const mfaRecordOf = (userId) => store.findOne('mfa', (m) => m.id === userId);

  async function requireSession(cookie) {
    const cur = await currentSession(cookie);
    if (!cur) throw new Error('未登录或会话已过期');
    return cur;
  }

  /** 开启两步验证：密码二次确认 → 待确认密钥 + 备份码（确认前不生效）。 */
  async function enableTwoFactor(cookie, password) {
    const cur = await requireSession(cookie);
    if (!verifyPasswordOf(cur.user, password)) throw new Error('密码不正确');
    const secret = generateTotpSecret(random);
    const backupPlain = generateBackupCodes(random);
    const backupHashes = backupPlain.map(hashBackupCode);
    store.removeWhere('mfa', (m) => m.id === cur.user.id);
    store.insert('mfa', {
      id: cur.user.id,
      enabled: 0,
      secret: null,
      backupCodes: [],
      pendingSecret: secret,
      pendingBackupCodes: backupHashes,
      createdAt: now(),
      updatedAt: now(),
    });
    const totpURI = buildTotpURI(secret, { label: cur.user.username || cur.user.email, issuer: 'kaiwu' });
    return { totpURI, backupCodes: backupPlain };
  }

  /** 确认开启：用有效 TOTP 激活，轮换会话 Cookie（旧会话失效）。 */
  async function confirmEnableTwoFactor(cookie, code) {
    const cur = await requireSession(cookie);
    const rec = mfaRecordOf(cur.user.id);
    if (!rec || !rec.pendingSecret) throw new Error('未处于待确认状态');
    if (!verifyTotp(rec.pendingSecret, code, { time: now() })) throw new Error('验证码不正确');
    store.update('mfa', rec.id, {
      enabled: 1,
      secret: rec.pendingSecret,
      backupCodes: rec.pendingBackupCodes,
      pendingSecret: null,
      pendingBackupCodes: [],
      updatedAt: now(),
    });
    store.update('user', cur.user.id, { mfaEnabled: 1, updatedAt: now() });
    // 激活后轮换会话：旧会话全部失效，换发新 Cookie
    revokeUserSessions(cur.user.id);
    const issued = await issueSession(cur.user, {});
    return [{ name: AUTH_COOKIE, value: issued.token }];
  }

  /** 关闭两步验证：密码二次确认 → 清除密钥与备份码，轮换会话 Cookie。 */
  async function disableTwoFactor(cookie, password) {
    const cur = await requireSession(cookie);
    if (!verifyPasswordOf(cur.user, password)) throw new Error('密码不正确');
    const rec = mfaRecordOf(cur.user.id);
    if (!rec || !rec.enabled) throw new Error('两步验证未开启');
    store.update('mfa', rec.id, {
      enabled: 0, secret: null, backupCodes: [], pendingSecret: null, pendingBackupCodes: [], updatedAt: now(),
    });
    store.update('user', cur.user.id, { mfaEnabled: 0, updatedAt: now() });
    revokeUserSessions(cur.user.id);
    const issued = await issueSession(cur.user, {});
    return [{ name: AUTH_COOKIE, value: issued.token }];
  }

  return { enableTwoFactor, confirmEnableTwoFactor, disableTwoFactor };
}

/** 两步登录校验（挑战凭据 + TOTP/备份码）。 */
function buildMfaLogin(deps) {
  const { store, now, issueSession } = deps;
  const challengeTokenFrom = (input) => extractSessionToken(input, TWO_FACTOR_COOKIE) || readCookie(input, TWO_FACTOR_COOKIE);
  const mfaRecordOf = (userId) => store.findOne('mfa', (m) => m.id === userId);

  /** 两步登录：校验挑战凭据（TOTP 或一次性备份码），建立会话。 */
  async function verifyLogin(challengeHeader, code) {
    const token = challengeTokenFrom(challengeHeader);
    if (!token) throw new Error('挑战凭据无效或已过期');
    const hash = sha256Hex(token);
    const row = store.findOne('challenge', (c) => c.id === hash);
    if (!row || row.consumed === 1 || row.expiresAt <= now()) {
      if (row) store.remove('challenge', row.id);
      throw new Error('挑战已失效，请重新登录');
    }
    const user = store.get('user', row.userId);
    if (!user || user.banned === 1) throw new Error('账户不可用');
    const rec = mfaRecordOf(user.id);
    if (!rec || !rec.enabled) throw new Error('两步验证未开启');

    if (verifyTotp(rec.secret, code, { time: now() })) {
      store.update('challenge', row.id, { consumed: 1 });
      const issued = await issueSession(user, {});
      return { status: 'ok', token: issued.token, expiresAt: issued.expiresAt };
    }
    // 备份码：一次性，命中即从备用列表移除
    const codeHash = hashBackupCode(code);
    const idx = rec.backupCodes.indexOf(codeHash);
    if (idx >= 0) {
      const remaining = rec.backupCodes.filter((_, i) => i !== idx);
      store.update('mfa', rec.id, { backupCodes: remaining, updatedAt: now() });
      store.update('challenge', row.id, { consumed: 1 });
      const issued = await issueSession(user, {});
      return { status: 'ok', token: issued.token, expiresAt: issued.expiresAt };
    }
    throw new Error('验证码不正确');
  }

  return { verifyLogin };
}

/**
 * 装配 mfa 能力组。
 * @param {{
 *   store: object, now: () => number, idGen: {newId: () => string}, random: object,
 *   verifyPasswordOf: (user: object, password: string) => boolean,
 *   currentSession: (cookie: string) => Promise<{row: object, user: object} | null>,
 *   issueSession: (user: object, context?: object) => Promise<{token: string, expiresAt: number}>,
 *   revokeUserSessions: (userId: string, exceptSessionId?: string) => void,
 * }} deps
 */
export function buildMfaAuth(deps) {
  return { ...buildMfaEnrollment(deps), ...buildMfaLogin(deps) };
}
