/**
 * 请求来源推导（通用 Web 能力，不属于任何项目）：
 * 邮件里的链接不能用写死的站点地址，也不该信任任意域名——从当次请求的头部推导出可用的 origin：
 *   1. 浏览器 Origin 头（跨站不可伪造，POST 请求浏览器都会带）；
 *   2. 可信反代写入的 X-Forwarded-Proto + X-Forwarded-Host；
 *   3. 当前请求 Host（+ X-Forwarded-Proto；本机缺省 http，其余主机缺省 https）。
 * 只接受 http/https 协议与合法主机名/端口；拿不到或不合法返回 undefined（调用方决定拒绝还是回落）。
 */
function readHeader(headers, name) {
    if (typeof headers.get === 'function')
        return (headers.get(name) ?? '').trim();
    const rec = headers;
    const key = Object.keys(rec).find((k) => k.toLowerCase() === name);
    const v = key ? rec[key] : undefined;
    return (Array.isArray(v) ? v[0] ?? '' : v ?? '').trim();
}
const HOST_RE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*|\[[0-9a-f:]+\])(?::\d{1,5})?$/i;
function originFrom(proto, host) {
    const p = proto.toLowerCase();
    if (p !== 'http' && p !== 'https')
        return undefined;
    const h = host.trim();
    if (!h || h.length > 255 || !HOST_RE.test(h))
        return undefined;
    return `${p}://${h}`;
}
function originFromUrl(raw) {
    if (!raw)
        return undefined;
    try {
        const u = new URL(raw);
        if (u.protocol !== 'http:' && u.protocol !== 'https:')
            return undefined;
        if (u.username || u.password)
            return undefined;
        return originFrom(u.protocol.slice(0, -1), u.host);
    }
    catch {
        return undefined;
    }
}
/** 本服务自身的来源（不看 Origin 头，只看反代/Host 推导出的地址）。 */
export function hostOrigin(headers) {
    const xfHost = readHeader(headers, 'x-forwarded-host').split(',')[0]?.trim() ?? '';
    const xfProto = readHeader(headers, 'x-forwarded-proto').split(',')[0]?.trim() ?? '';
    if (xfHost)
        return originFrom(xfProto || 'https', xfHost);
    const host = readHeader(headers, 'host').split(',')[0]?.trim() ?? '';
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
    if (host)
        return originFrom(xfProto || (local ? 'http' : 'https'), host);
    return undefined;
}
export function deriveRequestOrigin(headers) {
    const origin = readHeader(headers, 'origin');
    if (origin)
        return origin === 'null' ? undefined : originFromUrl(origin);
    return hostOrigin(headers);
}
/**
 * 跨站请求判定（CSRF 兜底）：浏览器对跨站写请求一定会带 Origin，
 * 带了 Origin 且与本服务推导来源不一致 → 返回该 Origin 供调用方拒绝。
 * 没带 Origin（curl/服务端调用/同站表单的旧浏览器）→ 返回 undefined，由 SameSite 与会话策略兜底。
 */
export function crossOrigin(headers) {
    const raw = readHeader(headers, 'origin');
    if (!raw)
        return undefined;
    if (raw === 'null')
        return 'null';
    const declared = originFromUrl(raw);
    if (!declared)
        return raw.slice(0, 200);
    const own = hostOrigin(headers);
    if (!own)
        return undefined;
    return declared.toLowerCase() === own.toLowerCase() ? undefined : declared;
}
