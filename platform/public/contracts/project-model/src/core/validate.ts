import commonSchemaJson from '../../schemas/common.schema.json' with { type: 'json' };
import projectSchemaJson from '../../schemas/project.schema.json' with { type: 'json' };
import type { AnySchema, ErrorObject, ValidateFunction } from 'ajv';
import type { Diagnostic, Result } from '../../../shared/types/index.js';
import type { ProjectManifest } from '../../types/index.js';
import { createContractAjv } from '../../../shared/src/ajv.ts';
import { negotiateProjectSchema } from './schema-versions.ts';

const ajv = createContractAjv();
ajv.addSchema(commonSchemaJson as AnySchema);
ajv.addSchema(projectSchemaJson as AnySchema);
function requireProjectValidator(): ValidateFunction {
  const validator = ajv.getSchema('urn:kaiwu:schema:project:1');
  if (validator === undefined) throw new Error('Project Model schema registration failed.');
  return validator;
}

const validate = requireProjectValidator();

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

/** Pure in-memory validation against the normative kaiwu.project/1 Schema. */
export function validateProjectManifest(value: unknown): Result<ProjectManifest> {
  // 先协商版本：不认识的版本必须报"版本不支持"，不能让 Schema 校验把它糊成"字段值不符合契约"。
  const negotiation = negotiateProjectSchema(
    typeof value === 'object' && value !== null ? (value as { schema?: unknown }).schema : undefined,
  );
  if (negotiation.kind === 'unsupported') {
    return { ok: false, diagnostics: [negotiation.diagnostic] };
  }
  const versionWarnings: Diagnostic[] = negotiation.kind === 'deprecated' ? [negotiation.diagnostic] : [];

  if (validate(value)) {
    return { ok: true, value: value as ProjectManifest, diagnostics: versionWarnings };
  }

  const diagnostics: Diagnostic[] = (validate.errors ?? []).map((error: ErrorObject): Diagnostic => {
    const pointer = diagnosticPointer(error);
    return {
      code: 'INVALID_SCHEMA',
      severity: 'error',
      message: diagnosticMessage(error),
      ...(pointer === undefined ? {} : { pointer }),
      remediation: '请按照 kaiwu.project/1 契约修正对应字段。',
    };
  });
  diagnostics.sort(compareDiagnostics);
  return { ok: false, diagnostics };
}
