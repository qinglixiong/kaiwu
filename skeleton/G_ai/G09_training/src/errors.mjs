/**
 * G09 模型训练与微调层 · 错误模型
 * 层内标准：J_governance/J02_docs/层内结构/G09_模型训练与微调层层内结构标准.md
 */
export class TrainingError extends Error {
  constructor(code, message, details) {
    super(message || code);
    this.name = 'TrainingError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}
