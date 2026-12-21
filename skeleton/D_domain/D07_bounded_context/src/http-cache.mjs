/** 通用 HTTP 条件请求工具：纯函数、零 IO，供各部署目标落地 ETag / 304。 */
/** 稳定弱 ETag（长度 + 双哈希），不依赖 node:crypto，云函数与 Node 都可用。 */
export function makeEtag(body) {
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < body.length; i += 1) {
        const c = body.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
        h2 = Math.imul(h2 + c, 0x85ebca6b) >>> 0;
        h2 ^= h2 >>> 13;
    }
    return `W/"${body.length.toString(36)}-${h1.toString(16)}${(h2 >>> 0).toString(16)}"`;
}
/** 解析 If-None-Match（支持多个值、弱比较与 *）。 */
export function etagMatches(ifNoneMatch, etag) {
    if (!ifNoneMatch)
        return false;
    const target = etag.replace(/^W\//, '');
    return ifNoneMatch.split(',').some((raw) => {
        const tag = raw.trim();
        return tag === '*' || tag.replace(/^W\//, '') === target;
    });
}
