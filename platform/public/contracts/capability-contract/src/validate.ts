import commonSchemaJson from '../schemas/common.schema.json' with { type: 'json' };
import contractSchemaJson from '../schemas/capability-contract.schema.json' with { type: 'json' };
import suiteSchemaJson from '../schemas/conformance-suite.schema.json' with { type: 'json' };
import type { AnySchema, ErrorObject, ValidateFunction } from 'ajv';
import type { Diagnostic, Result } from '../../shared/types/index.js';
import type { CapabilityContract, ConformanceSuite } from '../types/index.js';
import { createContractAjv } from '../../shared/src/ajv.ts';

const ajv = createContractAjv();
ajv.addSchema(commonSchemaJson as AnySchema);
ajv.addSchema(contractSchemaJson as AnySchema);
ajv.addSchema(suiteSchemaJson as AnySchema);

function requireValidator(reference: string, label: string): ValidateFunction {
  const validator = ajv.getSchema(reference);
  if (validator === undefined) throw new Error(`${label} schema registration failed.`);
  return validator;
}

const validateContract = requireValidator('urn:kaiwu:schema:capability-contract:1', 'Capability Contract');
const validateSuite = requireValidator('urn:kaiwu:schema:conformance-suite:1', 'Conformance Suite');

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareDiagnostics(a: Diagnostic, b: Diagnostic): number {
  return compareText(a.pointer ?? '', b.pointer ?? '')
    || compareText(a.code, b.code)
    || compareText(a.message, b.message);
}

function diagnosticPointer(error: ErrorObject): string | undefined {
  let pointer = error.instancePath;
  const params = error.params as Record<string, unknown>;
  const property = error.keyword === 'required'
    ? params.missingProperty
    : error.keyword === 'additionalProperties'
      ? params.additionalProperty
      : undefined;
  if (typeof property === 'string') {
    pointer += '/' + property.replace(/~/g, '~0').replace(/\//g, '~1');
  }
  return pointer || undefined;
}

function diagnosticMessage(error: ErrorObject): string {
  switch (error.keyword) {
    case 'required': return '缺少必填字段。';
    case 'additionalProperties': return '包含契约未定义的字段。';
    case 'type': return '字段类型不符合契约。';
    case 'enum':
    case 'const': return '字段值不符合契约。';
    default: return '字段不符合契约（' + error.keyword + '）。';
  }
}

function toDiagnostics(errors: readonly ErrorObject[] | null | undefined, code: string, remediation: string): Diagnostic[] {
  return (errors ?? []).map((error): Diagnostic => {
    const pointer = diagnosticPointer(error);
    return {
      code,
      severity: 'error',
      message: diagnosticMessage(error),
      ...(pointer === undefined ? {} : { pointer }),
      remediation,
    };
  }).sort(compareDiagnostics);
}

/** Pure in-memory validation against the normative kaiwu.capability-contract/1 Schema. */
export function validateCapabilityContract(value: unknown): Result<CapabilityContract> {
  if (validateContract(value)) {
    return { ok: true, value: value as CapabilityContract, diagnostics: [] };
  }
  return {
    ok: false,
    diagnostics: toDiagnostics(validateContract.errors, 'INVALID_CAPABILITY_SCHEMA', '请按照 kaiwu.capability-contract/1 契约修正对应字段。'),
  };
}

/** Pure in-memory validation against the normative kaiwu.conformance-suite/1 Schema. */
export function validateConformanceSuite(value: unknown): Result<ConformanceSuite> {
  if (validateSuite(value)) {
    return { ok: true, value: value as ConformanceSuite, diagnostics: [] };
  }
  return {
    ok: false,
    diagnostics: toDiagnostics(validateSuite.errors, 'INVALID_CONFORMANCE_SUITE_SCHEMA', '请按照 kaiwu.conformance-suite/1 契约修正对应字段。'),
  };
}
