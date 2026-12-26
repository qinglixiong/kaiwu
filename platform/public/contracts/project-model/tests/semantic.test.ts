import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProjectManifest } from '../types/index.js';
import { readContractFixture } from '../../test-utils/registry.ts';
import { validateProjectReferences } from '../src/core/semantic.ts';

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
    item.code === 'INVALID_CONTRACT_REFERENCE' && item.pointer === '/modules/1/projectContractRefs/0'));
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


test('Project semantic analysis resolves all first-party Project reference families', () => {
  const manifest = projectWithModules();
  manifest.locations = [
    ...manifest.locations,
    {
      locationId: 'package-manifest',
      kind: 'config',
      path: 'apps/web/package.json',
      required: true,
      include: [],
      exclude: [],
    },
    {
      locationId: 'api-contract-file',
      kind: 'contract',
      path: 'contracts/api.json',
      required: true,
      include: [],
      exclude: [],
    },
    {
      locationId: 'build-instructions',
      kind: 'instruction',
      path: 'instructions/build.md',
      required: true,
      include: [],
      exclude: [],
    },
  ];
  manifest.modules[1] = {
    ...manifest.modules[1]!,
    publicInterfaces: [
      { kind: 'project-contract', id: 'api-contract' },
      { kind: 'capability-contract', refId: 'web-api' },
    ],
    projectContractRefs: ['api-contract'],
    provides: ['web-api'],
    consumes: ['logger'],
    targetRefIds: ['node-target'],
    dependencies: [
      {
        id: 'web-core',
        target: { kind: 'module', moduleId: 'core' },
        kind: 'compile',
        optional: false,
        contractRef: { kind: 'project-contract', id: 'api-contract' },
        reason: 'Uses core module',
      },
      {
        id: 'web-logger',
        target: { kind: 'capability', capabilityRefId: 'logger' },
        kind: 'runtime',
        optional: false,
        contractRef: { kind: 'capability-contract', refId: 'logger' },
        reason: 'Uses logging capability',
      },
    ],
  };
  manifest.packages = [{
    packageId: 'web-package',
    name: 'web',
    kind: 'application',
    moduleIds: ['web'],
    manifestLocationId: 'package-manifest',
    profileRefId: 'node-profile',
    projectContractRefs: ['api-contract'],
  }];
  manifest.profileRefs = [{
    refId: 'node-profile',
    profileId: 'node',
    profileVersion: '1.0.0',
    scope: { kind: 'package', id: 'web-package' },
  }];
  manifest.targetRefs = [{
    refId: 'node-target',
    profileRefId: 'node-profile',
    targetId: 'node',
    targetVersion: '1.0.0',
    scope: { kind: 'command', id: 'build-web' },
  }];
  manifest.projectContracts = [{
    id: 'api-contract',
    type: 'json',
    locationId: 'api-contract-file',
    version: '1.0.0',
    owner: 'web',
    consumers: ['web'],
  }];
  manifest.capabilityRefs = [
    { refId: 'web-api', capabilityId: 'kaiwu.web-api', contractVersion: '1.0.0', role: 'provides' },
    { refId: 'logger', capabilityId: 'kaiwu.logger', contractVersion: '1.0.0', role: 'consumes' },
  ];
  manifest.commands = [{
    commandId: 'build-web',
    purpose: 'build',
    runnerRef: { runnerId: 'node', runnerVersion: '1.0.0' },
    workingDirectoryLocationId: 'package-manifest',
    argv: ['npm', 'run', 'build'],
    environmentRefs: ['NODE_ENV'],
    requiredTargetRefId: 'node-target',
    required: true,
  }];
  manifest.environment = [{
    name: 'NODE_ENV',
    valueType: 'string',
    required: true,
    scope: 'build',
  }];
  manifest.instructionRefs = [{
    instructionId: 'build-guide',
    locationId: 'build-instructions',
    scope: 'command',
    targetId: 'build-web',
    priority: 1,
  }];
  manifest.sourcePolicy.languages = [{
    languageRefId: 'typescript',
    language: 'TypeScript',
    locationIds: ['core-src'],
    extensions: ['.ts'],
  }];

  const result = validateProjectReferences(manifest);
  assert.deepEqual(result.diagnostics, []);
});

test('Project semantic validation catches unresolved package, target, command environment and instruction scope references', () => {
  const manifest = projectWithModules();
  manifest.packages = [{
    packageId: 'web-package',
    name: 'web',
    kind: 'application',
    moduleIds: ['missing-module'],
    projectContractRefs: [],
  }];
  manifest.targetRefs = [{
    refId: 'node-target',
    profileRefId: 'missing-profile',
    targetId: 'node',
    targetVersion: '1.0.0',
  }];
  manifest.commands = [{
    commandId: 'build-web',
    purpose: 'build',
    runnerRef: { runnerId: 'node', runnerVersion: '1.0.0' },
    environmentRefs: ['MISSING_ENV'],
    required: true,
  }];
  manifest.instructionRefs = [{
    instructionId: 'build-guide',
    locationId: 'missing-instructions',
    scope: 'command',
    targetId: 'missing-command',
    priority: 1,
  }];
  const result = validateProjectReferences(manifest);
  assert.ok(result.diagnostics.some((item) => item.pointer === '/packages/0/moduleIds/0'));
  assert.ok(result.diagnostics.some((item) => item.pointer === '/targetRefs/0/profileRefId'));
  assert.ok(result.diagnostics.some((item) => item.pointer === '/commands/0/environmentRefs/0'));
  assert.ok(result.diagnostics.some((item) => item.pointer === '/instructionRefs/0/locationId'));
  assert.ok(result.diagnostics.some((item) => item.pointer === '/instructionRefs/0/targetId'));
});


test('Project semantic validation enforces single Location ownership and Project-wide dependency IDs', () => {
  const manifest = projectWithModules();
  manifest.modules[1] = {
    ...manifest.modules[1]!,
    locationIds: ['core-src'],
    dependencies: [{
      id: 'web-core',
      target: { kind: 'module', moduleId: 'core' },
      kind: 'compile',
      optional: false,
      reason: 'Existing edge ID',
    }],
  };
  manifest.modules[0] = {
    ...manifest.modules[0]!,
    dependencies: [{
      id: 'web-core',
      target: { kind: 'module', moduleId: 'web' },
      kind: 'runtime',
      optional: false,
      reason: 'Duplicate edge ID',
    }],
  };
  const result = validateProjectReferences(manifest);
  assert.ok(result.diagnostics.some((item) =>
    item.code === 'INCONSISTENT_LOCATION_OWNERSHIP'
      && item.pointer === '/modules/1/locationIds/0'));
  assert.ok(result.diagnostics.some((item) =>
    item.code === 'DUPLICATE_DEPENDENCY_ID'
      && item.pointer === '/modules/1/dependencies/0/id'));
});

test('Project semantic validation rejects duplicate environment variable names', () => {
  const manifest = projectWithModules();
  manifest.environment = [
    { name: 'NODE_ENV', valueType: 'string', required: true, scope: 'build' },
    { name: 'NODE_ENV', valueType: 'string', required: false, scope: 'runtime' },
  ];
  const result = validateProjectReferences(manifest);
  assert.ok(result.diagnostics.some((item) =>
    item.code === 'DUPLICATE_ENTITY_ID' && item.pointer === '/environment/1/name'));
});
