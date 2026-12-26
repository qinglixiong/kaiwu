import fs from 'node:fs';
import type { AnySchema, ErrorObject, ValidateFunction } from 'ajv';
import type { Diagnostic, Result } from '../../shared/types/index.js';
import type { ProjectManifest } from '../types/index.js';
import { createContractAjv } from '../../shared/src/ajv.ts';

const ajv = createContractAjv();
const commonSchema = JSON.parse(fs.readFileSync(new URL('../schemas/common.schema.json', import.meta.url), 'utf8')) as AnySchema;
const projectSchema = JSON.parse(fs.readFileSync(new URL('../schemas/project.schema.json', import.meta.url), 'utf8')) as AnySchema;
ajv.addSchema(commonSchema);
ajv.addSchema(projectSchema);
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

/** Pure in-memory validation against the normative kaiwu.project/1 Schema. */
export function validateProjectManifest(value: unknown): Result<ProjectManifest> {
  if (validate(value)) {
    return { ok: true, value: value as ProjectManifest, diagnostics: [] };
  }

  const diagnostics: Diagnostic[] = (validate.errors ?? []).map((error: ErrorObject) => ({
    code: 'INVALID_SCHEMA',
    severity: 'error',
    message: 'Project Manifest 结构无效（' + error.keyword + '）。',
    ...(error.instancePath ? { pointer: error.instancePath } : {}),
    remediation: '请按照 kaiwu.project/1 契约修正对应字段。',
  }));
  diagnostics.sort(compareDiagnostics);
  return { ok: false, diagnostics };
}
