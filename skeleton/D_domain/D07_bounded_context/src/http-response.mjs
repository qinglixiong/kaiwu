import { makeEtag, etagMatches } from './http-cache.mjs';
import { HTTP_SECURITY_HEADERS } from './http-security.mjs';
import { REQUEST_ID_HEADER, resolveRequestId } from '#h01';
function headerValue(headers, name) {
    if (!headers)
        return undefined;
    const target = name.toLowerCase();
    for (const [key, value] of Object.entries(headers)) {
        if (key.toLowerCase() === target)
            return value;
    }
    return undefined;
}
export function planApiResponse(input) {
    const { result, method, requestHeaders } = input;
    const headers = {
        ...HTTP_SECURITY_HEADERS,
        [REQUEST_ID_HEADER]: resolveRequestId(headerValue(requestHeaders, REQUEST_ID_HEADER)),
    };
    for (const [name, value] of Object.entries(result.headers ?? {})) {
        headers[name.toLowerCase()] = value;
    }
    const cacheControl = headers['cache-control'] ?? input.defaultCacheControl ?? 'no-store';
    headers['cache-control'] = cacheControl;
    const bodyText = result.text ? String(result.body) : JSON.stringify(result.body);
    const isRead = method.toUpperCase() === 'GET' || method.toUpperCase() === 'HEAD';
    let notModified = false;
    if (isRead && (cacheControl.includes('public') || cacheControl.includes('max-age'))) {
        const etag = makeEtag(bodyText);
        headers.etag = etag;
        if (etagMatches(headerValue(requestHeaders, 'if-none-match'), etag))
            notModified = true;
    }
    return {
        status: Math.trunc(result.status),
        headers,
        bodyText,
        notModified,
        cookies: result.cookies ?? [],
    };
}
