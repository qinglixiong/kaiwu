/**
 * F05 对象存储与媒体层 · 内存对象存储（可替换 S3/OSS 适配器的参考实现）
 * 覆盖：put/get/head/delete/list（前缀 + continuation token 分页，对标 S3 ListObjectsV2）、
 *       条件写入（If-None-Match / If-Match 乐观并发）、分片上传（initiate/uploadPart/complete/abort/listParts，对标 S3 Multipart Upload）、
 *       预签名 URL（GET/PUT + 过期）。
 * 权威来源：Amazon S3 API Reference（ListObjectsV2 / ListMultipartUploads / ListParts / Conditional Requests）。
 */
import { createHash, randomUUID } from 'node:crypto';
import { ObjectStoreError } from './errors.mjs';
import { createPresignedUrl, verifyPresignedUrl } from './presign.mjs';
import { assertMaxBytesConfig, assertBodySize } from './validation.mjs';

const MAX_KEY_LENGTH = 1024;
const MAX_LIST_LIMIT = 1000;
const MAX_PART_NUMBER = 10000;

function assertKey(key) {
  if (typeof key !== 'string' || key.length === 0 || key.length > MAX_KEY_LENGTH) {
    throw new ObjectStoreError('OBJECT_KEY_INVALID', `对象 key 必须是 1..${MAX_KEY_LENGTH} 字符的字符串`);
  }
  if (key.startsWith('/') || key.endsWith('/') || /[\u0000-\u001f\u007f]/.test(key)) {
    throw new ObjectStoreError('OBJECT_KEY_INVALID', `对象 key 不能以 / 开头或结尾，也不能含控制字符：${JSON.stringify(key)}`);
  }
  if (key.split('/').some((seg) => seg === '' || seg === '.' || seg === '..')) {
    throw new ObjectStoreError('OBJECT_KEY_INVALID', `对象 key 含非法路径段：${JSON.stringify(key)}`);
  }
  return key;
}

function toBuffer(body) {
  if (typeof body === 'string') return Buffer.from(body, 'utf8');
  if (Buffer.isBuffer(body)) return Buffer.from(body);
  if (body instanceof Uint8Array) return Buffer.from(body);
  throw new ObjectStoreError('BODY_INVALID', '对象内容必须是字符串、Buffer 或 Uint8Array');
}

function sha256Hex(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function cloneMeta(entry) {
  return {
    key: entry.key,
    size: entry.size,
    etag: entry.etag,
    contentType: entry.contentType,
    metadata: structuredClone(entry.metadata),
    lastModified: entry.lastModified,
  };
}

/**
 * @param {{ now?: () => number, bucket?: string, presignSecret?: string, idFactory?: () => string }} deps
 */
function putInternalImpl(__ctx, key, bodyBuf, contentType, metadata) {
  const { now, objects } = __ctx;

    const entry = {
      key,
      body: bodyBuf,
      size: bodyBuf.length,
      etag: sha256Hex(bodyBuf),
      contentType,
      metadata: structuredClone(metadata ?? {}),
      lastModified: now(),
    };
    objects.set(key, entry);
    return cloneMeta(entry);

}

function putImpl(__ctx, key, body, { contentType = 'application/octet-stream', metadata = {}, ifAbsent = false, ifMatch } = {}) {
  const { objects, putInternal, get, maxBytes } = __ctx;

    assertKey(key);
    const buf = toBuffer(body);
    assertBodySize(buf, maxBytes);
    if (typeof contentType !== 'string' || contentType.trim() === '') throw new ObjectStoreError('CONTENT_TYPE_INVALID', 'contentType 必须是非空字符串');
    if (metadata === null || typeof metadata !== 'object' || Array.isArray(metadata)) throw new ObjectStoreError('METADATA_INVALID', 'metadata 必须是对象');
    if (ifAbsent && ifMatch !== undefined) throw new ObjectStoreError('PRECONDITION_INVALID', 'ifAbsent 与 ifMatch 不能同时使用');
    const existing = objects.get(key);
    if (ifAbsent && existing) throw new ObjectStoreError('PRECONDITION_FAILED', `对象已存在：${key}`);
    if (ifMatch !== undefined && (!existing || existing.etag !== ifMatch)) {
      throw new ObjectStoreError('PRECONDITION_FAILED', `ETag 不匹配：${key}`);
    }
    return putInternal(key, buf, contentType, metadata);

}

function getImpl(__ctx, key) {
  const { objects, get } = __ctx;

    assertKey(key);
    const entry = objects.get(key);
    if (!entry) return null;
    return {
      ...cloneMeta(entry),
      body: Buffer.from(entry.body),
    };

}

function headImpl(__ctx, key) {
  const { objects, get } = __ctx;

    assertKey(key);
    const entry = objects.get(key);
    return entry ? cloneMeta(entry) : null;

}

function removeImpl(__ctx, key) {
  const { objects } = __ctx;

    assertKey(key);
    return objects.delete(key);

}

function listImpl(__ctx, { prefix = '', limit = MAX_LIST_LIMIT, continuationToken } = {}) {
  const { objects, get } = __ctx;

    if (typeof prefix !== 'string') throw new ObjectStoreError('PREFIX_INVALID', 'prefix 必须是字符串');
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIST_LIMIT) {
      throw new ObjectStoreError('LIMIT_INVALID', `limit 必须在 1..${MAX_LIST_LIMIT} 之间：${String(limit)}`);
    }
    let after = '';
    if (continuationToken !== undefined && continuationToken !== null) {
      try {
        after = Buffer.from(String(continuationToken), 'base64url').toString('utf8');
      } catch {
        throw new ObjectStoreError('LIST_TOKEN_INVALID', 'continuationToken 无法解码');
      }
      if (Buffer.from(after, 'utf8').toString('base64url') !== String(continuationToken)) {
        throw new ObjectStoreError('LIST_TOKEN_INVALID', 'continuationToken 非法');
      }
    }
    const keys = [...objects.keys()].filter((k) => k.startsWith(prefix) && k > after).sort();
    const page = keys.slice(0, limit);
    const hasMore = keys.length > limit;
    const objectsPage = page.map((k) => cloneMeta(objects.get(k)));
    const nextContinuationToken = hasMore ? Buffer.from(page[page.length - 1], 'utf8').toString('base64url') : null;
    return { objects: objectsPage, nextContinuationToken };

}

