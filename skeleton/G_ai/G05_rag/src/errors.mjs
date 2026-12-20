/**
 * G05 检索增强层 · 错误模型
 * 层内标准：G_ai/G05_rag/docs/层内结构标准.md
 */
export class RagError extends Error {
  constructor(code, message, details) {
    super(message || code);
    this.name = 'RagError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}