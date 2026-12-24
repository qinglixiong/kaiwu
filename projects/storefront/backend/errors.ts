/** 后端统一业务错误：携带契约错误码与 HTTP 状态。 */
import ERROR_CODES from '../contracts/error-codes.json' with { type: 'json' };
import type { ErrorCode } from '../contracts/types.d.ts';

export class AppError extends Error {
  status: number;
  code: ErrorCode;

  constructor(status: number, code: ErrorCode, message: string) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}

export function badJson(): AppError {
  return new AppError(400, ERROR_CODES.BAD_JSON as ErrorCode, '请求体不是合法 JSON');
}

export function validationFailed(message: string): AppError {
  return new AppError(422, ERROR_CODES.VALIDATION_FAILED as ErrorCode, message);
}

export function notFound(message: string): AppError {
  return new AppError(404, ERROR_CODES.NOT_FOUND as ErrorCode, message);
}

export function unauthorized(message = '请先登录'): AppError {
  return new AppError(401, ERROR_CODES.UNAUTHORIZED as ErrorCode, message);
}

export function forbidden(message = '无权执行该操作'): AppError {
  return new AppError(403, ERROR_CODES.FORBIDDEN as ErrorCode, message);
}

export function methodNotAllowed(): AppError {
  return new AppError(405, ERROR_CODES.METHOD_NOT_ALLOWED as ErrorCode, '请求方法不被允许');
}
