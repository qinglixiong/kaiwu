export type ErrorCode = 'UNAUTHORIZED' | 'FORBIDDEN' | 'VALIDATION_FAILED' | 'NOT_FOUND' | 'CONFLICT' | 'BAD_JSON' | 'METHOD_NOT_ALLOWED' | 'INTERNAL_ERROR';
export type StoreKind = 'file' | 'sqlite';
export type SyncState = 'pending' | 'synced' | 'conflict';
export interface Entity { id: string; userId?: string; tenantId?: string; version?: number; syncState?: SyncState; }
export interface ApiOk<T> { ok: true; data: T; }
export type ErrorCategory = 'auth' | 'validation' | 'not-found' | 'conflict' | 'routing' | 'server';
export interface ErrorCodeMeta { category: ErrorCategory; httpStatus: number; retryable: boolean; }
export declare const ERROR_CODE_META: Record<ErrorCode, ErrorCodeMeta>;
export interface ErrorFieldIssue { path?: string; message: string; }
export interface ErrorPayload { code: ErrorCode; message: string; category: ErrorCategory; httpStatus: number; retryable: boolean; details?: readonly ErrorFieldIssue[]; traceId?: string; }
export interface ErrorEnvelope { ok: false; error: ErrorPayload; }
export interface ErrorOptions { details?: readonly ErrorFieldIssue[]; traceId?: string; httpStatus?: number; }
/** 历史名，语义等同 ErrorEnvelope；新代码直接用 ErrorEnvelope */
export type ApiErrorBody = ErrorEnvelope;
export interface ListQuery { where?: Record<string, unknown>; orderBy?: { field: string; direction: 'asc' | 'desc' }; limit?: number; offset?: number; cursor?: string; }
export interface Page<T> { rows: T[]; nextCursor?: string; }
export interface SaveOptions { expectVersion?: number; }
/** 技术中立端口声明：业务只认插座，不认文件/SQL/HTTP 具体适配器 */
export interface DataSource<T extends Entity> {
  get(id: string): Promise<T | null>;
  list(query?: ListQuery): Promise<Page<T>>;
  save(entity: T, options?: SaveOptions): Promise<T>;
  remove(id: string): Promise<void>;
  transaction?<R>(work: (tx: DataSource<T>) => Promise<R>): Promise<R>;
}
export declare const ERROR_CODES: readonly ErrorCode[];
export declare function isValidEntityId(id: unknown): boolean;
export declare function assertEntityId(id: unknown): string;
export declare function isErrorCode(code: unknown): code is ErrorCode;
export declare function assertErrorCode(code: unknown): ErrorCode;
export declare function toErrorEnvelope(code: ErrorCode, message: string, options?: ErrorOptions): ErrorEnvelope;
export declare function isErrorEnvelope(value: unknown): value is ErrorEnvelope;
export declare function assertErrorEnvelope(value: unknown): ErrorEnvelope;
