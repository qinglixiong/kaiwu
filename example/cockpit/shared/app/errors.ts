/**
 * 动作层错误与文本响应：动作表与策略执行点共用，避免互相 import 成环。
 */

export class ActionHttpError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export interface TextOut {
  body: string
  text: true
}

export function textOut(body: string): TextOut {
  return { body, text: true }
}

export function isTextOut(value: unknown): value is TextOut {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as TextOut).text === true &&
    typeof (value as TextOut).body === 'string'
  )
}