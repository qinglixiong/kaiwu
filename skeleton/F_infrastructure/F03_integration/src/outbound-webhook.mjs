/**
 * F03 集成层 · 出站 Webhook 安全客户端（S29）
 * 复用本层 Standard Webhooks 签名与幂等守卫；增加 SSRF 防护（私网/回环/链路本地拒绝、重定向逐跳复检）、
 * 重定向上限、超时与跨域重定向剥离敏感头；secret 只用于签名，绝不写入错误消息或日志。
 */
import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { IntegrationError } from './errors.mjs';
import { createIdempotencyGuard } from './idempotency.mjs';
import { signWebhook } from './webhook.mjs';

const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);

function isPrivateIPv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64/10
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
  if (a >= 224) return true; // multicast/reserved/broadcast
  return false;
}

function isPrivateIPv6(ip) {
  const normalized = ip.toLowerCase();
  if (normalized === '::1' || normalized === '::') return true;
  if (normalized.startsWith('::ffff:')) return isPrivateIPv4(normalized.slice(7));
  if (/^f[cd]/.test(normalized)) return true; // fc00::/7 unique local
  if (/^fe[89ab]/.test(normalized)) return true; // fe80::/10 link local
  if (normalized.startsWith('ff')) return true; // multicast
  return false;
}

export function isPrivateAddress(address) {
  if (typeof address !== 'string') return true;
  const version = isIP(address);
  if (version === 4) return isPrivateIPv4(address);
  if (version === 6) return isPrivateIPv6(address);
  return true;
}

export function assertSafeOutboundUrl(rawUrl, { allowPrivateNetwork = false } = {}) {
  let url;
  try { url = new URL(String(rawUrl)); } catch { throw new IntegrationError('WEBHOOK_URL_INVALID', 'Webhook 地址不是合法 URL'); }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new IntegrationError('WEBHOOK_URL_INVALID', 'Webhook 只支持 http/https');
  if (url.username || url.password) throw new IntegrationError('WEBHOOK_URL_INVALID', 'Webhook 地址不能内嵌凭据');
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) throw new IntegrationError('WEBHOOK_URL_INVALID', 'Webhook 地址缺少主机名');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal')) {
    throw new IntegrationError('WEBHOOK_SSRF_BLOCKED', 'Webhook 目标为私网/本地地址');
  }
  if (!allowPrivateNetwork && isIP(host) && isPrivateAddress(host)) {
    throw new IntegrationError('WEBHOOK_SSRF_BLOCKED', 'Webhook 目标为私网/本地地址');
  }
  return url;
}

async function assertHostResolvesPublic(url, { allowPrivateNetwork, lookup }) {
  if (allowPrivateNetwork) return;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host)) {
    if (isPrivateAddress(host)) throw new IntegrationError('WEBHOOK_SSRF_BLOCKED', 'Webhook 目标为私网/本地地址');
    return;
  }
  let records;
  try {
    records = await lookup(host, { all: true });
  } catch {
    throw new IntegrationError('WEBHOOK_DNS_FAILED', 'Webhook 主机解析失败');
  }
  const list = Array.isArray(records) ? records : [{ address: records?.address }];
  if (list.length === 0 || list.some((r) => isPrivateAddress(r?.address))) {
    throw new IntegrationError('WEBHOOK_SSRF_BLOCKED', 'Webhook 域名解析到私网/本地地址');
  }
}

function safeHeaders(headers) {
  const out = {};
  if (!headers || typeof headers !== 'object') return out;
  for (const [k, v] of Object.entries(headers)) {
    if (typeof k !== 'string' || typeof v !== 'string') continue;
    if (['host', 'content-length', 'webhook-id', 'webhook-timestamp', 'webhook-signature', 'authorization', 'cookie'].includes(k.toLowerCase())) continue;
    if (v.includes('\r') || v.includes('\n')) throw new IntegrationError('INVALID_ARGUMENT', 'Webhook 头不能包含换行');
    out[k] = v;
  }
  return out;
}

/**
 * @param {{
 *   fetchImpl?: Function,
 *   lookup?: Function,
 *   now?: () => number,
 *   timeoutMs?: number,
 *   maxRedirects?: number,
 *   allowPrivateNetwork?: boolean,
 *   idempotency?: object,
 * }} config
 */
