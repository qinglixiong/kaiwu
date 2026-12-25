/**
 * F05 对象存储与媒体层 · 错误模型
 * 层内标准：governance/J02_docs/层内结构/F05_对象存储与媒体层层内结构标准.md
 */

export class ObjectStoreError extends Error {
  constructor(code, message, { status, cause } = {}) {
    super(message || code, cause !== undefined ? { cause } : undefined);
    this.name = 'ObjectStoreError';
    this.code = code;
    if (status !== undefined) this.status = status;
    if (cause !== undefined) this.cause = cause;
  }
}
