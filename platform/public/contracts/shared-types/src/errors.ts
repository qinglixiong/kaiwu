// 统一错误模型：错误码 → 类别 / HTTP 状态 / 可重试性 的唯一映射，外加信封工厂与校验。
// 零依赖、纯声明 + 纯函数。业务侧只认 code，不再各自硬编码状态码与提示语义。
import { ERROR_CODES, type ErrorCode, assertErrorCode } from './ids.ts';

export type ErrorCategory =
  | 'auth'
  | 'validation'
  | 'not-found'
  | 'conflict'
  | 'routing'
  | 'server';

export interface ErrorCodeMeta {
  /** 语义类别：决定调用方如何处理（重新登录 / 修参数 / 改数据 / 重试） */
  readonly category: ErrorCategory;
  /** 该错误在 HTTP 传输层的标准状态码；非 HTTP 适配器可忽略，但不得另造语义 */
  readonly httpStatus: number;
  /** 同一请求原样重发是否有意义（幂等前提下） */
  readonly retryable: boolean;
}

export const ERROR_CODE_META = {
  UNAUTHORIZED: { category: 'auth', httpStatus: 401, retryable: false },
  FORBIDDEN: { category: 'auth', httpStatus: 403, retryable: false },
  VALIDATION_FAILED: { category: 'validation', httpStatus: 422, retryable: false },
  BAD_JSON: { category: 'validation', httpStatus: 400, retryable: false },
  NOT_FOUND: { category: 'not-found', httpStatus: 404, retryable: false },
  CONFLICT: { category: 'conflict', httpStatus: 409, retryable: false },
  METHOD_NOT_ALLOWED: { category: 'routing', httpStatus: 405, retryable: false },
  INTERNAL_ERROR: { category: 'server', httpStatus: 500, retryable: true },
} as const satisfies Record<ErrorCode, ErrorCodeMeta>;

export interface ErrorFieldIssue {
  /** 出问题的字段路径，如 'email' / 'items[0].qty'；整条请求级错误可省略 */
  readonly path?: string;
  readonly message: string;
}

export interface ErrorPayload {
  readonly code: ErrorCode;
  readonly message: string;
  readonly category: ErrorCategory;
  readonly httpStatus: number;
  readonly retryable: boolean;
  /** 字段级明细：仅用于让用户知道"哪一项不对"，不得携带内部堆栈或实现细节 */
  readonly details?: readonly ErrorFieldIssue[];
  /** 便于跨端排查的关联标识；由调用链首端生成，逐层透传 */
  readonly traceId?: string;
}

export interface ErrorEnvelope {
  readonly ok: false;
  readonly error: ErrorPayload;
}

export interface ErrorOptions {
  readonly details?: readonly ErrorFieldIssue[];
  readonly traceId?: string;
  /** 仅在确有更具体语义时覆盖默认状态码（如 502 表示上游故障），跨端一致性由测试守住 */
  readonly httpStatus?: number;
}

/** 由错误码构造统一信封：类别、状态码、可重试性一律取自 ERROR_CODE_META */
export function toErrorEnvelope(code: ErrorCode, message: string, options: ErrorOptions = {}): ErrorEnvelope {
  const meta = ERROR_CODE_META[assertErrorCode(code)];
  if (typeof message !== 'string' || message.trim() === '') {
    throw new TypeError('错误 message 必须是非空字符串');
  }
  return {
    ok: false,
    error: {
      code,
      message,
      category: meta.category,
      httpStatus: options.httpStatus ?? meta.httpStatus,
      retryable: meta.retryable,
      ...(options.details && options.details.length > 0 ? { details: options.details } : {}),
      ...(options.traceId ? { traceId: options.traceId } : {}),
    },
  };
}

/** 结构性校验：只保证信封形状与类目一致，不做业务语义判断 */
export function isErrorEnvelope(value: unknown): value is ErrorEnvelope {
  if (typeof value !== 'object' || value === null) return false;
  const envelope = value as { ok?: unknown; error?: unknown };
  if (envelope.ok !== false) return false;
  const error = envelope.error as Partial<ErrorPayload> | undefined;
  if (typeof error !== 'object' || error === null) return false;
  if (!ERROR_CODES.includes(error.code as ErrorCode)) return false;
  if (typeof error.message !== 'string' || error.message.trim() === '') return false;
  const meta = ERROR_CODE_META[error.code as ErrorCode];
  if (error.category !== meta.category) return false;
  if (error.httpStatus !== meta.httpStatus) return false;
  if (error.retryable !== meta.retryable) return false;
  return true;
}

export function assertErrorEnvelope(value: unknown): ErrorEnvelope {
  if (!isErrorEnvelope(value)) throw new TypeError('不是合法的统一错误信封');
  return value;
}
