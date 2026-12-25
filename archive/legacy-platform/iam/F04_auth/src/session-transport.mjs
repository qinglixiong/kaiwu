/**
 * F04 认证 · 会话传输策略（拓扑可选，不替业务拍板）。
 *
 * 口径（对齐浏览器 Cookie / CORS 与 OWASP Session Management）：
 *   - `same-origin`：一体拓扑（full-integrated）同源会话 Cookie，SameSite=Lax，HttpOnly。
 *   - `cross-site`：分离拓扑（full-separated）跨域携带凭证；SameSite=None 必须搭配 Secure，
 *     否则浏览器不落 Cookie；是否走跨域 Cookie 还是 Bearer 令牌由项目画像决定，本模块只提供可选策略。
 *   - `bearer`：会话/访问令牌走 `Authorization: Bearer <token>`，不落 Cookie；
 *     浏览器不会自动附加该头，因此该传输不依赖 Origin/CSRF Cookie 校验。
 *
 * 本模块为纯策略与解析辅助：不读写存储、不发网络请求；装配/入口层按拓扑选用。
 */
import { AUTH_COOKIE, readCookie } from './policy.mjs';

/** 会话传输模式封闭词表。 */
export const SESSION_TRANSPORT_MODES = Object.freeze({
  SAME_ORIGIN: 'same-origin',
  CROSS_SITE: 'cross-site',
  BEARER: 'bearer',
});

const VALID_MODES = new Set(Object.values(SESSION_TRANSPORT_MODES));
const SAME_SITE_VALUES = Object.freeze(['Strict', 'Lax', 'None']);

/** 非法会话传输策略（登记/配置阶段拒绝）。 */
export class SessionTransportPolicyError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SessionTransportPolicyError';
  }
}

/**
 * 构造并校验会话传输策略。
 * @param {{mode: string, cookieName?: string, secure?: boolean, sameSite?: 'Strict'|'Lax'|'None'}} [options]
 * @returns {Readonly<{mode: string, cookieName: string, secure: boolean, sameSite: string, httpOnly: boolean}>}
 */
export function createSessionTransportPolicy(options = {}) {
  const { mode } = options;
  if (!VALID_MODES.has(mode)) throw new SessionTransportPolicyError(`未知会话传输模式：${String(mode)}`);
  const secure = options.secure === true;
  const cookieName = options.cookieName || AUTH_COOKIE;

  let sameSite = options.sameSite;
  if (mode === SESSION_TRANSPORT_MODES.CROSS_SITE) {
    if (!secure) throw new SessionTransportPolicyError('cross-site 会话 Cookie 必须启用 Secure（SameSite=None 仅在 Secure 下被浏览器接受）');
    if (sameSite && sameSite !== 'None') throw new SessionTransportPolicyError('cross-site 模式 SameSite 必须为 None');
    sameSite = 'None';
  } else {
    sameSite = sameSite || 'Lax';
  }
  if (!SAME_SITE_VALUES.includes(sameSite)) throw new SessionTransportPolicyError(`非法 SameSite 值：${String(sameSite)}`);

  return Object.freeze({
    mode,
    cookieName,
    secure,
    sameSite,
    httpOnly: true,
  });
}

/** 解析 Authorization 头中的 Bearer 令牌；非法方案/空令牌返回 null。 */
export function parseBearerToken(authorizationHeader) {
  if (typeof authorizationHeader !== 'string' || !authorizationHeader.trim()) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authorizationHeader.trim());
  return match ? match[1] : null;
}

/**
 * 按策略从请求头提取会话凭据。
 * @param {{cookieHeader?: string, authorizationHeader?: string}} headers
 * @param {Readonly<{mode: string, cookieName: string}>} policy
 * @returns {{token: string, via: 'cookie'|'bearer'} | null}
 */
export function extractSessionCredential(headers, policy) {
  if (!policy || typeof policy !== 'object') throw new SessionTransportPolicyError('缺少会话传输策略');
  if (policy.mode === SESSION_TRANSPORT_MODES.BEARER) {
    const token = parseBearerToken(headers?.authorizationHeader);
    return token ? { token, via: 'bearer' } : null;
  }
  const token = readCookie(headers?.cookieHeader, policy.cookieName);
  return token ? { token, via: 'cookie' } : null;
}

/**
 * 构造 Set-Cookie 响应头值（会话 Cookie 属性）。
 * @param {string} token
 * @param {Readonly<{cookieName: string, secure: boolean, sameSite: string, httpOnly: boolean}>} policy
 */
export function buildSessionCookieHeader(token, policy) {
  if (typeof token !== 'string' || !token) throw new SessionTransportPolicyError('会话令牌为空');
  const attrs = [`${policy.cookieName}=${encodeURIComponent(token)}`, 'HttpOnly', `SameSite=${policy.sameSite}`];
  if (policy.secure) attrs.push('Secure');
  return attrs.join('; ');
}

/**
 * 该传输是否需要 Origin/Referer 校验防 CSRF：
 * Cookie 会话（same-origin / cross-site）浏览器自动携带，状态变更请求须校验 Origin；
 * Bearer 令牌不被浏览器自动附加，不适用 Cookie CSRF 校验。
 */
export function requiresOriginCheck(policy) {
  return Boolean(policy) && policy.mode !== SESSION_TRANSPORT_MODES.BEARER;
}

/** 策略可读快照（供审计/健康检查，不含令牌）。 */
export function describeSessionTransportPolicy(policy) {
  return Object.freeze({
    mode: policy.mode,
    cookieName: policy.cookieName,
    secure: policy.secure,
    sameSite: policy.sameSite,
    httpOnly: policy.httpOnly,
    originCheckRequired: requiresOriginCheck(policy),
  });
}
