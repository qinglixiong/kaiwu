/**
 * G08 评测与护栏层 · 错误模型
 * 层内标准：J_governance/J02_docs/层内结构/G08_评测与护栏层层内结构标准.md
 */
export class EvaluationError extends Error {
  constructor(code, message, details) {
    super(message || code);
    this.name = 'EvaluationError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}
