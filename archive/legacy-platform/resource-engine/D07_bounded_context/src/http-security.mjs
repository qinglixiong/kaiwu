/** HTTP 安全响应头基线：所有部署目标共用，不掺任何项目或业务。 */
/**
 * 内容安全策略：默认同源，脚本/样式/字体/图片按同一份清单显式开口。
 * - style-src 允许 inline：框架按数据驱动写行内样式属性；
 * - img-src 允许 data:/blob:：图标与画布导出；
 * - 其余一律 'self'：外链脚本、外链表单提交、被嵌入 iframe 都拿不到。
 */
export const HTTP_CSP = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "frame-ancestors 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "object-src 'none'",
].join('; ');
export const HTTP_SECURITY_HEADERS = {
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'SAMEORIGIN',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    'content-security-policy': HTTP_CSP,
};
/** HSTS 只在 https 部署下发，避免开发环境把 localhost 钉死成 https。 */
export const HTTP_HSTS = 'max-age=15552000; includeSubDomains';
/** 按部署协议取安全头集合：安全头是基线，HSTS 是"仅在 https 生效"的增量。 */
export function securityHeaders(secure) {
    return secure ? { ...HTTP_SECURITY_HEADERS, 'strict-transport-security': HTTP_HSTS } : { ...HTTP_SECURITY_HEADERS };
}
/** 通用 JSON 请求体上限（字节）：防止超大请求体把进程内存打满。 */
export const HTTP_MAX_JSON_BYTES = 1024 * 1024;
