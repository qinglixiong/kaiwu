/**
 * G06 Agent 与工具编排层 · 错误模型
 * 层内标准：J_governance/J02_docs/层内结构/G06_Agent与工具编排层层内结构标准.md
 */
export class AgentError extends Error {
  constructor(code, message, details) {
    super(message || code);
    this.name = 'AgentError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}
