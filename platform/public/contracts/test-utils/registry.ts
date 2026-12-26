import fs from 'node:fs';
import path from 'node:path';
import { createContractAjv } from './ajv.ts';

const SCHEMA_PATHS = [
  'platform/public/contracts/project-model/schemas/common.schema.json',
  'platform/public/contracts/project-model/schemas/project.schema.json',
  'platform/public/contracts/project-model/schemas/workspace.schema.json',
  'platform/public/contracts/capability-contract/schemas/common.schema.json',
  'platform/public/contracts/capability-contract/schemas/capability-contract.schema.json',
  'platform/public/contracts/capability-contract/schemas/conformance-suite.schema.json',
  'platform/public/contracts/project-context-snapshot/schemas/project-context-snapshot.schema.json',
  'platform/public/contracts/execution-evidence/schemas/execution-target-reference.schema.json',
  'platform/public/contracts/execution-evidence/schemas/evidence-reference.schema.json',
  'platform/public/contracts/execution-evidence/schemas/conformance-result.schema.json',
] as const;

export function readContractJson<T = unknown>(repoRoot: string, relativePath: string): T {
  return JSON.parse(fs.readFileSync(path.join(repoRoot, relativePath), 'utf8')) as T;
}

export function createContractRegistry(repoRoot: string) {
  const ajv = createContractAjv();
  const schemas = SCHEMA_PATHS.map((schemaPath) => readContractJson<any>(repoRoot, schemaPath));
  for (const schema of schemas) ajv.addSchema(schema);
  return {
    ajv,
    schemas,
    validate(schemaId: string) {
      const validator = ajv.getSchema(schemaId);
      if (!validator) throw new Error('Unknown contract schema: ' + schemaId);
      return validator;
    },
  };
}