function createMultipartUploadImpl(__ctx, key, { contentType = 'application/octet-stream', metadata = {} } = {}) {
  const { idFactory, uploads, newId } = __ctx;

    assertKey(key);
    if (typeof contentType !== 'string' || contentType.trim() === '') throw new ObjectStoreError('CONTENT_TYPE_INVALID', 'contentType 必须是非空字符串');
    if (metadata === null || typeof metadata !== 'object' || Array.isArray(metadata)) throw new ObjectStoreError('METADATA_INVALID', 'metadata 必须是对象');
    const uploadId = newId();
    if (typeof uploadId !== 'string' || uploadId.length === 0 || uploads.has(uploadId)) {
      throw new ObjectStoreError('UPLOAD_ID_INVALID', 'idFactory 必须返回唯一非空字符串');
    }
    uploads.set(uploadId, { key, contentType, metadata: structuredClone(metadata), parts: new Map() });
    return { uploadId, key };

}

function requireUploadImpl(__ctx, uploadId) {
  const { uploads, get } = __ctx;

    const upload = uploads.get(uploadId);
    if (!upload) throw new ObjectStoreError('UPLOAD_NOT_FOUND', `分片上传不存在：${String(uploadId)}`);
    return upload;

}

function uploadPartImpl(__ctx, { uploadId, partNumber, body } = {}) {
  const { requireUpload } = __ctx;

    const upload = requireUpload(uploadId);
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > MAX_PART_NUMBER) {
      throw new ObjectStoreError('PART_NUMBER_INVALID', `partNumber 必须在 1..${MAX_PART_NUMBER} 之间：${String(partNumber)}`);
    }
    const buf = toBuffer(body);
    const part = { body: buf, size: buf.length, etag: sha256Hex(buf) };
    upload.parts.set(partNumber, part);
    return { partNumber, etag: part.etag };

}

function listPartsImpl(__ctx, uploadId, { partNumberMarker = 0, maxParts = MAX_LIST_LIMIT } = {}) {
  const { get, requireUpload } = __ctx;

    const upload = requireUpload(uploadId);
    if (!Number.isInteger(partNumberMarker) || partNumberMarker < 0) throw new ObjectStoreError('MARKER_INVALID', 'partNumberMarker 必须是非负整数');
    if (!Number.isInteger(maxParts) || maxParts < 1 || maxParts > MAX_LIST_LIMIT) {
      throw new ObjectStoreError('LIMIT_INVALID', `maxParts 必须在 1..${MAX_LIST_LIMIT} 之间：${String(maxParts)}`);
    }
    const numbers = [...upload.parts.keys()].filter((n) => n > partNumberMarker).sort((a, b) => a - b);
    const page = numbers.slice(0, maxParts);
    const parts = page.map((n) => ({ partNumber: n, etag: upload.parts.get(n).etag, size: upload.parts.get(n).size }));
    const nextPartNumberMarker = numbers.length > maxParts ? page[page.length - 1] : null;
    return { uploadId, key: upload.key, parts, nextPartNumberMarker };

}

