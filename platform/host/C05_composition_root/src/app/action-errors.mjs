/**
 * C05 应用宿主 · 动作错误模型（消费 B07 action-error/1 契约）。
 * 业务 action 抛 ActionError（稳定字符串码 + 人类可读文案 + 可选字段级 fields）；
 * 宿主用 toActionError 统一映射未知异常，5xx 不泄露内部细节，真实原因只进日志。
 */
import { ACTION_ERROR_CODES, actionCodeForHttpStatus, actionErrorBody, httpStatusForActionCode, isActionErrorCode } from '#b07';

export class ActionError extends Error {
  /**
   * @param {keyof typeof ACTION_ERROR_CODES} code 稳定错误码（action-error/1 词表）
   * @param {string} message 面向人的文案（4xx 可含业务原因）
   * @param {{ status?: number, fields?: Record<string, string>, cause?: unknown }} [opts]
   */
  constructor(code, message, opts = {}) {
    const finalCode = isActionErrorCode(code) ? code : 'INTERNAL_ERROR';
    super(message || finalCode);
    this.name = 'ActionError';
    this.code = finalCode;
    this.status = opts.status ?? httpStatusForActionCode(finalCode);
    if (opts.fields && typeof opts.fields === 'object') this.fields = opts.fields;
    if (opts.cause !== undefined) this.cause = opts.cause;
  }
}

export function validationError(message, fields) {
  return new ActionError('VALIDATION_FAILED', message, fields ? { fields } : undefined);
}
export function invalidArgumentError(message, fields) {
  return new ActionError('INVALID_ARGUMENT', message, fields ? { fields } : undefined);
}
export function unauthorizedError(message = '未登录或会话已失效') {
  return new ActionError('UNAUTHORIZED', message);
}
export function forbiddenError(message = '无权执行该操作') {
  return new ActionError('FORBIDDEN', message);
}
export function notFoundError(message = '资源不存在') {
  return new ActionError('NOT_FOUND', message);
}
export function conflictError(message = '操作冲突，请刷新后重试') {
  return new ActionError('CONFLICT', message);
}
export function ruleViolationError(message = '操作不满足业务规则', fields) {
  return new ActionError('RULE_VIOLATION', message, fields ? { fields } : undefined);
}

/** 任意异常 → { code, status, message, fields? }；未知异常一律 INTERNAL_ERROR + 通用文案。 */
export function toActionError(err) {
  if (err instanceof ActionError) {
    return { code: err.code, status: err.status, message: err.message, fields: err.fields };
  }
  // 宿主内部错误（httpError / HostError）：带数字 status，按状态映射稳定码
  const rawStatus = Number.isInteger(err?.status) ? err.status : null;
  if (rawStatus && rawStatus >= 400 && rawStatus <= 599) {
    const code = isActionErrorCode(err?.code) ? err.code : actionCodeForHttpStatus(rawStatus);
    const status = rawStatus;
    const message = status >= 500 ? '服务器内部错误' : (typeof err?.message === 'string' && err.message ? err.message : code);
    const fields = err?.fields && typeof err.fields === 'object' ? err.fields : undefined;
    return { code, status, message, fields };
  }
  // 跨层错误对象（B07 ProtocolError / C01 errors 等）：字符串 code 在词表内则保留
  if (isActionErrorCode(err?.code)) {
    const code = err.code;
    const status = httpStatusForActionCode(code);
    const message = status >= 500 ? '服务器内部错误' : (typeof err?.message === 'string' && err.message ? err.message : code);
    const fields = err?.fields && typeof err.fields === 'object' ? err.fields : undefined;
    return { code, status, message, fields };
  }
  return { code: 'INTERNAL_ERROR', status: 500, message: '服务器内部错误' };
}

/** 生成冻结错误响应体：{ ok:false, error:{ code, message, fields?, requestId? } }。 */
export function toActionErrorBody(err, { requestId } = {}) {
  const mapped = err && typeof err.code === 'string' && isActionErrorCode(err.code) ? err : toActionError(err);
  return actionErrorBody(mapped, { requestId });
}
