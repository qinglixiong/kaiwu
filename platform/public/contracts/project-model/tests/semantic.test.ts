import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProjectManifest } from '../types/index.js';
import { readContractFixture } from '../../test-utils/registry.ts';
import { validateProjectReferences } from '../src/semantic.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../../../');

function projectWithModules(): ProjectManifest {
  const base = readContractFixture<ProjectManifest>(
    REPO,
    'platform/public/contracts/project-model/fixtures/valid/project-minimal.json',
  );
  const moduleA: ProjectManifest['modules'][number] = {
    moduleId: 'core',
    name: 'Core',
    kind: 'library',
    responsibility: 'Core domain logic',
    locationIds: ['core-src'],
    entrypoints: [],
    publicExports: [],
    publicInterfaces: [],
    dependencies: [],
    projectContractRefs: [],
    provides: [],
    consumes: [],
    targetRefIds: [],
    tags: [],
  };
  const moduleB: ProjectManifest['modules'][number] = {
    moduleId: 'web',
    name: 'Web',
    kind: 'application',
    responsibility: 'Web application',
    locationIds: [],
    entrypoints: [],
    publicExports: [],
    publicInterfaces: [],
    dependencies: [{
      id: 'web-core',
      target: { kind: 'module', moduleId: 'core' },
      kind: 'compile',
      optional: false,
      reason: 'Uses core domain logic',
    }],
    projectContractRefs: [],
    provides: [],
    consumes: [],
    targetRefIds: [],
    tags: [],
  };
  const location: ProjectManifest['locations'][number] = {
    locationId: 'core-src',
    kind: 'source',
    path: 'packages/core/src',
    required: true,
    include: [],
    exclude: [],
    ownerModuleId: 'core',
  };
  return { ...base, modules: [moduleA, moduleB], locations: [location] };
}

test('Project semantic reference validation accepts a complete local module relation', () => {
  const result = validateProjectReferences(projectWithModules());
  assert.deepEqual(result.diagnostics, []);
  assert.equal(result.indexes.modules.size, 2);
  assert.equal(result.indexes.locations.size, 1);
});

test('Project semantic validation reports duplicate entity IDs at the exact ID field', () => {
  const manifest = projectWithModules();
  manifest.modules = [manifest.modules[0]!, { ...manifest.modules[1]!, moduleId: 'core' }];
  const result = validateProjectReferences(manifest);
  assert.ok(result.diagnostics.some((item) =>
    item.code === 'DUPLICATE_ENTITY_ID' && item.pointer === '/modules/1/moduleId'));
});

test('Project semantic validation reports unresolved references and inconsistent location ownership', () => {
  const manifest = projectWithModules();
  manifest.modules[1] = {
    ...manifest.modules[1]!,
    locationIds: ['missing-location'],
    projectContractRefs: ['missing-contract'],
  };
  const result = validateProjectReferences(manifest);
  assert.ok(result.diagnostics.some((item) =>
    item.code === 'UNRESOLVED_REFERENCE' && item.pointer === '/modules/1/locationIds/0'));
  assert.ok(result.diagnostics.some((item) =>
    item.code === 'UNRESOLVED_REFERENCE' && item.pointer === '/modules/1/projectContractRefs/0'));
});

test('Project semantic validation rejects local dependency targets that do not exist', () => {
  const manifest = projectWithModules();
  manifest.modules[1] = {
    ...manifest.modules[1]!,
    dependencies: [{
      id: 'missing-edge',
      target: { kind: 'module', moduleId: 'missing-module' },
      kind: 'runtime',
      optional: false,
      reason: 'Invalid local reference',
    }],
  };
  const result = validateProjectReferences(manifest);
  assert.ok(result.diagnostics.some((item) =>
    item.code === 'UNRESOLVED_REFERENCE'
      && item.pointer === '/modules/1/dependencies/0/target/moduleId'));
});

test('Project semantic validation enforces capability reference roles', () => {
  const manifest = projectWithModules();
  manifest.capabilityRefs = [{
    refId: 'cache-provider',
    capabilityId: 'kaiwu.cache',
    contractVersion: '1.0.0',
    role: 'consumes',
  }];
  manifest.modules[0] = {
    ...manifest.modules[0]!,
    provides: ['cache-provider'],
  };
  const result = validateProjectReferences(manifest);
  assert.ok(result.diagnostics.some((item) =>
    item.code === 'INVALID_CAPABILITY_ROLE' && item.pointer === '/modules/0/provides/0'));
});
