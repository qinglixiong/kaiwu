/**
 * G09 模型训练与微调层 · 错误模型
 * 层内标准：G_ai/G09_training/docs/层内结构标准.md
 */
export class TrainingError extends Error {
  constructor(code, message, details) {
    super(message || code);
    this.name = 'TrainingError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}