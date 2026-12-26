/**
 * Stable machine-readable failures for the workspace/project management CLI.
 * Exit codes are part of the CLI contract: 0 success, 1 failed, 2 usage, 3 conflict.
 */
export type ManagerExitCode = 1 | 2 | 3;

export class ManagerError extends Error {
  readonly code: string;
  readonly exitCode: ManagerExitCode;
  readonly details: Record<string, unknown> | undefined;

  constructor(code: string, message: string, exitCode: ManagerExitCode = 1, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ManagerError';
    this.code = code;
    this.exitCode = exitCode;
    this.details = details;
  }
}

export function usageError(message: string, details?: Record<string, unknown>): ManagerError {
  return new ManagerError('USAGE_INVALID_ARGUMENT', message, 2, details);
}

export function conflictError(code: string, message: string, details?: Record<string, unknown>): ManagerError {
  return new ManagerError(code, message, 3, details);
}

export function failure(code: string, message: string, details?: Record<string, unknown>): ManagerError {
  return new ManagerError(code, message, 1, details);
}

export function isErrno(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: unknown }).code === code;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
