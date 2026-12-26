import authorizationRecordSchemaJson from '../schemas/authorization-record.schema.json' with { type: 'json' };
import executionEvidenceSchemaJson from '../schemas/execution-evidence.schema.json' with { type: 'json' };
import type { AnySchema, ErrorObject, ValidateFunction } from 'ajv';
import type { Diagnostic, Result } from '../../shared/types/index.js';
import { createContractAjv } from '../../shared/src/ajv.ts';
import type { AuthorizationRecord, ExecutionEvidenceRecord } from '../types/index.js';

const ajv = createContractAjv();
ajv.addSchema(executionEvidenceSchemaJson as AnySchema);
ajv.addSchema(authorizationRecordSchemaJson as AnySchema);

function requireValidator(id: string): ValidateFunction {
  const validator = ajv.getSchema(id);
  if (validator === undefined) throw new Error('Execution evidence schema registration failed: ' + id);
  return validator;
}

const validateEvidenceSchema = requireValidator('urn:kaiwu:schema:execution-evidence:1');
const validateAuthorizationSchema = requireValidator('urn:kaiwu:schema:authorization-record:1');

export interface ValidationOptions {
  /** Reference clock for authorization windows; defaults to the current time. */
  readonly now?: Date | string;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareDiagnostics(a: Diagnostic, b: Diagnostic): number {
  return compareText(a.pointer ?? '', b.pointer ?? '')
    || compareText(a.code, b.code)
    || compareText(a.message, b.message);
}

function pointerOf(error: ErrorObject): string | undefined {
  let pointer = error.instancePath;
  const params = error.params as Record<string, unknown>;
  const property = error.keyword === 'required'
    ? params.missingProperty
    : error.keyword === 'additionalProperties'
      ? params.additionalProperty
      : undefined;
  if (typeof property === 'string') pointer += '/' + property.replace(/~/g, '~0').replace(/\//g, '~1');
  return pointer || undefined;
}

function messageOf(error: ErrorObject): string {
  switch (error.keyword) {
    case 'required': return '缺少必填字段。';
    case 'additionalProperties': return '包含契约未定义的字段。';
    case 'type': return '字段类型不符合契约。';
    case 'enum':
    case 'const': return '字段值不符合契约。';
    case 'pattern': return '字段格式不符合契约。';
    case 'format': return '字段格式不符合契约。';
    case 'minLength':
    case 'minItems': return '字段长度或条目数不足。';
    case 'not': return '字段组合不符合契约。';
    default: return '字段不符合契约（' + error.keyword + '）。';
  }
}

function schemaFailure<T>(validate: ValidateFunction, value: unknown, schemaName: string): Result<T> {
  const diagnostics: Diagnostic[] = (validate.errors ?? []).map((error: ErrorObject): Diagnostic => {
    const pointer = pointerOf(error);
    return {
      code: 'INVALID_SCHEMA',
      severity: 'error',
      message: messageOf(error),
      ...(pointer === undefined ? {} : { pointer }),
      remediation: '请按照 ' + schemaName + ' 契约修正对应字段。',
    };
  });
  diagnostics.sort(compareDiagnostics);
  return { ok: false, diagnostics };
}

function diagnostic(code: string, message: string, pointer?: string): Diagnostic {
  return {
    code,
    severity: 'error',
    message,
    ...(pointer === undefined ? {} : { pointer }),
  };
}

function finish<T>(value: T, diagnostics: Diagnostic[]): Result<T> {
  if (diagnostics.length === 0) return { ok: true, value, diagnostics: [] };
  const unique = new Map<string, Diagnostic>();
  for (const item of diagnostics) unique.set((item.pointer ?? '') + '\0' + item.code + '\0' + item.message, item);
  return { ok: false, diagnostics: [...unique.values()].sort(compareDiagnostics) };
}

function parseInstant(value: string): number | undefined {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function resolveNow(now: Date | string | undefined): number | undefined {
  if (now === undefined) return Date.now();
  const parsed = typeof now === 'string' ? parseInstant(now) : now.getTime();
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Structural validation against kaiwu.execution-evidence/1 only; no cross-field claims are inferred. */
export function validateExecutionEvidenceSchema(value: unknown): Result<ExecutionEvidenceRecord> {
  if (validateEvidenceSchema(value)) return { ok: true, value: value as ExecutionEvidenceRecord, diagnostics: [] };
  return schemaFailure<ExecutionEvidenceRecord>(validateEvidenceSchema, value, 'kaiwu.execution-evidence/1');
}

/**
 * Validate an execution evidence record and reject claims that are not backed by head SHA + command results.
 * - `passed` requires commitSha, executedAt and at least one passed command with exitCode 0.
 * - `ci.result=passed` requires ci.headSha matching commitSha and non-empty passed command results.
 * - A passed evidence record cannot coexist with a failed CI result, and vice versa for failed/not-run evidence.
 */
export function checkExecutionEvidence(value: unknown, _options: ValidationOptions = {}): Result<ExecutionEvidenceRecord> {
  const structural = validateExecutionEvidenceSchema(value);
  if (!structural.ok) return structural;
  const record = structural.value;
  const diagnostics: Diagnostic[] = [];
  const commands = record.commands;

  commands.forEach((command, index) => {
    if (command.status === 'passed' && command.exitCode !== 0) {
      diagnostics.push(diagnostic('COMMAND_EXIT_CODE_INCONSISTENT', '命令状态为 passed，但 exitCode 不是 0。', '/commands/' + index + '/exitCode'));
    }
    if (command.status === 'failed' && command.exitCode === 0) {
      diagnostics.push(diagnostic('COMMAND_EXIT_CODE_INCONSISTENT', '命令状态为 failed，但 exitCode 为 0。', '/commands/' + index + '/exitCode'));
    }
  });

  if (record.result === 'passed') {
    if (record.commitSha === undefined) {
      diagnostics.push(diagnostic('EVIDENCE_COMMIT_SHA_MISSING', '证据声称 passed，但没有绑定 commitSha（head SHA）。', '/commitSha'));
    }
    if (record.executedAt === undefined) {
      diagnostics.push(diagnostic('EVIDENCE_EXECUTED_AT_MISSING', '证据声称 passed，但没有执行时间 executedAt。', '/executedAt'));
    }
    if (commands.length === 0) {
      diagnostics.push(diagnostic('EVIDENCE_COMMANDS_MISSING', '证据声称 passed，但没有命令执行结果。', '/commands'));
    }
    commands.forEach((command, index) => {
      if (command.status !== 'passed' || command.exitCode !== 0) {
        diagnostics.push(diagnostic('EVIDENCE_PASSED_WITH_NON_PASSED_COMMAND', '证据声称 passed，但存在未通过或未执行的命令。', '/commands/' + index));
      }
    });
  }

  if (record.result === 'failed' && !commands.some((command) => command.status === 'failed')) {
    diagnostics.push(diagnostic('FAILED_WITHOUT_FAILED_COMMAND', '证据声称 failed，但没有失败命令记录。', '/commands'));
  }

  if (record.ci !== undefined) {
    const ci = record.ci;
    if (ci.headSha !== undefined && record.commitSha === undefined) {
      diagnostics.push(diagnostic('EVIDENCE_COMMIT_SHA_MISSING', 'CI 声明了 headSha，但证据本身没有 commitSha。', '/commitSha'));
    }
    if (ci.headSha !== undefined && record.commitSha !== undefined && ci.headSha !== record.commitSha) {
      diagnostics.push(diagnostic('CI_HEAD_SHA_MISMATCH', 'CI headSha 与证据 commitSha 不一致；CI 结果不能证明当前提交。', '/ci/headSha'));
    }
    if (ci.result === 'passed') {
      if (ci.headSha === undefined) {
        diagnostics.push(diagnostic('CI_HEAD_SHA_MISSING', 'CI 声称 passed，但没有 headSha。', '/ci/headSha'));
      }
      if (record.commitSha === undefined) {
        diagnostics.push(diagnostic('EVIDENCE_COMMIT_SHA_MISSING', 'CI 声称 passed，但证据没有绑定 commitSha。', '/commitSha'));
      }
      if (commands.length === 0) {
        diagnostics.push(diagnostic('CI_COMMANDS_MISSING', 'CI 声称 passed，但没有命令执行结果。', '/commands'));
      }
      commands.forEach((command, index) => {
        if (command.status !== 'passed' || command.exitCode !== 0) {
          diagnostics.push(diagnostic('CI_COMMANDS_NOT_PASSED', 'CI 声称 passed，但存在未通过或未执行的命令。', '/commands/' + index));
        }
      });
      if (record.result === 'failed' || record.result === 'not-run') {
        diagnostics.push(diagnostic('CI_EVIDENCE_RESULT_CONFLICT', 'CI 声称 passed，但证据总体结果为 failed 或 not-run。', '/result'));
      }
    }
    if (record.result === 'passed' && ci.result === 'failed') {
      diagnostics.push(diagnostic('EVIDENCE_PASSED_WITH_FAILED_CI', '证据总体声称 passed，但 CI 结果为 failed。', '/ci/result'));
    }
  }

  return finish(record, diagnostics);
}

/** Structural validation against kaiwu.authorization-record/1 only. */
export function validateAuthorizationRecordSchema(value: unknown): Result<AuthorizationRecord> {
  if (validateAuthorizationSchema(value)) return { ok: true, value: value as AuthorizationRecord, diagnostics: [] };
  return schemaFailure<AuthorizationRecord>(validateAuthorizationSchema, value, 'kaiwu.authorization-record/1');
}

/**
 * Validate an authorization record including approval identity, scope shape and time window.
 * - `approvedBy` cannot be the acting agent/service itself (self-approval is rejected).
 * - `expiresAt` must be after `grantedAt`; the record must be valid at `options.now` (default: current time).
 * - A record revoked at or before `now` is rejected.
 */
export function checkAuthorizationRecord(value: unknown, options: ValidationOptions = {}): Result<AuthorizationRecord> {
  const structural = validateAuthorizationRecordSchema(value);
  if (!structural.ok) return structural;
  const record = structural.value;
  const diagnostics: Diagnostic[] = [];

  if (record.actor.kind !== 'human' && record.actor.id === record.approvedBy.id) {
    diagnostics.push(diagnostic('SELF_APPROVAL_FORBIDDEN', 'Agent/service 不能批准自己的授权记录；approvedBy 必须是独立批准人。', '/approvedBy/id'));
  }

  const grantedAt = parseInstant(record.grantedAt);
  const expiresAt = parseInstant(record.expiresAt);
  const now = resolveNow(options.now);
  if (grantedAt === undefined) diagnostics.push(diagnostic('AUTHORIZATION_TIME_INVALID', 'grantedAt 不是可解析的时间。', '/grantedAt'));
  if (expiresAt === undefined) diagnostics.push(diagnostic('AUTHORIZATION_TIME_INVALID', 'expiresAt 不是可解析的时间。', '/expiresAt'));
  if (now === undefined) diagnostics.push(diagnostic('VALIDATION_CLOCK_INVALID', '校验参考时间 now 不是可解析的时间。', undefined));
  if (grantedAt !== undefined && expiresAt !== undefined && expiresAt <= grantedAt) {
    diagnostics.push(diagnostic('AUTHORIZATION_WINDOW_INVALID', 'expiresAt 必须晚于 grantedAt。', '/expiresAt'));
  }
  if (now !== undefined && grantedAt !== undefined && now < grantedAt) {
    diagnostics.push(diagnostic('AUTHORIZATION_NOT_YET_VALID', '授权记录尚未生效（当前时间早于 grantedAt）。', '/grantedAt'));
  }
  if (now !== undefined && expiresAt !== undefined && now >= expiresAt) {
    diagnostics.push(diagnostic('AUTHORIZATION_EXPIRED', '授权记录已过期（当前时间不早于 expiresAt）。', '/expiresAt'));
  }
  if (record.revokedAt !== undefined) {
    const revokedAt = parseInstant(record.revokedAt);
    if (revokedAt === undefined) {
      diagnostics.push(diagnostic('AUTHORIZATION_TIME_INVALID', 'revokedAt 不是可解析的时间。', '/revokedAt'));
    } else if (grantedAt !== undefined && revokedAt < grantedAt) {
      diagnostics.push(diagnostic('AUTHORIZATION_REVOCATION_INVALID', 'revokedAt 不能早于 grantedAt。', '/revokedAt'));
    } else if (now !== undefined && revokedAt <= now) {
      diagnostics.push(diagnostic('AUTHORIZATION_REVOKED', '授权记录已被撤销。', '/revokedAt'));
    }
  }

  return finish(record, diagnostics);
}
