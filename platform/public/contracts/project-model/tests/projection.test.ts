import test from 'node:test';
import assert from 'node:assert/strict';
import type { ProjectManifest } from '../types/index.js';
import { projectEngineeringFacts } from '../src/core/projection.ts';
import type { ResolvedLocations } from '../src/node/locations.ts';

function projectId(suffix: string): string {
  return ['018f0000', '0000', '7000', '8000', suffix.padStart(12, '0')].join('-');
}

function moduleOf(
  moduleId: string,
  overrides: Partial<ProjectManifest['modules'][number]> = {},
): ProjectManifest['modules'][number] {
  return {
    moduleId,
    name: moduleId,
    kind: 'library',
    responsibility: 'Projection test module',
    locationIds: [],
    entrypoints: [],
    publicExports: [],
    publicInterfaces: [],
    dependencies: [],
    projectContractRefs: [],
    provides: [],
    consumes: [],
    targetRefIds: [],
    tags: [],
    ...overrides,
  };
}

function manifest(): ProjectManifest {
  return {
    schema: 'kaiwu.project/1',
    projectId: projectId('1'),
    name: 'Projection Fixture',
    kind: 'application',
    repository: {
      provider: 'github',
      canonicalUrl: 'https://github.com/kaiwu-fixture/projection',
      observedCommit: '0123456789abcdef0123456789abcdef01234567',
    },
    workspaceRef: { workspaceId: projectId('2') },
    modules: [
      moduleOf('zeta-module', {
        locationIds: ['src', 'docs'],
        provides: ['cap-web'],
        entrypoints: ['src/zeta.ts', 'src/alpha.ts'],
        dependencies: [{
          id: 'zeta-depends-alph',
          target: { kind: 'module', moduleId: 'alpha-module' },
          kind: 'compile',
          optional: false,
          reason: 'Projection determinism check',
        }],
      }),
      moduleOf('alpha-module', {
        locationIds: ['src'],
        consumes: ['cap-log'],
        entrypoints: ['src/alpha.ts'],
      }),
    ],
    packages: [
      {
        packageId: 'zeta-package',
        name: 'Zeta',
        kind: 'application',
        moduleIds: ['zeta-module', 'alpha-module'],
        manifestLocationId: 'root',
        projectContractRefs: [],
      },
      {
        packageId: 'alpha-package',
        name: 'Alpha',
        kind: 'library',
        moduleIds: ['alpha-module'],
        projectContractRefs: [],
      },
    ],
    locations: [
      { locationId: 'root', kind: 'workspace-root', path: '.', required: true, include: [], exclude: [] },
      { locationId: 'docs', kind: 'docs', path: 'docs', required: false, include: [], exclude: [] },
      { locationId: 'src', kind: 'source', path: 'src', required: true, include: [], exclude: [] },
    ],
    sourcePolicy: {
      languages: [
        {
          languageRefId: 'ts',
          language: 'TypeScript',
          moduleSystem: 'esm',
          locationIds: ['src'],
          extensions: ['.ts', '.mts'],
        },
      ],
    },
    profileRefs: [],
    targetRefs: [],
    projectContracts: [],
    capabilityRefs: [
      { refId: 'cap-web', capabilityId: 'kaiwu.example.web', contractVersion: '1.0.0', role: 'provides' },
      { refId: 'cap-log', capabilityId: 'kaiwu.example.log', contractVersion: '1.2.0', role: 'consumes' },
    ],
    assetRefs: [],
    commands: [
      {
        commandId: 'check',
        purpose: 'check',
        runnerRef: { runnerId: 'node', runnerVersion: '26.0.0' },
        argv: ['npm', 'run', 'check'],
        environmentRefs: [],
        required: true,
      },
    ],
    environment: [],
    instructionRefs: [],
  };
}

function resolvedLocations(): ResolvedLocations {
  return {
    projectRoot: '/tmp/projection-fixture',
    locations: [
      {
        locationId: 'src',
        kind: 'source',
        required: true,
        path: 'src',
        absolutePath: '/tmp/projection-fixture/src',
        entryType: 'directory',
        status: 'resolved',
        files: [
          { relativePath: 'src/alpha.ts', absolutePath: '/tmp/projection-fixture/src/alpha.ts', realPath: '/tmp/projection-fixture/src/alpha.ts', sizeBytes: 10 },
        ],
      },
      {
        locationId: 'docs',
        kind: 'docs',
        required: false,
        path: 'docs',
        absolutePath: '/tmp/projection-fixture/docs',
        status: 'missing',
        files: [],
      },
    ],
    sourceFiles: [],
  };
}

