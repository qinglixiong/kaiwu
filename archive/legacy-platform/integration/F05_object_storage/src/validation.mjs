/**
 * F05 对象存储与媒体层 · 适配器通用校验（key/body/contentType/metadata）
 * 单一真源：key 规则、body 接受类型、字段形状校验只在本模块一处；fs/s3 适配器共用。
 * 层内标准：governance/J02_docs/层内结构/F05_对象存储与媒体层层内结构标准.md
 */
import { ObjectStoreError } from './errors.mjs';

const MAX_KEY_LENGTH = 1024;

/** 校验对象 key：非空、长度上限、禁止前导/尾随 `/`、控制字符与非法路径段。 */
export function assertKey(key) {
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

/** 把 body 规范化为 Buffer；拒绝字符串/Buffer/Uint8Array 之外的类型。 */
export function toBuffer(body) {
  if (typeof body === 'string') return Buffer.from(body, 'utf8');
  if (Buffer.isBuffer(body)) return Buffer.from(body);
  if (body instanceof Uint8Array) return Buffer.from(body);
  throw new ObjectStoreError('BODY_INVALID', '对象内容必须是字符串、Buffer 或 Uint8Array');
}

export function assertContentType(contentType) {
  if (typeof contentType !== 'string' || contentType.trim() === '') {
    throw new ObjectStoreError('CONTENT_TYPE_INVALID', 'contentType 必须是非空字符串');
  }
  return contentType;
}

export function assertMetadata(metadata) {
  if (metadata === null || typeof metadata !== 'object' || Array.isArray(metadata)) {
    throw new ObjectStoreError('METADATA_INVALID', 'metadata 必须是对象');
  }
  return metadata;
}

export function assertBucket(bucket) {
  if (typeof bucket !== 'string' || bucket.length === 0) {
    throw new ObjectStoreError('BUCKET_INVALID', 'bucket 必须是非空字符串');
  }
  return bucket;
}

export function assertNow(now) {
  if (typeof now !== 'function') throw new ObjectStoreError('NOW_INVALID', 'now 必须是函数');
  return now;
}

export function assertPresignSecret(secret) {
  if (secret !== undefined && (typeof secret !== 'string' || secret.length === 0)) {
    throw new ObjectStoreError('PRESIGN_SECRET_INVALID', 'presignSecret 必须是非空字符串');
  }
  return secret;
}

/** 校验 maxBytes 配置：缺省=不限制；给定时必须是正整数。 */
export function assertMaxBytesConfig(maxBytes) {
  if (maxBytes === undefined || maxBytes === null) return undefined;
  if (!Number.isInteger(maxBytes) || maxBytes < 1) {
    throw new ObjectStoreError('MAX_BYTES_INVALID', 'maxBytes 必须是正整数（字节）');
  }
  return maxBytes;
}

/** 按配置上限校验对象字节数；超限抛 BODY_TOO_LARGE。 */
export function assertBodySize(buf, maxBytes) {
  if (maxBytes !== undefined && buf.length > maxBytes) {
    throw new ObjectStoreError('BODY_TOO_LARGE', `对象大小 ${buf.length} 字节超过上限 ${maxBytes} 字节`);
  }
}