async function runWebhookAttempt({ fetchImpl, lookup, now, timeoutMs, maxRedirects, allowPrivateNetwork, target, body, webhookId, headers, secret }) {
  let current = target;
  let method = 'POST';
  let bodyToSend = body;
  let redirects = 0;
  let previousOrigin = target.origin;
  let extraHeaders = safeHeaders(headers);
  for (;;) {
    await assertHostResolvesPublic(current, { allowPrivateNetwork, lookup });
    const timestamp = Math.floor(now() / 1000);
    const signature = signWebhook({ id: webhookId, timestamp, payload: bodyToSend, secret });
    const requestHeaders = {
      'content-type': 'application/json',
      ...extraHeaders,
      'webhook-id': webhookId,
      'webhook-timestamp': String(timestamp),
      'webhook-signature': signature,
    };
    if (current.origin !== previousOrigin) delete requestHeaders.authorization;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetchImpl(current.toString(), {
        method,
        headers: requestHeaders,
        ...(method === 'GET' ? {} : { body: bodyToSend }),
        redirect: 'manual',
        signal: controller.signal,
      });
    } catch (error) {
      if (error?.name === 'AbortError' || controller.signal.aborted) {
        throw new IntegrationError('WEBHOOK_TIMEOUT', `Webhook 请求超时（${timeoutMs}ms）`, { retryable: true });
      }
      throw new IntegrationError('WEBHOOK_NETWORK_ERROR', 'Webhook 网络请求失败', { retryable: true });
    } finally {
      clearTimeout(timer);
    }
    if (REDIRECT_STATUS.has(response.status)) {
      if (redirects >= maxRedirects) throw new IntegrationError('WEBHOOK_REDIRECT_LIMIT', `Webhook 重定向超过上限 ${maxRedirects}`);
      const location = response.headers?.get?.('location');
      if (!location) throw new IntegrationError('WEBHOOK_REDIRECT_INVALID', 'Webhook 重定向缺少 Location');
      let next;
      try { next = new URL(location, current); } catch { throw new IntegrationError('WEBHOOK_REDIRECT_INVALID', 'Webhook 重定向地址非法'); }
      next = assertSafeOutboundUrl(next.toString(), { allowPrivateNetwork });
      await assertHostResolvesPublic(next, { allowPrivateNetwork, lookup });
      if (response.status === 303 || ((response.status === 301 || response.status === 302) && method === 'POST')) {
        method = 'GET';
        bodyToSend = '';
      }
      redirects += 1;
      previousOrigin = current.origin;
      current = next;
      continue;
    }
    if (response.status < 200 || response.status >= 300) {
      const retryable = response.status === 429 || response.status >= 500;
      throw new IntegrationError('WEBHOOK_DELIVERY_FAILED', `Webhook 返回非 2xx：${response.status}`, { retryable, details: { status: response.status } });
    }
    return { status: response.status, redirects, id: webhookId, timestamp, url: current.toString() };
  }
}

export function createOutboundWebhookClient(config = {}) {
  const {
    fetchImpl = globalThis.fetch,
    lookup = (host, opts) => dnsLookup(host, opts),
    now = Date.now,
    timeoutMs = 5000,
    maxRedirects = 2,
    allowPrivateNetwork = false,
    idempotency,
  } = config;
  if (typeof fetchImpl !== 'function') throw new IntegrationError('INVALID_ARGUMENT', '出站 Webhook 需要 fetchImpl');
  if (typeof lookup !== 'function') throw new IntegrationError('INVALID_ARGUMENT', 'lookup 必须是函数');
  if (typeof now !== 'function') throw new IntegrationError('INVALID_ARGUMENT', 'now 必须是函数');
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new IntegrationError('INVALID_ARGUMENT', 'timeoutMs 必须是正数');
  if (!Number.isInteger(maxRedirects) || maxRedirects < 0 || maxRedirects > 10) throw new IntegrationError('INVALID_ARGUMENT', 'maxRedirects 必须是 0..10 整数');
  const guard = idempotency ?? createIdempotencyGuard({ now });

  async function execute({ url, payload, secret, id, headers = {}, idempotencyKey } = {}) {
    if (typeof secret !== 'string' || !secret) throw new IntegrationError('INVALID_ARGUMENT', 'Webhook 需要签名 secret');
    const target = assertSafeOutboundUrl(url, { allowPrivateNetwork });
    const body = typeof payload === 'string' ? payload : JSON.stringify(payload ?? {});
    const webhookId = typeof id === 'string' && id ? id : `wh_${now().toString(36)}`;

    const runOnce = () => runWebhookAttempt({ fetchImpl, lookup, now, timeoutMs, maxRedirects, allowPrivateNetwork, target, body, webhookId, headers, secret });

    if (idempotencyKey !== undefined) {
      if (typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) throw new IntegrationError('INVALID_ARGUMENT', 'idempotencyKey 必须是非空字符串');
      const outcome = await guard.run(`webhook:${idempotencyKey}`, { url, payload }, runOnce);
      return { ...outcome.result, replayed: outcome.replayed };
    }
    return { ...(await runOnce()), replayed: false };
  }

  return Object.freeze({ send: execute });
}
