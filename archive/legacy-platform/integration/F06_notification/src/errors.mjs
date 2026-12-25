/**
 * F06 通知与推送层 · 错误模型
 * 层内标准：governance/J02_docs/层内结构/F06_通知与推送层层内结构标准.md
 */

export class NotificationError extends Error {
  constructor(code, message, { channel, template, cause, status, retryable = false } = {}) {
    super(message || code, cause !== undefined ? { cause } : undefined);
    this.name = 'NotificationError';
    this.code = code;
    this.retryable = retryable;
    if (channel !== undefined) this.channel = channel;
    if (template !== undefined) this.template = template;
    if (status !== undefined) this.status = status;
  }
}
