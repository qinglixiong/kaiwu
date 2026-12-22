/**
 * B07 动作错误契约（冻结，追加式）：C05 宿主 action 链路统一的错误码、HTTP 状态映射与响应体形状。
 * 权威来源：RFC 9457 Problem Details（type/title/status/detail）、Stripe/Google API 错误模型（稳定字符串 code + 人类可读 message + 字段级 fields）。
 * 既有 server.md / remote-wire.md / resource.md 不修改；本文件只新增宿主 action 错误模型，供 C05 与各项目共用。
 */

/** 稳定错误码 → HTTP 状态（封闭词表；新增须追加并升版本）。 */
export const ACTION_ERROR_CODES = Object.freeze({
  VALIDATION_FAILED: 400,
  INVALID_ARGUMENT: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  PASSWORD_CHANGE_REQUIRED: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  RULE_VIOLATION: 422,
  INTERNAL_ERROR: 500,
});

export const ACTION_ERROR_SCHEMA = 'action-error/1';

const CODE_SET = new Set(Object.keys(ACTION_ERROR_CODES));

export function isActionErrorCode(code) {
  return typeof code === 'string' && CODE_SET.has(code);
}

/** 错误码 → HTTP 状态；未知码回落到 500 INTERNAL_ERROR。 */
export function httpStatusForActionCode(code) {
  return ACTION_ERROR_CODES[code] ?? 500;
}

/** HTTP 状态 → 默认错误码（用于宿主内部 HostError / 无码异常兜底）。 */
export function actionCodeForHttpStatus(status) {
  switch (status) {
    case 400: return 'INVALID_ARGUMENT';
    case 401: return 'UNAUTHORIZED';
    case 403: return 'FORBIDDEN';
    case 404: return 'NOT_FOUND';
    case 409: return 'CONFLICT';
    case 413: return 'PAYLOAD_TOO_LARGE';
    case 422: return 'RULE_VIOLATION';
    default: return status >= 500 ? 'INTERNAL_ERROR' : 'INVALID_ARGUMENT';
  }
}

/**
 * 错误响应体（成功响应仍为 { ok:true, data } 或表单重定向，不在本契约内）。
 * 形状冻结：{ ok:false, error:{ code, message, fields?, requestId? } }；5xx 不泄露内部细节。
 */
export function actionErrorBody({ code, message, fields, status } = {}, { requestId } = {}) {
  const finalCode = isActionErrorCode(code) ? code : (status && status >= 500 ? 'INTERNAL_ERROR' : 'INVALID_ARGUMENT');
  const finalStatus = httpStatusForActionCode(finalCode);
  const safeMessage = finalStatus >= 500 ? '服务器内部错误' : (message || '请求失败');
  const error = { code: finalCode, message: safeMessage };
  if (fields && typeof fields === 'object' && !Array.isArray(fields)) error.fields = fields;
  if (requestId) error.requestId = requestId;
  return { ok: false, error };
}

/** 校验响应体是否符合 action-error/1 形状（供契约测试与门禁使用）。 */
export function isActionErrorBody(body) {
  if (!body || typeof body !== 'object' || body.ok !== false) return false;
  const err = body.error;
  if (!err || typeof err !== 'object') return false;
  if (typeof err.code !== 'string' || !isActionErrorCode(err.code)) return false;
  if (typeof err.message !== 'string' || !err.message) return false;
  if (err.fields !== undefined && (typeof err.fields !== 'object' || Array.isArray(err.fields))) return false;
  if (err.requestId !== undefined && typeof err.requestId !== 'string') return false;
  return true;
}
