/**
 * F05 对象存储与媒体层 · S3 兼容 HTTP 适配器（最小 Put/Get/presign，零第三方依赖）
 * 接缝与 memory/fs 对齐：put/get/head/delete + 预签名 URL；HTTP 传输经 fetchImpl 注入可替换。
 * 权威来源：Amazon S3 REST API（PUT Object / GET Object；路径风格 `/{bucket}/{key}`；
 *           元数据头 `x-amz-meta-<key>`；ETag 响应头）。
 * 边界：本最小实现不内置 SigV4 签名（凭据由装配根注入、留存待接 SigV4 演进）；
 *       预签名 URL 复用平台 HMAC 方案（与 memory/fs 一致），换真实 SigV4 属演进项。
 */
import { createHash } from 'node:crypto';
import { ObjectStoreError } from './errors.mjs';
import { createPresignedUrl, verifyPresignedUrl } from './presign.mjs';
import { assertKey, toBuffer, assertContentType, assertMetadata, assertBucket, assertNow, assertPresignSecret, assertMaxBytesConfig, assertBodySize } from './validation.mjs';

const META_PREFIX = 'x-amz-meta-';

function sha256Hex(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function encodeKeySegments(key) {
  return key.split('/').map(encodeURIComponent).join('/');
}

function readHeaders(headers) {
  const out = {};
  if (!headers) return out;
  if (typeof headers.forEach === 'function') {
    headers.forEach((value, name) => { out[name] = value; });
  } else if (typeof headers[Symbol.iterator] === 'function') {
    for (const [name, value] of headers) out[name] = value;
  } else {
    Object.assign(out, headers);
  }
  return out;
}

function normalizeMetadata(headers) {
  const metadata = {};
  for (const [name, value] of Object.entries(headers ?? {})) {
    if (name.toLowerCase().startsWith(META_PREFIX)) {
      metadata[name.slice(META_PREFIX.length)] = value;
    }
  }
  return metadata;
}

function metadataToHeaders(metadata) {
  const headers = {};
  for (const [k, v] of Object.entries(metadata ?? {})) {
    if (typeof k !== 'string' || k === '' || /[\r\n]/.test(k)) continue;
    headers[`${META_PREFIX}${k.toLowerCase()}`] = String(v);
  }
  return headers;
}

function objectUrl(cfg, key) {
  return `${cfg.base}/${encodeURIComponent(cfg.bucket)}/${encodeKeySegments(key)}`;
}

function requireSecret(cfg) {
  if (!cfg.secret) throw new ObjectStoreError('PRESIGN_SECRET_INVALID', '未配置 presignSecret/secretAccessKey，无法生成/校验预签名 URL');
  return cfg.secret;
}

async function assertResponse(response) {
  if (!response || !Number.isInteger(response.status)) {
    throw new ObjectStoreError('REMOTE_STATUS_INVALID', 'S3 响应缺少状态码');
  }
  if (response.status < 200 || response.status >= 300) {
    throw new ObjectStoreError('REMOTE_STATUS', `S3 返回 HTTP ${response.status}`, { status: response.status });
  }
}

async function readBody(response) {
  if (!response || typeof response.arrayBuffer !== 'function') {
    throw new ObjectStoreError('REMOTE_RESPONSE_INVALID', '远端响应缺少 arrayBuffer');
  }
  return Buffer.from(await response.arrayBuffer());
}

async function putImpl(cfg, key, body, { contentType = 'application/octet-stream', metadata = {} } = {}) {
  assertKey(key);
  const buf = toBuffer(body);
  assertBodySize(buf, cfg.maxBytes);
  assertContentType(contentType);
  assertMetadata(metadata);
  let response;
  try {
    response = await cfg.fetchImpl(objectUrl(cfg, key), {
      method: 'PUT',
      headers: { 'Content-Type': contentType, ...metadataToHeaders(metadata) },
      body: buf,
    });
  } catch (err) {
    throw new ObjectStoreError('REMOTE_ERROR', `S3 请求失败：${err?.message ?? String(err)}`, { cause: err });
  }
  await assertResponse(response);
  return {
    key,
    size: buf.length,
    etag: sha256Hex(buf),
    contentType,
    metadata: structuredClone(metadata),
    lastModified: cfg.now(),
  };
}

async function getImpl(cfg, key) {
  assertKey(key);
  let response;
  try {
    response = await cfg.fetchImpl(objectUrl(cfg, key), { method: 'GET' });
  } catch (err) {
    throw new ObjectStoreError('REMOTE_ERROR', `S3 请求失败：${err?.message ?? String(err)}`, { cause: err });
  }
  if (!response || !Number.isInteger(response.status)) throw new ObjectStoreError('REMOTE_STATUS_INVALID', 'S3 响应缺少状态码');
  if (response.status === 404) return null;
  await assertResponse(response);
  const body = await readBody(response);
  const headers = readHeaders(response.headers);
  const metadata = normalizeMetadata(headers);
  const contentType = response.headers?.get?.('content-type') ?? headers['content-type'] ?? 'application/octet-stream';
  return {
    key,
    size: body.length,
    etag: sha256Hex(body),
    contentType,
    metadata,
    lastModified: cfg.now(),
    body,
  };
}

async function headImpl(cfg, key) {
  const got = await getImpl(cfg, key);
  if (!got) return null;
  const { body, ...meta } = got;
  return meta;
}

async function removeImpl(cfg, key) {
  assertKey(key);
  let response;
  try {
    response = await cfg.fetchImpl(objectUrl(cfg, key), { method: 'DELETE' });
  } catch (err) {
    throw new ObjectStoreError('REMOTE_ERROR', `S3 请求失败：${err?.message ?? String(err)}`, { cause: err });
  }
  if (!response || !Number.isInteger(response.status)) throw new ObjectStoreError('REMOTE_STATUS_INVALID', 'S3 响应缺少状态码');
  if (response.status === 404) return false;
  await assertResponse(response);
  return true;
}

function resolveConfig({
  endpoint,
  bucket,
  accessKeyId,
  secretAccessKey,
  fetchImpl = globalThis.fetch,
  now = Date.now,
  presignSecret,
  maxBytes,
} = {}) {
  if (typeof endpoint !== 'string' || !/^https:\/\//.test(endpoint)) {
    throw new ObjectStoreError('ENDPOINT_INVALID', `endpoint 必须是 https 地址：${String(endpoint)}`);
  }
  assertBucket(bucket);
  assertNow(now);
  if (typeof fetchImpl !== 'function') throw new ObjectStoreError('FETCH_INVALID', 'fetchImpl 必须是函数');
  if (accessKeyId !== undefined && (typeof accessKeyId !== 'string' || accessKeyId.trim() === '')) {
    throw new ObjectStoreError('CREDENTIAL_INVALID', 'accessKeyId 必须是非空字符串');
  }
  if (secretAccessKey !== undefined && (typeof secretAccessKey !== 'string' || secretAccessKey.trim() === '')) {
    throw new ObjectStoreError('CREDENTIAL_INVALID', 'secretAccessKey 必须是非空字符串');
  }
  const secret = assertPresignSecret(presignSecret ?? secretAccessKey);
  const limit = assertMaxBytesConfig(maxBytes);
  return {
    base: endpoint.replace(/\/+$/, ''),
    bucket,
    accessKeyId,
    secretAccessKey,
    fetchImpl,
    now,
    secret,
    maxBytes: limit,
  };
}

/**
 * @param {{
 *   endpoint: string, bucket: string, accessKeyId?: string, secretAccessKey?: string,
 *   fetchImpl?: Function, now?: () => number, presignSecret?: string,
 * }} config
 */
export function createS3ObjectStore(config) {
  const cfg = resolveConfig(config);
  return Object.freeze({
    bucket: cfg.bucket,
    endpoint: cfg.base,
    put: (k, b, o) => putImpl(cfg, k, b, o),
    get: (k) => getImpl(cfg, k),
    head: (k) => headImpl(cfg, k),
    delete: (k) => removeImpl(cfg, k),
    presign: ({ method = 'GET', key, expiresInSec = 900 } = {}) => createPresignedUrl({
      secret: requireSecret(cfg), method, key, expiresInSec, now: cfg.now, bucket: cfg.bucket,
    }),
    verifyPresigned: (url, { method } = {}) => verifyPresignedUrl(url, { secret: requireSecret(cfg), method, now: cfg.now }),
  });
}
