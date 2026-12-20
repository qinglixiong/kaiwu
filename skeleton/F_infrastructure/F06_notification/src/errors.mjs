/**
 * F06 通知与推送层 · 错误模型
 * 层内标准：F_infrastructure/F06_notification/docs/层内结构标准.md
 */

export class NotificationError extends Error {
  constructor(code, message, { channel, template, cause, status } = {}) {
    super(message || code, cause !== undefined ? { cause } : undefined);
    this.name = 'NotificationError';
    this.code = code;
    if (channel !== undefined) this.channel = channel;
    if (template !== undefined) this.template = template;
    if (status !== undefined) this.status = status;
  }
}