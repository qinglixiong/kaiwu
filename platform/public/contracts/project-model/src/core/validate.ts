import commonSchemaJson from '../../schemas/common.schema.json' with { type: 'json' };
import projectSchemaJson from '../../schemas/project.schema.json' with { type: 'json' };
import type { AnySchema, ErrorObject, ValidateFunction } from 'ajv';
import type { Diagnostic, Result } from '../../../shared/types/index.js';
import type { ProjectManifest } from '../../types/index.js';
import { createContractAjv } from '../../../shared/src/ajv.ts';
import { PROJECT_SCHEMA_VERSIONS, negotiateProjectSchema } from './schema-versions.ts';
import type { ProjectSchemaVersionEntry } from './schema-versions.ts';
import { compareDiagnostics, diagnosticPointer } from '../../../shared/src/diagnostics.ts';

/**
 * 注册表登记的 schemaFile → 随包携带的 schema 原文。
 * 新增版本时在此追加一行静态 import（打包器才能把文件带进产物）；
 * 若是注册表登记了但这里没有，说明资源没随包分发 —— 直接报出来，不要静默回退。
 */
const SCHEMAS_BY_FILE: ReadonlyMap<string, AnySchema> = new Map<string, AnySchema>([
  ['project.schema.json', projectSchemaJson as AnySchema],
]);

const validatorCache = new Map<string, ValidateFunction>();

/** 按 schemaFile 取（并缓存）对应版本的校验器：不同版本各用自己那份 Schema。 */
export function validatorForProjectSchema(schemaFile: string): ValidateFunction {
  const cached = validatorCache.get(schemaFile);
  if (cached !== undefined) return cached;
  const schema = SCHEMAS_BY_FILE.get(schemaFile);
  if (schema === undefined) {
    throw new Error(`注册表登记的 Schema 未随包提供：${schemaFile}`);
  }
  const ajv = createContractAjv();
  ajv.addSchema(commonSchemaJson as AnySchema);
  ajv.addSchema(schema);
  const schemaId = (schema as { $id?: string }).$id;
  const validator = schemaId === undefined ? undefined : ajv.getSchema(schemaId);
  if (validator === undefined) throw new Error(`Project Model schema 注册失败：${schemaFile}`);
  validatorCache.set(schemaFile, validator);
  return validator;
}

function currentEntry(): ProjectSchemaVersionEntry {
  const entry = PROJECT_SCHEMA_VERSIONS.find((item) => item.status === 'current');
  if (entry === undefined) throw new Error('Project Model 注册表缺少 current 版本。');
  return entry;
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
  const entry = negotiation.kind === 'current' || negotiation.kind === 'deprecated' ? negotiation.entry : currentEntry();
  const validate = validatorForProjectSchema(entry.schemaFile);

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