test('projection derives a deeply frozen engineering facts view from a valid manifest', () => {
  const result = projectEngineeringFacts(manifest());

  assert.equal(result.ok, true);
  if (!result.ok) return;
  const projection = result.value;
  assert.equal(projection.schema, 'kaiwu.engineering-facts-projection/1');
  assert.equal(projection.project.projectId, projectId('1'));
  assert.equal(projection.project.repository?.observedCommit, '0123456789abcdef0123456789abcdef01234567');
  assert.deepEqual(projection.provenance, { sourceRef: 'kaiwu.project.json' });
  assert.deepEqual(projection.modules.map((item) => item.moduleId), ['alpha-module', 'zeta-module']);
  assert.deepEqual(projection.modules[1]?.entrypoints, ['src/alpha.ts', 'src/zeta.ts']);
  assert.deepEqual(projection.packages.map((item) => item.packageId), ['alpha-package', 'zeta-package']);
  assert.deepEqual(projection.locations.map((item) => item.locationId), ['docs', 'root', 'src']);
  assert.deepEqual(projection.capabilityRefs.map((item) => item.refId), ['cap-log', 'cap-web']);
  assert.deepEqual(projection.commandDeclarations, [{
    commandId: 'check',
    purpose: 'check',
    runnerId: 'node',
    runnerVersion: '26.0.0',
    required: true,
  }]);
  assert.equal(projection.dependencyGraph.projectId, projectId('1'));
  assert.equal(Object.isFrozen(projection), true);
  assert.equal(Object.isFrozen(projection.modules), true);
  assert.equal(Object.isFrozen(projection.modules[0]), true);
  assert.equal(Object.isFrozen(projection.dependencyGraph.nodes), true);
});

test('projection is deterministic and independent of declaration order', () => {
  const first = projectEngineeringFacts(manifest(), { observedAt: '2026-12-27T00:00:00Z' });
  const second = projectEngineeringFacts(manifest(), { observedAt: '2026-12-27T00:00:00Z' });
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  if (!first.ok || !second.ok) return;
  assert.deepEqual(first.value, second.value);

  const shuffled = manifest();
  shuffled.modules = [...shuffled.modules].reverse();
  shuffled.packages = [...shuffled.packages].reverse();
  shuffled.locations = [...shuffled.locations].reverse();
  shuffled.capabilityRefs = [...shuffled.capabilityRefs].reverse();
  const permuted = projectEngineeringFacts(shuffled, { observedAt: '2026-12-27T00:00:00Z' });
  assert.equal(permuted.ok, true);
  if (!permuted.ok) return;
  assert.deepEqual(permuted.value, first.value);
});

test('projection never invents observation time or provenance it was not given', () => {
  const result = projectEngineeringFacts(manifest());
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.provenance.observedAt, undefined);
  assert.equal(result.value.provenance.manifestDigest, undefined);
  assert.equal(JSON.stringify(result.value).includes(new Date().toISOString().slice(0, 10)), false);
});

test('projection merges ResolvedLocations status and file counts', () => {
  const result = projectEngineeringFacts(manifest(), { locations: resolvedLocations() });

  assert.equal(result.ok, true);
  if (!result.ok) return;
  const byId = new Map(result.value.locations.map((item) => [item.locationId, item]));
  assert.equal(byId.get('src')?.status, 'resolved');
  assert.equal(byId.get('src')?.fileCount, 1);
  assert.equal(byId.get('docs')?.status, 'missing');
  assert.equal(byId.get('docs')?.fileCount, 0);
  assert.equal(byId.get('root')?.status, undefined);
});

test('projection rejects ResolvedLocations that do not belong to the manifest', () => {
  const locations = resolvedLocations();
  const foreign = {
    ...locations,
    locations: [
      ...locations.locations,
      {
        locationId: 'foreign-location',
        kind: 'source' as const,
        required: true,
        path: 'src',
        absolutePath: '/tmp/other/src',
        status: 'resolved' as const,
        files: [],
      },
    ],
  };
  const result = projectEngineeringFacts(manifest(), { locations: foreign });
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.diagnostics[0]?.code, 'PROJECTION_LOCATION_MISMATCH');
});

test('projection rejects invalid options before deriving anything', () => {
  const invalidTime = projectEngineeringFacts(manifest(), { observedAt: '2026-12-27 00:00' });
  assert.equal(invalidTime.ok, false);
  if (!invalidTime.ok) assert.equal(invalidTime.diagnostics[0]?.code, 'INVALID_PROJECTION_OPTIONS');

  const emptySource = projectEngineeringFacts(manifest(), { sourceRef: '  ' });
  assert.equal(emptySource.ok, false);
});

test('projection propagates analysis errors without returning a partial view', () => {
  const broken = manifest();
  broken.modules[0] = moduleOf('zeta-module', { provides: ['missing-ref'] });
  const result = projectEngineeringFacts(broken);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.ok(result.diagnostics.some((item) => item.severity === 'error'));
});

test('projection never mutates the input manifest', () => {
  const input = manifest();
  const snapshot = structuredClone(input);
  assert.equal(projectEngineeringFacts(input).ok, true);
  assert.deepEqual(input, snapshot);
  assert.equal(Object.isFrozen(input), false);
});
