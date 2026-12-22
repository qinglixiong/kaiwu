/**
 * F02 RPC 层 · 错误模型与状态码映射
 * 层内标准：J_governance/J02_docs/层内结构/F02_服务间通信层层内结构标准.md
 * 权威来源：gRPC status codes（Deadlines/Retry 指南）、RFC 9457 Problem Details。
 */

export const RPC_STATUS = Object.freeze({
  OK: 'OK',
  CANCELLED: 'CANCELLED',
  UNKNOWN: 'UNKNOWN',
  INVALID_ARGUMENT: 'INVALID_ARGUMENT',
  DEADLINE_EXCEEDED: 'DEADLINE_EXCEEDED',
  NOT_FOUND: 'NOT_FOUND',
  ALREADY_EXISTS: 'ALREADY_EXISTS',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  RESOURCE_EXHAUSTED: 'RESOURCE_EXHAUSTED',
  FAILED_PRECONDITION: 'FAILED_PRECONDITION',
  ABORTED: 'ABORTED',
  OUT_OF_RANGE: 'OUT_OF_RANGE',
  UNIMPLEMENTED: 'UNIMPLEMENTED',
  INTERNAL: 'INTERNAL',
  UNAVAILABLE: 'UNAVAILABLE',
  DATA_LOSS: 'DATA_LOSS',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
});

const RETRYABLE = new Set(['UNAVAILABLE', 'DEADLINE_EXCEEDED', 'RESOURCE_EXHAUSTED', 'ABORTED']);

export function isRetryableCode(code) {
  return RETRYABLE.has(code);
}

export class RpcError extends Error {
  constructor(code, message, { httpStatus, details, retryable, requestId } = {}) {
    super(message || code);
    this.name = 'RpcError';
    this.code = RPC_STATUS[code] ? code : 'UNKNOWN';
    this.httpStatus = httpStatus ?? codeToHttpStatus(this.code);
    this.retryable = retryable ?? isRetryableCode(this.code);
    if (details !== undefined) this.details = details;
    if (requestId !== undefined) this.requestId = requestId;
  }
}

export function codeToHttpStatus(code) {
  switch (code) {
    case 'OK': return 200;
    case 'INVALID_ARGUMENT': case 'FAILED_PRECONDITION': case 'OUT_OF_RANGE': return 400;
    case 'UNAUTHENTICATED': return 401;
    case 'PERMISSION_DENIED': return 403;
    case 'NOT_FOUND': return 404;
    case 'ALREADY_EXISTS': case 'ABORTED': return 409;
    case 'RESOURCE_EXHAUSTED': return 429;
    case 'CANCELLED': return 499;
    case 'UNIMPLEMENTED': return 501;
    case 'DEADLINE_EXCEEDED': return 504;
    case 'UNAVAILABLE': return 503;
    case 'DATA_LOSS': case 'INTERNAL': case 'UNKNOWN': default: return 500;
  }
}

export function httpStatusToCode(status) {
  switch (status) {
    case 400: return 'INVALID_ARGUMENT';
    case 401: return 'UNAUTHENTICATED';
    case 403: return 'PERMISSION_DENIED';
    case 404: return 'NOT_FOUND';
    case 409: return 'ABORTED';
    case 429: return 'RESOURCE_EXHAUSTED';
    case 501: return 'UNIMPLEMENTED';
    case 502: case 503: return 'UNAVAILABLE';
    case 504: return 'DEADLINE_EXCEEDED';
    default: return status >= 500 ? 'INTERNAL' : 'UNKNOWN';
  }
}
