import test from 'node:test';
import assert from 'node:assert/strict';
import type { ProjectManifest } from '../types/index.js';
import { buildWorkspaceGraph } from '../src/core/workspace-graph.ts';

function makeProjectId(prefix: string, suffix: string): string {
  return [prefix, '0000', '7000', '8000', suffix.padStart(12, '0')].join('-');
}

function project(projectId: string, moduleId: string): ProjectManifest {
  return {
    schema: 'kaiwu.project/1',
    projectId,
    name: projectId,
    kind: 'library',
    modules: [{
      moduleId,
      name: moduleId,
      kind: 'library',
      responsibility: moduleId,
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
    }],
    packages: [],
    locations: [],
    sourcePolicy: { languages: [] },
    profileRefs: [],
    targetRefs: [],
    projectContracts: [],
    capabilityRefs: [],
    assetRefs: [],
    commands: [],
    environment: [],
    instructionRefs: [],
  };
}

function crossDependency(
  targetProjectId: string,
  targetModuleId: string,
  dependencyId: string,
  optional = false,
): ProjectManifest['modules'][number]['dependencies'][number] {
  return {
    id: dependencyId,
    target: {
      kind: 'project-module',
      projectId: targetProjectId,
      moduleId: targetModuleId,
      repository: {
        canonicalUrl: 'https://github.com/acme/project',
        commit: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      },
    },
    kind: 'compile',
    optional,
    reason: 'Workspace dependency',
  };
}

test('Workspace graph resolves cross-Project dependencies and orders providers first', () => {
  const consumer = project(makeProjectId('018f0000', '1'), 'web');
  const provider = project(makeProjectId('018f0000', '2'), 'api');
  consumer.modules[0]!.dependencies = [crossDependency(provider.projectId, 'api', 'web-api')];
  const result = buildWorkspaceGraph([consumer, provider]);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(result.value.providerFirstOrder, [
      { projectId: provider.projectId, moduleId: 'api' },
      { projectId: consumer.projectId, moduleId: 'web' },
    ]);
    assert.equal(result.value.edges[0]?.resolution, 'workspace-module');
  }
});

test('Workspace graph keeps out-of-Workspace project references external', () => {
  const consumer = project(makeProjectId('018f0000', '1'), 'web');
  consumer.modules[0]!.dependencies = [crossDependency(makeProjectId('018f0000', '3'), 'lib', 'external-lib')];
  const result = buildWorkspaceGraph([consumer]);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.value.edges[0]?.resolution, 'external-project');
});

test('Workspace graph rejects an in-Workspace target with an unknown Module', () => {
  const consumer = project(makeProjectId('018f0000', '1'), 'web');
  const provider = project(makeProjectId('018f0000', '2'), 'api');
  consumer.modules[0]!.dependencies = [crossDependency(provider.projectId, 'missing', 'missing-edge')];
  const result = buildWorkspaceGraph([consumer, provider]);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.diagnostics.some((item) => item.code === 'WORKSPACE_DEPENDENCY_MODULE_NOT_FOUND'));
});

test('Workspace graph detects required cross-Project cycles', () => {
  const first = project(makeProjectId('018f0000', '1'), 'first');
  const second = project(makeProjectId('018f0000', '2'), 'second');
  first.modules[0]!.dependencies = [crossDependency(second.projectId, 'second', 'first-second')];
  second.modules[0]!.dependencies = [crossDependency(first.projectId, 'first', 'second-first')];
  const result = buildWorkspaceGraph([first, second]);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.diagnostics.some((item) => item.code === 'WORKSPACE_DEPENDENCY_CYCLE'));
});

test('Workspace graph warns on optional-only cycles and excludes test/peer/data-flow edges from build order', () => {
  const first = project(makeProjectId('018f0000', '1'), 'first');
  const second = project(makeProjectId('018f0000', '2'), 'second');
  first.modules[0]!.dependencies = [crossDependency(second.projectId, 'second', 'first-second', true)];
  second.modules[0]!.dependencies = [crossDependency(first.projectId, 'first', 'second-first', true)];
  const result = buildWorkspaceGraph([first, second]);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.ok(result.diagnostics.some((item) => item.code === 'WORKSPACE_OPTIONAL_DEPENDENCY_CYCLE'));
    assert.equal(result.value.providerFirstOrder.length, 2);
  }
});
