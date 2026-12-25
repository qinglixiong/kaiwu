/**
 * F05 对象存储与媒体层 · 预签名 URL（HMAC-SHA256 + 过期时间）
 * 权威来源：S3 presigned URL 模式（签名 URL 限时、限方法、限对象，服务端验签不依赖会话）。
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ObjectStoreError } from './errors.mjs';

const ALLOWED_METHODS = new Set(['GET', 'PUT']);
const MAX_EXPIRES_SEC = 7 * 24 * 60 * 60; // S3 SigV4 预签名上限 7 天

function assertSecret(secret) {
  if (typeof secret !== 'string' || secret.length === 0) {
    throw new ObjectStoreError('PRESIGN_SECRET_INVALID', '预签名 secret 必须是非空字符串');
  }
  return secret;
}

export function signPresigned({ secret, method, key, expiresAt }) {
  assertSecret(secret);
  if (!ALLOWED_METHODS.has(method)) throw new ObjectStoreError('PRESIGN_METHOD_INVALID', `预签名方法只支持 GET/PUT：${String(method)}`);
  if (typeof key !== 'string' || key.length === 0) throw new ObjectStoreError('OBJECT_KEY_INVALID', '预签名需要非空 key');
  if (!Number.isInteger(expiresAt) || expiresAt <= 0) throw new ObjectStoreError('PRESIGN_EXPIRY_INVALID', `expiresAt 必须是正整数秒：${String(expiresAt)}`);
  return createHmac('sha256', secret).update(`${method}\n${key}\n${expiresAt}`, 'utf8').digest('hex');
}

/**
 * 生成预签名 URL。
 * @param {{ baseUrl?: string, bucket?: string, secret: string, method?: 'GET'|'PUT', key: string, expiresInSec?: number, now?: () => number }} input
 */
export function createPresignedUrl({
  baseUrl = 'https://objects.local',
  bucket = 'default',
  secret,
  method = 'GET',
  key,
  expiresInSec = 900,
  now = Date.now,
} = {}) {
  assertSecret(secret);
  if (!ALLOWED_METHODS.has(method)) throw new ObjectStoreError('PRESIGN_METHOD_INVALID', `预签名方法只支持 GET/PUT：${String(method)}`);
  if (!Number.isInteger(expiresInSec) || expiresInSec < 1 || expiresInSec > MAX_EXPIRES_SEC) {
    throw new ObjectStoreError('PRESIGN_EXPIRY_INVALID', `expiresInSec 必须在 1..${MAX_EXPIRES_SEC} 之间：${String(expiresInSec)}`);
  }
  if (typeof bucket !== 'string' || bucket.length === 0) throw new ObjectStoreError('BUCKET_INVALID', 'bucket 必须是非空字符串');
  if (typeof now !== 'function') throw new ObjectStoreError('NOW_INVALID', 'now 必须是函数');
  const expiresAt = Math.floor(now() / 1000) + expiresInSec;
  const signature = signPresigned({ secret, method, key, expiresAt });
  const encodedKey = String(key).split('/').map(encodeURIComponent).join('/');
  const base = baseUrl.replace(/\/+$/, '');
  return `${base}/${encodeURIComponent(bucket)}/${encodedKey}?X-Kaiwu-Method=${method}&X-Kaiwu-Expires=${expiresAt}&X-Kaiwu-Signature=${signature}`;
}

/**
 * 校验预签名 URL。返回 { ok: true, bucket, key, method, expiresAt }；失败抛 ObjectStoreError。
 * @param {string|URL} url
 * @param {{ secret: string, method?: string, now?: () => number }} options
 */
export function verifyPresignedUrl(url, { secret, method, now = Date.now } = {}) {
  assertSecret(secret);
  if (typeof now !== 'function') throw new ObjectStoreError('NOW_INVALID', 'now 必须是函数');
  let parsed;
  try {
    parsed = url instanceof URL ? url : new URL(String(url));
  } catch {
    throw new ObjectStoreError('PRESIGN_URL_INVALID', '预签名 URL 无法解析');
  }
  const params = parsed.searchParams;
  const signedMethod = params.get('X-Kaiwu-Method');
  const expiresRaw = params.get('X-Kaiwu-Expires');
  const signature = params.get('X-Kaiwu-Signature');
  if (!signedMethod || !expiresRaw || !signature) {
    throw new ObjectStoreError('PRESIGN_URL_INVALID', '预签名 URL 缺少必要参数');
  }
  const expiresAt = Number(expiresRaw);
  if (!Number.isInteger(expiresAt) || expiresAt <= 0) throw new ObjectStoreError('PRESIGN_URL_INVALID', '预签名 URL 过期时间非法');
  const segments = parsed.pathname.split('/').filter((s) => s !== '');
  if (segments.length < 2) throw new ObjectStoreError('PRESIGN_URL_INVALID', '预签名 URL 缺少 bucket 或 key');
  const bucket = decodeURIComponent(segments[0]);
  const key = segments.slice(1).map(decodeURIComponent).join('/');
  if (method !== undefined && method !== signedMethod) {
    throw new ObjectStoreError('PRESIGN_SIGNATURE_INVALID', `预签名 URL 仅限 ${signedMethod}，收到 ${method}`);
  }
  const nowSec = Math.floor(now() / 1000);
  if (nowSec > expiresAt) throw new ObjectStoreError('PRESIGN_URL_EXPIRED', `预签名 URL 已于 ${expiresAt} 过期`);
  const expected = signPresigned({ secret, method: signedMethod, key, expiresAt });
  const a = Buffer.from(signature, 'hex');
  const b = Buffer.from(expected, 'hex');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new ObjectStoreError('PRESIGN_SIGNATURE_INVALID', '预签名 URL 签名不匹配');
  }
  return { ok: true, bucket, key, method: signedMethod, expiresAt };
}
