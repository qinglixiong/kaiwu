/**
 * G06 Agent 与工具编排层 · 错误模型
 * 层内标准：G_ai/G06_agent/docs/层内结构标准.md
 */
export class AgentError extends Error {
  constructor(code, message, details) {
    super(message || code);
    this.name = 'AgentError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}