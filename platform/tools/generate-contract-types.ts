#!/usr/bin/env node
/**
 * Generate runtime schema literals and compile-time domain types from normative JSON Schemas.
 * JSON Schema remains the only hand-authored structural source of truth.
 *
 * Resource-local `$ref` normalization: a `#/$defs/...` pointer is only meaningful relative to the
 * schema resource that declares it. The type projector (`json-schema-to-ts`) resolves such pointers
 * against the root schema it is handed, so a pointer that travels inside a *referenced* schema would
 * resolve against the wrong resource and collapse to `never`. Every local `$ref` is therefore emitted
 * as the absolute `${$id}#/...` form and each schema is registered as its own reference. This is a
 * type-projection concern only: runtime validation keeps using the unmodified schema files directly.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CHECK = process.argv.includes('--check');
const PACKAGES: Array<{ name: string; schemas: Array<[string, string, string]> }> = [
  {
    name: 'shared',
    schemas: [
      ['DiagnosticSchema', 'Diagnostic', 'platform/public/contracts/shared/diagnostic.schema.json'],
      ['SourceReferenceSchema', 'SourceReference', 'platform/public/contracts/shared/source-reference.schema.json'],
    ],
  },

  {
    name: 'model-system',
    schemas: [
      ['ModelSystemCommonSchema', 'ModelSystemCommon', 'platform/public/contracts/model-system/schemas/common.schema.json'],
      ['RealizationsDocumentSchema', 'RealizationsDocument', 'platform/public/contracts/model-system/schemas/realizations.schema.json'],
      ['TargetConfigSchema', 'TargetConfig', 'platform/public/contracts/model-system/schemas/target-config.schema.json'],
      ['ProductModelDocumentSchema', 'ProductModelDocument', 'platform/public/contracts/model-system/schemas/product-model.schema.json'],
      ['ModelControlledManifestSchema', 'ModelControlledManifestDocument', 'platform/public/contracts/model-system/schemas/model-controlled-manifest.schema.json'],
    ],
  },
  {
    name: 'project-model',
    schemas: [
      ['ProjectModelCommonSchema', 'ProjectModelCommon', 'platform/public/contracts/project-model/schemas/common.schema.json'],
      ['ProjectSchema', 'Project', 'platform/public/contracts/project-model/schemas/project.schema.json'],
      ['WorkspaceSchema', 'Workspace', 'platform/public/contracts/project-model/schemas/workspace.schema.json'],
    ],
  },
  {
    name: 'capability-contract',
    schemas: [
      ['CapabilityContractCommonSchema', 'CapabilityContractCommon', 'platform/public/contracts/capability-contract/schemas/common.schema.json'],
      ['CapabilityContractSchema', 'CapabilityContract', 'platform/public/contracts/capability-contract/schemas/capability-contract.schema.json'],
      ['ConformanceSuiteSchema', 'ConformanceSuite', 'platform/public/contracts/capability-contract/schemas/conformance-suite.schema.json'],
    ],
  },
  {
    name: 'project-context-snapshot',
    schemas: [
      ['ProjectModelCommonSchema', 'ProjectModelCommon', 'platform/public/contracts/project-model/schemas/common.schema.json'],
      ['CapabilityContractCommonSchema', 'CapabilityContractCommon', 'platform/public/contracts/capability-contract/schemas/common.schema.json'],
      ['SourceReferenceSchema', 'SourceReference', 'platform/public/contracts/shared/source-reference.schema.json'],
      ['ProjectContextSnapshotSchema', 'ProjectContextSnapshot', 'platform/public/contracts/project-context-snapshot/schemas/project-context-snapshot.schema.json'],
    ],
  },
  {
    name: 'execution-evidence',
    schemas: [
      ['ProjectModelCommonSchema', 'ProjectModelCommon', 'platform/public/contracts/project-model/schemas/common.schema.json'],
      ['ProjectSchema', 'Project', 'platform/public/contracts/project-model/schemas/project.schema.json'],
      ['CapabilityContractCommonSchema', 'CapabilityContractCommon', 'platform/public/contracts/capability-contract/schemas/common.schema.json'],
      ['ExecutionTargetReferenceSchema', 'ExecutionTargetReference', 'platform/public/contracts/execution-evidence/schemas/execution-target-reference.schema.json'],
      ['EvidenceReferenceSchema', 'EvidenceReference', 'platform/public/contracts/execution-evidence/schemas/evidence-reference.schema.json'],
      ['ConformanceResultSchema', 'ConformanceResult', 'platform/public/contracts/execution-evidence/schemas/conformance-result.schema.json'],
    ],
  },
  {
    name: 'host-capability',
    schemas: [
      ['HostCapabilityCommonSchema', 'HostCapabilityCommon', 'platform/public/contracts/host-capability/schemas/common.schema.json'],
      ['HostCapabilityProfileSchema', 'HostCapabilityProfile', 'platform/public/contracts/host-capability/schemas/host-capability.schema.json'],
      ['CapabilityKeysCatalogSchema', 'CapabilityKeysCatalog', 'platform/public/contracts/host-capability/schemas/capability-keys.schema.json'],
      ['FeatureKeysRegistrySchema', 'FeatureKeysRegistry', 'platform/public/contracts/host-capability/schemas/feature-keys.schema.json'],
      ['ProtocolRegistrySchema', 'ProtocolRegistry', 'platform/public/contracts/host-capability/schemas/protocol-registry.schema.json'],
      ['SecurityConstraintRegistrySchema', 'SecurityConstraintRegistry', 'platform/public/contracts/host-capability/schemas/security-constraint-registry.schema.json'],
    ],
  },
  {
    name: 'deployment',
    schemas: [
      ['ProjectModelCommonSchema', 'ProjectModelCommon', 'platform/public/contracts/project-model/schemas/common.schema.json'],
      ['AuthorizationRecordSchema', 'AuthorizationRecord', 'platform/public/contracts/execution-evidence/schemas/authorization-record.schema.json'],
      ['DeploymentCommonSchema', 'DeploymentCommon', 'platform/public/contracts/deployment/schemas/common.schema.json'],
      ['ReleaseManifestSchema', 'ReleaseManifest', 'platform/public/contracts/deployment/schemas/release-manifest.schema.json'],
      ['DeploymentManifestSchema', 'DeploymentManifest', 'platform/public/contracts/deployment/schemas/deployment-manifest.schema.json'],
      ['CleanupPlanSchema', 'CleanupPlan', 'platform/public/contracts/deployment/schemas/cleanup-plan.schema.json'],
      ['AdapterDescriptorSchema', 'AdapterDescriptor', 'platform/public/contracts/deployment/schemas/adapter-descriptor.schema.json'],
      ['DeploymentAuthorizationSchema', 'DeploymentAuthorization', 'platform/public/contracts/deployment/schemas/deployment-authorization.schema.json'],
      ['DeploymentEventSchema', 'DeploymentEvent', 'platform/public/contracts/deployment/schemas/deployment-event.schema.json'],
      ['DeploymentRecordSchema', 'DeploymentRecord', 'platform/public/contracts/deployment/schemas/deployment-record.schema.json'],
      ['DeploymentReconciliationSchema', 'DeploymentReconciliation', 'platform/public/contracts/deployment/schemas/deployment-reconciliation.schema.json'],
      ['DeploymentAnchorSchema', 'DeploymentAnchor', 'platform/public/contracts/deployment/schemas/deployment-anchor.schema.json'],
    ],
  },
];

/** Rewrite every resource-local `$ref` (`#/...`) into the absolute `${$id}#/...` form. */
function absolutizeResourceRefs(schema: Record<string, unknown>, source: string): Record<string, unknown> {
  const id = schema.$id;
  if (typeof id !== 'string' || id.length === 0) {
    throw new Error('Schema is missing a string $id: ' + source);
  }
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(walk);
    if (value === null || typeof value !== 'object') return value;
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      out[key] = key === '$ref' && typeof child === 'string' && child.startsWith('#')
        ? id + child
        : walk(child);
    }
    return out;
  };
  return walk(schema) as Record<string, unknown>;
}

