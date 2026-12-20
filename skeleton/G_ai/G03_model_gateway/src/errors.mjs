/**
 * G03 模型接入层 · 错误模型
 * 层内标准：G_ai/G03_model_gateway/docs/层内结构标准.md
 */
export class ModelGatewayError extends Error {
  constructor(code, message, { retryable = false, status, provider, cause, details } = {}) {
    super(message || code, cause !== undefined ? { cause } : undefined);
    this.name = 'ModelGatewayError';
    this.code = code;
    this.retryable = retryable;
    if (status !== undefined) this.status = status;
    if (provider !== undefined) this.provider = provider;
    if (details !== undefined) this.details = details;
  }
}