/**
 * F03 集成层 · 错误模型
 * 层内标准：F_infrastructure/F03_integration/docs/层内结构标准.md
 */

export class IntegrationError extends Error {
  constructor(code, message, { retryable = false, provider, cause, details } = {}) {
    super(message || code, cause !== undefined ? { cause } : undefined);
    this.name = 'IntegrationError';
    this.code = code;
    this.retryable = retryable;
    if (provider !== undefined) this.provider = provider;
    if (details !== undefined) this.details = details;
  }
}