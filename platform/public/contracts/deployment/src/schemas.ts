import type { AnySchema, ValidateFunction } from 'ajv';
import { createContractAjv } from '#kaiwu/shared/ajv';
import { commonSchemaJson } from '#kaiwu/project-model/core/schemas';
import { authorizationRecordSchemaJson } from '#kaiwu/execution-evidence/schemas';
import common from '../schemas/common.schema.json' with { type: 'json' };
import releaseManifest from '../schemas/release-manifest.schema.json' with { type: 'json' };
import deploymentManifest from '../schemas/deployment-manifest.schema.json' with { type: 'json' };
import cleanupPlan from '../schemas/cleanup-plan.schema.json' with { type: 'json' };
import adapterDescriptor from '../schemas/adapter-descriptor.schema.json' with { type: 'json' };
import authorization from '../schemas/deployment-authorization.schema.json' with { type: 'json' };
import event from '../schemas/deployment-event.schema.json' with { type: 'json' };
import record from '../schemas/deployment-record.schema.json' with { type: 'json' };
import reconciliation from '../schemas/deployment-reconciliation.schema.json' with { type: 'json' };
import anchor from '../schemas/deployment-anchor.schema.json' with { type: 'json' };

const ajv = createContractAjv();

// Only read-only reuse of existing owner-managed schemas; this package never modifies them.
ajv.addSchema(commonSchemaJson as AnySchema);
ajv.addSchema(authorizationRecordSchemaJson as AnySchema);

const deploymentSchemas = {
  common,
  releaseManifest,
  deploymentManifest,
  cleanupPlan,
  adapterDescriptor,
  authorization,
  event,
  record,
  reconciliation,
  anchor,
} as const;

for (const schema of Object.values(deploymentSchemas)) ajv.addSchema(schema as AnySchema);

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