function completeMultipartUploadImpl(__ctx, { uploadId, parts } = {}) {
  const { uploads, putInternal, get, requireUpload } = __ctx;

    const upload = requireUpload(uploadId);
    if (!Array.isArray(parts) || parts.length === 0) throw new ObjectStoreError('PARTS_INVALID', 'complete 需要非空 parts 数组');
    const sorted = [...parts].sort((a, b) => (a?.partNumber ?? 0) - (b?.partNumber ?? 0));
    for (let i = 0; i < sorted.length; i += 1) {
      const item = sorted[i];
      if (!item || item.partNumber !== i + 1) {
        throw new ObjectStoreError('PARTS_INVALID', 'parts 的 partNumber 必须从 1 起连续且不重复');
      }
      const stored = upload.parts.get(item.partNumber);
      if (!stored) throw new ObjectStoreError('PART_MISSING', `缺少已上传分片 ${item.partNumber}`);
      if (item.etag !== stored.etag) throw new ObjectStoreError('PART_ETAG_MISMATCH', `分片 ${item.partNumber} 的 ETag 不匹配`);
    }
    if (upload.parts.size !== sorted.length) {
      throw new ObjectStoreError('PARTS_INVALID', `存在未列入 complete 的已上传分片（已上传 ${upload.parts.size}，提交 ${sorted.length}）`);
    }
    const full = Buffer.concat(sorted.map((item) => upload.parts.get(item.partNumber).body));
    const meta = putInternal(upload.key, full, upload.contentType, upload.metadata);
    uploads.delete(uploadId);
    return meta;

}

function abortMultipartUploadImpl(__ctx, uploadId) {
  const { uploads } = __ctx;

    return uploads.delete(uploadId);

}

function requireSecretImpl(__ctx) {
  const { presignSecret } = __ctx;

    if (!presignSecret) throw new ObjectStoreError('PRESIGN_SECRET_INVALID', '未配置 presignSecret，无法生成/校验预签名 URL');
    return presignSecret;

}

function presignImpl(__ctx, { method = 'GET', key, expiresInSec = 900 } = {}) {
  const { now, bucket, requireSecret } = __ctx;

    assertKey(key);
    return createPresignedUrl({ secret: requireSecret(), method, key, expiresInSec, now, bucket });

}

function verifyPresignedImpl(__ctx, url, { method } = {}) {
  const { now, requireSecret } = __ctx;

    return verifyPresignedUrl(url, { secret: requireSecret(), method, now });

}

export function createMemoryObjectStore({ now = Date.now, bucket = 'default', presignSecret, idFactory, maxBytes } = {}) {
  const __ctx = {};
  if (typeof now !== 'function') throw new ObjectStoreError('NOW_INVALID', 'now 必须是函数');
  if (typeof bucket !== 'string' || bucket.length === 0) throw new ObjectStoreError('BUCKET_INVALID', 'bucket 必须是非空字符串');
  if (presignSecret !== undefined && (typeof presignSecret !== 'string' || presignSecret.length === 0)) {
    throw new ObjectStoreError('PRESIGN_SECRET_INVALID', 'presignSecret 必须是非空字符串');
  }
  const limit = assertMaxBytesConfig(maxBytes);
  const objects = new Map(); // key → entry
  const uploads = new Map(); // uploadId → { key, contentType, metadata, parts: Map<number, { body, etag, size }> }
  const newId = idFactory ?? (() => `up-${randomUUID()}`);

  const putInternal = (...args) => putInternalImpl(__ctx, ...args);

  const put = (...args) => putImpl(__ctx, ...args);

  const get = (...args) => getImpl(__ctx, ...args);

  const head = (...args) => headImpl(__ctx, ...args);

  const remove = (...args) => removeImpl(__ctx, ...args);

  const list = (...args) => listImpl(__ctx, ...args);

  const createMultipartUpload = (...args) => createMultipartUploadImpl(__ctx, ...args);

  const requireUpload = (...args) => requireUploadImpl(__ctx, ...args);

  const uploadPart = (...args) => uploadPartImpl(__ctx, ...args);

  const listParts = (...args) => listPartsImpl(__ctx, ...args);

  const completeMultipartUpload = (...args) => completeMultipartUploadImpl(__ctx, ...args);

  const abortMultipartUpload = (...args) => abortMultipartUploadImpl(__ctx, ...args);

  const requireSecret = (...args) => requireSecretImpl(__ctx, ...args);

  const presign = (...args) => presignImpl(__ctx, ...args);

  const verifyPresigned = (...args) => verifyPresignedImpl(__ctx, ...args);

  Object.assign(__ctx, { now, bucket, presignSecret, idFactory, maxBytes: limit, objects, uploads, newId, putInternal, put, get, head, remove, list, createMultipartUpload, requireUpload, uploadPart, listParts, completeMultipartUpload, abortMultipartUpload, requireSecret, presign, verifyPresigned });
  return Object.freeze({
    bucket,
    put,
    get,
    head,
    delete: remove,
    list,
    createMultipartUpload,
    uploadPart,
    listParts,
    completeMultipartUpload,
    abortMultipartUpload,
    presign,
    verifyPresigned,
  });
}
