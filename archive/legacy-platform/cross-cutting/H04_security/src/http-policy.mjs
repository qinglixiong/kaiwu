/**
 * H04 安全 · HTTP 安全头与 CORS / Origin 策略（纯函数，零框架、零 IO）。
 *
 * 对标：OWASP Secure Headers Project / CORS W3C / Fetch 规范；最小可用口径：
 *   - 安全头：X-Content-Type-Options / X-Frame-Options / Referrer-Policy / CSP；
 *     HSTS 仅在 Secure 上下文下发（避免 HTTP 站点被强制升级）。
 *   - CORS：白名单精确匹配；启用凭证时 ACAO 不得用通配符 `*`，必须回显具体来源；
 *     未匹配来源不输出 CORS 头（浏览器侧拒绝跨域），fail-closed。
 *   - Origin 校验：只接受 http/https 来源；缺省/非 HTTP 来源拒绝。
 *
 * 本模块只产出策略与响应头值；实际接线（中间件/入口）由 host 装配层完成。
 */

/** 非法 HTTP 安全策略（配置/校验阶段拒绝）。 */
export class HttpPolicyError extends Error {
  constructor(message) {
    super(message);
    this.name = 'HttpPolicyError';
  }
}

const FRAME_OPTIONS = Object.freeze(['DENY', 'SAMEORIGIN']);

/** 校验来源字符串是 http/https URL，且不带用户名/密码；返回归一来源或 null。 */
export function normalizeOrigin(origin) {
  if (typeof origin !== 'string' || !origin.trim()) return null;
  let url;
  try {
    url = new URL(origin.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  if (!url.hostname) return null;
  return `${url.protocol}//${url.host}`;
}

/**
 * 构造安全响应头。
 * @param {{secure?: boolean, frameOptions?: 'DENY'|'SAMEORIGIN', cspDirectives?: string[], referrerPolicy?: string}} [options]
 */
export function buildSecurityHeaders(options = {}) {
  const frameOptions = options.frameOptions || 'DENY';
  if (!FRAME_OPTIONS.includes(frameOptions)) throw new HttpPolicyError(`非法 X-Frame-Options：${String(frameOptions)}`);
  const cspDirectives = options.cspDirectives && options.cspDirectives.length
    ? options.cspDirectives.join('; ')
    : "default-src 'self'";
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': frameOptions,
    'Referrer-Policy': options.referrerPolicy || 'no-referrer',
    'Content-Security-Policy': cspDirectives,
  };
  if (options.secure === true) {
    headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  }
  return Object.freeze(headers);
}

/**
 * CORS 策略（登记阶段校验）。
 * @param {{allowedOrigins?: string[], allowCredentials?: boolean, allowedMethods?: string[],
 *   allowedHeaders?: string[], exposeHeaders?: string[], maxAge?: number}} [options]
 */
export function createCorsPolicy(options = {}) {
  const rawOrigins = options.allowedOrigins || [];
  const origins = rawOrigins.map((o) => {
    const normalized = o === '*' ? '*' : normalizeOrigin(o);
    if (!normalized) throw new HttpPolicyError(`CORS 来源非法：${String(o)}`);
    return normalized;
  });
  const allowCredentials = options.allowCredentials === true;
  if (allowCredentials && origins.includes('*')) {
    throw new HttpPolicyError('启用凭证（allowCredentials）时 Access-Control-Allow-Origin 不得使用通配符 *');
  }
  const allowedMethods = (options.allowedMethods && options.allowedMethods.length
    ? options.allowedMethods
    : ['GET', 'HEAD', 'POST']).map((m) => String(m).toUpperCase());
  const maxAge = Number.isFinite(options.maxAge) ? options.maxAge : 600;
  return Object.freeze({
    origins,
    allowCredentials,
    allowedMethods: Object.freeze(allowedMethods),
    allowedHeaders: Object.freeze(options.allowedHeaders || []),
    exposeHeaders: Object.freeze(options.exposeHeaders || []),
    maxAge,
  });
}

/** 来源是否在 CORS 白名单内（缺省/非 HTTP 来源一律 false）。 */
export function checkOrigin(origin, policy) {
  if (!policy || typeof policy !== 'object') throw new HttpPolicyError('缺少 CORS 策略');
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  if (policy.origins.includes('*')) return true;
  return policy.origins.includes(normalized);
}

/**
 * 按匹配结果构造 CORS 响应头；未匹配返回 null（不输出任何 CORS 头，浏览器拒绝跨域）。
 * @param {string} origin
 * @param {Readonly<ReturnType<typeof createCorsPolicy>>} policy
 * @returns {Readonly<Record<string, string>> | null}
 */
export function buildCorsHeaders(origin, policy) {
  if (!checkOrigin(origin, policy)) return null;
  const normalized = normalizeOrigin(origin);
  const allowOrigin = policy.origins.includes('*') && !policy.allowCredentials ? '*' : normalized;
  const headers = {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Credentials': policy.allowCredentials ? 'true' : 'false',
    'Access-Control-Allow-Methods': policy.allowedMethods.join(', '),
    'Access-Control-Max-Age': String(policy.maxAge),
  };
  if (policy.allowedHeaders.length) headers['Access-Control-Allow-Headers'] = policy.allowedHeaders.join(', ');
  if (policy.exposeHeaders.length) headers['Access-Control-Expose-Headers'] = policy.exposeHeaders.join(', ');
  return Object.freeze(headers);
}

/**
 * Origin 显式校验（状态变更请求防 CSRF / 跨域误用）。
 * @param {{origin?: string, allowedOrigins: string[], allowCredentials?: boolean}} input
 * @returns {boolean} 合法来源 true；否则 false（调用方拒绝请求）。
 */
export function validateOrigin({ origin, allowedOrigins, allowCredentials = false } = {}) {
  const policy = createCorsPolicy({ allowedOrigins, allowCredentials });
  return checkOrigin(origin, policy);
}
