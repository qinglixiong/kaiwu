/**
 * G07 模型托管与推理层 · 错误模型
 * 层内标准：G_ai/G07_inference/docs/层内结构标准.md
 */
export class InferenceError extends Error {
  constructor(code, message, details) {
    super(message || code);
    this.name = 'InferenceError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}