/**
 * Logger 端口：业务只依赖"能记日志"，具体实现（控制台/结构化/上报）藏在适配器。
 */

export interface Logger {
  info(message: string, fields?: Record<string, unknown>): void
  warn(message: string, fields?: Record<string, unknown>): void
  error(message: string, fields?: Record<string, unknown>): void
}
