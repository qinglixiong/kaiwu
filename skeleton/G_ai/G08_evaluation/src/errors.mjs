/**
 * G08 评测与护栏层 · 错误模型
 * 层内标准：G_ai/G08_evaluation/docs/层内结构标准.md
 */
export class EvaluationError extends Error {
  constructor(code, message, details) {
    super(message || code);
    this.name = 'EvaluationError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}