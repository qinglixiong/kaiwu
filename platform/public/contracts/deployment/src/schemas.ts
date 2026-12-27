import { readFileSync } from 'node:fs';
import type { AnySchema, ValidateFunction } from 'ajv';
import { createContractAjv } from '../../shared/src/ajv.ts';

function readJson(relativePath: string): AnySchema {
  const parsed: unknown = JSON.parse(readFileSync(new URL(relativePath, import.meta.url), 'utf8'));
  return parsed as AnySchema;
}

const ajv = createContractAjv();

// Only read-only reuse of existing owner-managed schemas; this package never modifies them.
ajv.addSchema(readJson('../../project-model/schemas/common.schema.json'));
ajv.addSchema(readJson('../../execution-evidence/schemas/authorization-record.schema.json'));

const deploymentSchemas = {
  common: readJson('../schemas/common.schema.json'),
  releaseManifest: readJson('../schemas/release-manifest.schema.json'),
  deploymentManifest: readJson('../schemas/deployment-manifest.schema.json'),
  cleanupPlan: readJson('../schemas/cleanup-plan.schema.json'),
  adapterDescriptor: readJson('../schemas/adapter-descriptor.schema.json'),
  authorization: readJson('../schemas/deployment-authorization.schema.json'),
  event: readJson('../schemas/deployment-event.schema.json'),
  record: readJson('../schemas/deployment-record.schema.json'),
  reconciliation: readJson('../schemas/deployment-reconciliation.schema.json'),
  anchor: readJson('../schemas/deployment-anchor.schema.json'),
} as const;

for (const schema of Object.values(deploymentSchemas)) ajv.addSchema(schema);

function requireValidator(id: string): ValidateFunction {
  const validator = ajv.getSchema(id);
  if (validator === undefined) throw new Error('Deployment schema registration failed: ' + id);
  return validator;
}

export const deploymentValidators = {
  releaseManifest: requireValidator('urn:kaiwu:schema:release-manifest:1'),
  deploymentManifest: requireValidator('urn:kaiwu:schema:deployment-manifest:1'),
  cleanupPlan: requireValidator('urn:kaiwu:schema:cleanup-plan:1'),
  adapterDescriptor: requireValidator('urn:kaiwu:schema:deploy-adapter:1'),
  authorization: requireValidator('urn:kaiwu:schema:deployment-authorization:1'),
  event: requireValidator('urn:kaiwu:schema:deployment-event:1'),
  record: requireValidator('urn:kaiwu:schema:deployment-record:1'),
  reconciliation: requireValidator('urn:kaiwu:schema:deployment-reconciliation:1'),
  anchor: requireValidator('urn:kaiwu:schema:deployment-anchor:1'),
} as const;
