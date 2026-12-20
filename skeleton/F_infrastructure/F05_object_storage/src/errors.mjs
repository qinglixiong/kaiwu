/**
 * F05 对象存储与媒体层 · 错误模型
 * 层内标准：F_infrastructure/F05_object_storage/docs/层内结构标准.md
 */

export class ObjectStoreError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'ObjectStoreError';
    this.code = code;
  }
}