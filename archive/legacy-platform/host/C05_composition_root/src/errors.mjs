/**
 * C05 装配根 · 接线错误（只描述装配失败，不承载业务规则）。
 */
export class CompositionError extends Error {
  constructor(code, message, details) {
    super(message || code);
    this.name = 'CompositionError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

export function isCompositionError(error) {
  return error instanceof CompositionError;
}