let failed = false;
for (const pkg of PACKAGES) {
  const loaded = pkg.schemas.map(([schemaName, typeName, relativePath]) => {
    const schema = JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), 'utf8')) as Record<string, unknown>;
    return { schemaName, typeName, schema: absolutizeResourceRefs(schema, relativePath) };
  });
  const chunks = [
    '// Generated by platform/tools/generate-contract-types.ts. DO NOT EDIT.',
    "import type { FromSchema } from 'json-schema-to-ts';",
  ];
  for (const item of loaded) {
    chunks.push('export const ' + item.schemaName + ' = ' + JSON.stringify(item.schema, null, 2) + ' as const;');
  }
  for (const item of loaded) {
    // Every schema is its own reference too, because its local `$ref`s are now absolute and must
    // resolve back into the same resource.
    const references = [
      ...loaded.filter((candidate) => candidate.schemaName !== item.schemaName),
      item,
    ];
    const options = references.length
      ? ', { references: [' + references.map((candidate) => 'typeof ' + candidate.schemaName).join(', ') + '] }'
      : '';
    chunks.push('export type ' + item.typeName + ' = FromSchema<typeof ' + item.schemaName + options + '>;');
  }
  const expected = chunks.join('\n\n') + '\n';
  const output = path.join(ROOT, 'platform/public/contracts', pkg.name, 'types/schema-literals.generated.ts');
  if (CHECK) {
    const actual = fs.existsSync(output) ? fs.readFileSync(output, 'utf8') : '';
    if (actual !== expected) {
      console.error('Generated schema/type drift: ' + path.relative(ROOT, output));
      failed = true;
    }
  } else {
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, expected, 'utf8');
    console.log('Generated ' + path.relative(ROOT, output));
  }
}
if (failed) process.exit(1);
if (CHECK) console.log('Generated schema literals and TypeScript types are in sync.');
