// 共享契约纯校验内核（零依赖，仅声明级不变量），竖切自 contracts/entity-id.schema.json + error-codes.json
export const ERROR_CODES = [
  'UNAUTHORIZED', 'FORBIDDEN', 'VALIDATION_FAILED', 'NOT_FOUND', 'CONFLICT',
  'BAD_JSON', 'METHOD_NOT_ALLOWED', 'INTERNAL_ERROR',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
export function isValidEntityId(id: unknown): boolean {
  return typeof id === 'string' && id.length >= 1;
}
export function assertEntityId(id: unknown): string {
  if (!isValidEntityId(id)) throw new TypeError('EntityIdInput.id 必须是非空字符串');
  return id as string;
}
export function isErrorCode(code: unknown): code is ErrorCode {
  return typeof code === 'string' && (ERROR_CODES as readonly string[]).includes(code);
}
export function assertErrorCode(code: unknown): ErrorCode {
  if (!isErrorCode(code)) throw new RangeError('未知错误码：' + String(code));
  return code;
}
