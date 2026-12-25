/**
 * F05 对象存储与媒体层 · 本地目录文件系统适配器（可替换 S3/OSS 适配器的文件系统参考实现）
 * 接缝与 memory-store 对齐：put/get/head/delete + 预签名 URL；body 接受字符串/Buffer/Uint8Array。
 * 布局：`<root>/<key>` 存 body，`<root>/<key>.meta.json` 存元数据（size/etag/contentType/metadata/lastModified）。
 * 权威来源：POSIX 文件系统目录布局；对象键规则与 memory-store 一致（validation.mjs）。
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ObjectStoreError } from './errors.mjs';
import { createPresignedUrl, verifyPresignedUrl } from './presign.mjs';
import { assertKey, toBuffer, assertContentType, assertMetadata, assertBucket, assertNow, assertPresignSecret, assertMaxBytesConfig, assertBodySize } from './validation.mjs';

function sha256Hex(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function metaPathOf(bodyFile) {
  return `${bodyFile}.meta.json`;
}

function bodyPath(rootDir, key) {
  return path.join(rootDir, ...key.split('/'));
}

async function exists(file) {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

async function ensureParent(file) {
  await fs.mkdir(path.dirname(file), { recursive: true });
}

async function readSidecar(file) {
  const sidecar = metaPathOf(file);
  if (!(await exists(sidecar))) return null;
  const raw = await fs.readFile(sidecar, 'utf8');
  try {
    return JSON.parse(raw);
  } catch {
    throw new ObjectStoreError('STORE_CORRUPT', `元数据文件损坏：${file}`);
  }
}

function requireSecret(cfg) {
  if (!cfg.presignSecret) throw new ObjectStoreError('PRESIGN_SECRET_INVALID', '未配置 presignSecret，无法生成/校验预签名 URL');
  return cfg.presignSecret;
}

async function putImpl(cfg, key, body, { contentType = 'application/octet-stream', metadata = {} } = {}) {
  assertKey(key);
  const buf = toBuffer(body);
  assertBodySize(buf, cfg.maxBytes);
  assertContentType(contentType);
  assertMetadata(metadata);
  const file = bodyPath(cfg.rootDir, key);
  await ensureParent(file);
  await fs.writeFile(file, buf);
  const meta = {
    key,
    size: buf.length,
    etag: sha256Hex(buf),
    contentType,
    metadata: structuredClone(metadata),
    lastModified: cfg.now(),
  };
  await fs.writeFile(metaPathOf(file), JSON.stringify(meta));
  return structuredClone(meta);
}

async function getImpl(cfg, key) {
  assertKey(key);
  const file = bodyPath(cfg.rootDir, key);
  if (!(await exists(file))) return null;
  const body = Buffer.from(await fs.readFile(file));
  const stored = await readSidecar(file);
  const meta = stored ?? {
    key,
    size: body.length,
    etag: sha256Hex(body),
    contentType: 'application/octet-stream',
    metadata: {},
    lastModified: 0,
  };
  return { ...structuredClone(meta), body };
}

async function headImpl(cfg, key) {
  assertKey(key);
  const file = bodyPath(cfg.rootDir, key);
  if (!(await exists(file))) return null;
  const stored = await readSidecar(file);
  return stored ? structuredClone(stored) : null;
}

async function removeImpl(cfg, key) {
  assertKey(key);
  const file = bodyPath(cfg.rootDir, key);
  if (!(await exists(file))) return false;
  await fs.rm(file, { force: true });
  await fs.rm(metaPathOf(file), { force: true });
  return true;
}

function resolveConfig({ root, now = Date.now, bucket = 'default', presignSecret, maxBytes } = {}) {
  if (typeof root !== 'string' || root.trim() === '') {
    throw new ObjectStoreError('ROOT_INVALID', 'root 必须是非空字符串（本地目录路径）');
  }
  assertBucket(bucket);
  assertNow(now);
  assertPresignSecret(presignSecret);
  const limit = assertMaxBytesConfig(maxBytes);
  return { rootDir: path.resolve(root), now, bucket, presignSecret, maxBytes: limit };
}

/**
 * @param {{ root: string, now?: () => number, bucket?: string, presignSecret?: string }} config
 */
export function createFsObjectStore(config) {
  const cfg = resolveConfig(config);
  return Object.freeze({
    bucket: cfg.bucket,
    root: cfg.rootDir,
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
