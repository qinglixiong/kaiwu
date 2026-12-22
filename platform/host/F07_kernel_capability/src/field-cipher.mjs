/**
 * F07 内核能力 · 字段级 AES-256-GCM 加密与密钥轮换（S30）。
 * 密文格式：k:<keyVersion>:v1.<iv>.<ciphertext>；AAD 绑定“租户+资源+记录+字段”，防止密文搬家。
 * 本模块只做密码学封装，不决定哪些字段加密、谁能解密（由 C01 数据运营服务与契约裁决）。
 */
import { createAesGcmCipher } from './crypto.mjs';

function toKey(key) {
  if (typeof key === 'string') {
    try { return key; } catch { /* 交给 createAesGcmCipher 校验 */ }
  }
  return key;
}

export function createFieldCipher({ keys = {}, active } = {}) {
  const versions = Object.keys(keys);
  if (versions.length === 0) throw new TypeError('createFieldCipher 需要至少一个密钥版本');
  const activeVersion = active ?? versions[versions.length - 1];
  if (!keys[activeVersion]) throw new TypeError(`激活密钥版本不存在：${String(activeVersion)}`);
  const ciphers = new Map();
  for (const version of versions) {
    ciphers.set(version, createAesGcmCipher({ key: toKey(keys[version]) }));
  }
  const prefix = (version, token) => `k:${version}:${token}`;

  return Object.freeze({
    activeVersion,
    keyVersions: Object.freeze([...versions]),
    async encrypt(plaintext, { aad = '' } = {}) {
      const token = await ciphers.get(activeVersion).encrypt(String(plaintext ?? ''), { aad });
      return prefix(activeVersion, token);
    },
    async decrypt(envelope, { aad = '' } = {}) {
      const text = String(envelope ?? '');
      if (!text.startsWith('k:')) throw new Error('密文信封格式非法');
      const second = text.indexOf(':', 2);
      if (second < 0) throw new Error('密文信封缺少版本');
      const version = text.slice(2, second);
      const cipher = ciphers.get(version);
      if (!cipher) throw new Error(`缺少密钥版本：${version}`);
      return cipher.decrypt(text.slice(second + 1), { aad });
    },
    async rotate(envelope, { aad = '' } = {}) {
      const text = String(envelope ?? '');
      if (text.startsWith(`k:${activeVersion}:`)) return text;
      const plaintext = await this.decrypt(text, { aad });
      return this.encrypt(plaintext, { aad });
    },
  });
}
