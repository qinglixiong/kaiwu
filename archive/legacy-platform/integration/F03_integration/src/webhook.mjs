/**
 * F03 集成层 · Webhook 签名与验签（Standard Webhooks 方案）
 * 权威来源：Standard Webhooks 规范（webhook-id / webhook-timestamp / webhook-signature；
 *           signature = base64(HMAC-SHA256(secret, `${id}.${timestamp}.${payload}`))，多签名空格分隔，v1, 前缀）
 * 以及 Stripe thin-event idempotency（按 webhook id 去重）。
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { IntegrationError } from './errors.mjs';

const DEFAULT_TOLERANCE_SEC = 300;

function requireNonEmptyString(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new IntegrationError('WEBHOOK_SECRET_INVALID', `${field} 必须是非空字符串`);
  }
  return value;
}

function payloadToString(payload) {
  if (typeof payload === 'string') return payload;
  if (Buffer.isBuffer(payload)) return payload.toString('utf8');
  if (payload instanceof Uint8Array) return Buffer.from(payload).toString('utf8');
  throw new IntegrationError('INVALID_ARGUMENT', 'payload 必须是字符串或字节');
}

function computeSignature(secret, id, timestamp, payload) {
  return createHmac('sha256', secret).update(`${id}.${timestamp}.${payload}`, 'utf8').digest('base64');
}

function safeEqualBase64(a, b) {
  let ba;
  let bb;
  try {
    ba = Buffer.from(a, 'base64');
    bb = Buffer.from(b, 'base64');
  } catch {
    return false;
  }
  if (ba.length === 0 || ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/**
 * 生成签名头值（形如 "v1,<base64>"）。timestamp 为秒级 Unix 时间戳（整数）。
 */
export function signWebhook({ id, timestamp, payload, secret }) {
  requireNonEmptyString(id, 'webhook id');
  requireNonEmptyString(secret, 'secret');
  if (!Number.isInteger(timestamp) || timestamp < 0) throw new IntegrationError('INVALID_ARGUMENT', `timestamp 必须是秒级非负整数：${String(timestamp)}`);
  const body = payloadToString(payload);
  return `v1,${computeSignature(secret, id, timestamp, body)}`;
}

/**
 * 校验签名与时间窗。
 * @param {{ id: string, timestamp: string|number, payload: string|Uint8Array, signature: string, secret: string, toleranceSec?: number, now?: () => number }} input
 * @returns {{ id: string, timestamp: number, payload: string }}
 */
export function verifyWebhook({
  id,
  timestamp,
  payload,
  signature,
  secret,
  toleranceSec = DEFAULT_TOLERANCE_SEC,
  now = Date.now,
}) {
  if (typeof id !== 'string' || id.trim() === '') throw new IntegrationError('WEBHOOK_REQUIRED_HEADERS', '缺少 webhook-id');
  if (timestamp === undefined || timestamp === null || String(timestamp).trim() === '') {
    throw new IntegrationError('WEBHOOK_REQUIRED_HEADERS', '缺少 webhook-timestamp');
  }
  if (typeof signature !== 'string' || signature.trim() === '') throw new IntegrationError('WEBHOOK_REQUIRED_HEADERS', '缺少 webhook-signature');
  requireNonEmptyString(secret, 'secret');
  if (!(toleranceSec >= 0)) throw new IntegrationError('INVALID_ARGUMENT', `toleranceSec 必须是非负数：${String(toleranceSec)}`);
  const ts = Number(timestamp);
  if (!Number.isInteger(ts) || ts < 0) throw new IntegrationError('WEBHOOK_REQUIRED_HEADERS', `webhook-timestamp 不是整数：${String(timestamp)}`);
  const nowSec = Math.floor(now() / 1000);
  if (Math.abs(nowSec - ts) > toleranceSec) {
    throw new IntegrationError('WEBHOOK_TIMESTAMP_OUT_OF_TOLERANCE', `时间戳 ${ts} 超出容忍窗口 ±${toleranceSec}s（当前 ${nowSec}）`);
  }
  const body = payloadToString(payload);
  const expected = computeSignature(secret, id, String(timestamp), body);
  const candidates = signature.trim().split(/\s+/).filter(Boolean);
  let matched = false;
  for (const candidate of candidates) {
    const comma = candidate.indexOf(',');
    if (comma <= 0) continue;
    const version = candidate.slice(0, comma);
    const sig = candidate.slice(comma + 1);
    if (version !== 'v1') continue;
    if (safeEqualBase64(sig, expected)) {
      matched = true;
      break;
    }
  }
  if (!matched) throw new IntegrationError('WEBHOOK_SIGNATURE_INVALID', 'webhook 签名不匹配');
  return { id, timestamp: ts, payload: body };
}

/** 内存去重存储（webhook id 已处理集合），接口 { has, mark }。 */
export function createMemorySeenStore() {
  const set = new Set();
  return Object.freeze({
    async has(key) { return set.has(key); },
    async mark(key) { set.add(key); },
  });
}

/**
 * Webhook 接收器：验签 → 按 webhook id 去重 → 调 handler。
 * handler 成功后才标记已处理（失败可重投）。
 */
export function createWebhookReceiver({ secret, toleranceSec = DEFAULT_TOLERANCE_SEC, now = Date.now, seenStore, handler } = {}) {
  requireNonEmptyString(secret, 'secret');
  if (typeof handler !== 'function') throw new IntegrationError('INVALID_ARGUMENT', 'Webhook 接收器需要 handler 函数');
  const seen = seenStore ?? createMemorySeenStore();

  /**
   * @param {{ headers: Record<string,string>, payload: string|Uint8Array, now?: () => number }} request  headers 需含 webhook-id/webhook-timestamp/webhook-signature（大小写不敏感）
   */
  async function receive({ headers, payload, now: nowFn } = {}) {
    if (!headers || typeof headers !== 'object') throw new IntegrationError('WEBHOOK_REQUIRED_HEADERS', '缺少请求头');
    const lower = {};
    for (const [k, v] of Object.entries(headers)) lower[k.toLowerCase()] = v;
    const verified = verifyWebhook({
      id: lower['webhook-id'],
      timestamp: lower['webhook-timestamp'],
      payload,
      signature: lower['webhook-signature'],
      secret,
      toleranceSec,
      now: nowFn ?? now,
    });
    if (await seen.has(verified.id)) return { status: 'duplicate', id: verified.id };
    const result = await handler(verified);
    await seen.mark(verified.id);
    return { status: 'processed', id: verified.id, result };
  }

  return Object.freeze({ receive });
}
