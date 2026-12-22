/**
 * F02 RPC 层 · RFC 9457 Problem Details 序列化/反序列化
 * 权威来源：RFC 9457 Problem Details for HTTP APIs（application/problem+json，字段 type/title/status/detail/instance）
 */
import { RpcError, RPC_STATUS, httpStatusToCode } from './errors.mjs';

/** RpcError → RFC 9457 problem 对象（可直接 JSON 序列化）。 */
export function toProblem(error, { instance } = {}) {
  const isRpc = error instanceof RpcError;
  const code = isRpc ? error.code : 'INTERNAL';
  const status = isRpc ? error.httpStatus : 500;
  const problem = {
    type: 'about:blank',
    title: code,
    status,
    detail: error?.message || code,
    code,
  };
  if (instance !== undefined) problem.instance = instance;
  if (isRpc && error.requestId !== undefined) problem.requestId = error.requestId;
  if (isRpc && error.details !== undefined) problem.errors = error.details;
  return problem;
}

/** RFC 9457 problem 对象 → RpcError（供客户端把 HTTP 错误体还原为统一错误）。 */
export function fromProblem(problem, { requestId } = {}) {
  if (!problem || typeof problem !== 'object' || Array.isArray(problem)) {
    throw new RpcError('UNKNOWN', 'problem 必须是对象', { httpStatus: 500, requestId });
  }
  const httpStatus = Number.isInteger(problem.status) ? problem.status : 500;
  const rawCode = typeof problem.code === 'string' ? problem.code : undefined;
  const code = rawCode && RPC_STATUS[rawCode] ? rawCode : httpStatusToCode(httpStatus);
  const detail = typeof problem.detail === 'string' ? problem.detail : typeof problem.title === 'string' ? problem.title : code;
  return new RpcError(code, detail, {
    httpStatus,
    details: problem.errors,
    requestId: requestId ?? (typeof problem.requestId === 'string' ? problem.requestId : undefined),
  });
}

export const PROBLEM_CONTENT_TYPE = 'application/problem+json';
