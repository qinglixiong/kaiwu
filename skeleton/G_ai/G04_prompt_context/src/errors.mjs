/**
 * G04 提示与上下文层 · 错误模型
 * 层内标准：J_governance/J02_docs/层内结构/G04_提示与上下文层层内结构标准.md
 */
export class PromptError extends Error {
  constructor(code, message, details) {
    super(message || code);
    this.name = 'PromptError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}
