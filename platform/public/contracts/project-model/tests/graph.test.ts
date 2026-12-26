import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProjectManifest } from '../types/index.js';
import { readContractFixture } from '../../test-utils/registry.ts';
import { analyzeProjectManifest } from '../src/core/analyze.ts';

type Dependency = ProjectManifest['modules'][number]['dependencies'][number];

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../../../');

function moduleNode(moduleId: string, dependencies: Dependency[] = []): ProjectManifest['modules'][number] {
  return {
    moduleId,
    name: moduleId,
    kind: 'library',
    responsibility: 'Test module',
    locationIds: [],
    entrypoints: [],
    publicExports: [],
    publicInterfaces: [],
    dependencies,
    projectContractRefs: [],
    provides: [],
    consumes: [],
    targetRefIds: [],
    tags: [],
  };
}

function edge(
  id: string,
  targetModuleId: string,
  kind: Dependency['kind'] = 'compile',
  optional = false,
): Dependency {
  return {
    id,
    target: { kind: 'module', moduleId: targetModuleId },
    kind,
    optional,
    reason: 'Graph test edge',
  };
}


function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

function projectWith(modules: ProjectManifest['modules']): ProjectManifest {
  const base = readContractFixture<ProjectManifest>(
    REPO,
    'platform/public/contracts/project-model/fixtures/valid/project-minimal.json',
  );
  return { ...base, modules };
}

test('Project Graph produces deterministic provider-first order', () => {
  const manifest = projectWith([
    moduleNode('web', [edge('web-core', 'core')]),
    moduleNode('core'),
    moduleNode('worker', [edge('worker-core', 'core')]),
  ]);
  const result = analyzeProjectManifest(manifest);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(result.value.dependencyOrder, ['core', 'web', 'worker']);
    assert.deepEqual(result.value.nodes.map((node) => node.moduleId), ['core', 'web', 'worker']);
    assert.deepEqual(result.value.edges.map((item) => item.dependencyId), ['web-core', 'worker-core']);
  }
});

test('Project Graph rejects a required compile dependency cycle and returns a witness path', () => {
  const manifest = projectWith([
    moduleNode('alpha', [edge('alpha-beta', 'beta')]),
    moduleNode('beta', [edge('beta-alpha', 'alpha')]),
  ]);
  const result = analyzeProjectManifest(manifest);
  assert.equal(result.ok, false);
  assert.ok(result.diagnostics.some((item) =>
    item.code === 'DEPENDENCY_CYCLE'
      && item.severity === 'error'
      && item.message.includes('alpha')
      && item.message.includes('beta')));
  assert.equal('value' in result, false);
});

test('optional-only dependency cycles are warnings and do not block the graph', () => {
  const manifest = projectWith([
    moduleNode('alpha', [edge('alpha-beta', 'beta', 'runtime', true)]),
    moduleNode('beta', [edge('beta-alpha', 'alpha', 'build', true)]),
  ]);
  const result = analyzeProjectManifest(manifest);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.ok(result.diagnostics.some((item) =>
      item.code === 'OPTIONAL_DEPENDENCY_CYCLE' && item.severity === 'warning'));
    assert.deepEqual(result.value.dependencyOrder, ['alpha', 'beta']);
  }
});

test('test-only dependency cycles are isolated from the production dependency order', () => {
  const manifest = projectWith([
    moduleNode('alpha', [edge('alpha-beta-test', 'beta', 'test')]),
    moduleNode('beta', [edge('beta-alpha-test', 'alpha', 'test')]),
  ]);
  const result = analyzeProjectManifest(manifest);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.ok(result.diagnostics.some((item) =>
      item.code === 'TEST_DEPENDENCY_CYCLE' && item.severity === 'warning'));
    assert.deepEqual(result.value.dependencyOrder, ['alpha', 'beta']);
  }
});

test('data-flow cycles remain separate and warn when no edge declares a contract', () => {
  const manifest = projectWith([
    moduleNode('alpha', [edge('alpha-beta-flow', 'beta', 'data-flow')]),
    moduleNode('beta', [edge('beta-alpha-flow', 'alpha', 'data-flow')]),
  ]);
  const result = analyzeProjectManifest(manifest);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.ok(result.diagnostics.some((item) =>
      item.code === 'UNDECLARED_DATA_FLOW_CYCLE' && item.severity === 'warning'));
    assert.deepEqual(result.value.dependencyOrder, ['alpha', 'beta']);
  }
});

test('external package dependencies remain typed references, not synthetic module nodes', () => {
  const manifest = projectWith([
    moduleNode('web', [{
      id: 'web-react',
      target: { kind: 'external-package', ecosystem: 'npm', name: 'react', version: '19.0.0' },
      kind: 'runtime',
      optional: false,
      reason: 'UI runtime',
    }]),
  ]);
  const result = analyzeProjectManifest(manifest);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.nodes.length, 1);
    assert.equal(result.value.edges.length, 1);
    assert.deepEqual(result.value.edges[0]?.target, {
      kind: 'external-package',
      ecosystem: 'npm',
      name: 'react',
      version: '19.0.0',
    });
  }
});

test('Graph output is invariant to Module array ordering', () => {
  const alpha = moduleNode('alpha', [edge('alpha-core', 'core')]);
  const core = moduleNode('core');
  const beta = moduleNode('beta', [edge('beta-core', 'core')]);
  const first = analyzeProjectManifest(projectWith([alpha, core, beta]));
  const second = analyzeProjectManifest(projectWith([beta, alpha, core]));
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  if (first.ok && second.ok) assert.deepEqual(first.value, second.value);
});


test('Project Graph detects self-dependencies and reports all disjoint required cycle components', () => {
  const manifest = projectWith([
    moduleNode('alpha', [edge('alpha-self', 'alpha')]),
    moduleNode('beta', [edge('beta-gamma', 'gamma')]),
    moduleNode('gamma', [edge('gamma-beta', 'beta')]),
    moduleNode('delta', [edge('delta-epsilon', 'epsilon')]),
    moduleNode('epsilon', [edge('epsilon-delta', 'delta')]),
  ]);
  const result = analyzeProjectManifest(manifest);
  assert.equal(result.ok, false);
  const cycleDiagnostics = result.diagnostics.filter((item) => item.code === 'DEPENDENCY_CYCLE');
  assert.equal(cycleDiagnostics.length, 3);
  assert.ok(cycleDiagnostics.some((item) => item.pointer === '/modules/0/dependencies/0'));
});

test('Graph output is invariant to dependency declaration ordering', () => {
  const left = moduleNode('app', [
    edge('app-core', 'core'),
    { id: 'app-react', target: { kind: 'external-package', ecosystem: 'npm', name: 'react' }, kind: 'runtime', optional: false, reason: 'UI runtime' },
  ]);
  const right = moduleNode('app', [
    { id: 'app-react', target: { kind: 'external-package', ecosystem: 'npm', name: 'react' }, kind: 'runtime', optional: false, reason: 'UI runtime' },
    edge('app-core', 'core'),
  ]);
  const first = analyzeProjectManifest(projectWith([left, moduleNode('core')]));
  const second = analyzeProjectManifest(projectWith([right, moduleNode('core')]));
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  if (first.ok && second.ok) assert.deepEqual(first.value, second.value);
});


test('data-flow feedback cycles are accepted when every cycle edge names a local contract', () => {
  const manifest = projectWith([
    moduleNode('alpha', [{
      ...edge('alpha-beta-flow', 'beta', 'data-flow'),
      contractRef: { kind: 'project-contract', id: 'flow-contract' },
    }]),
    moduleNode('beta', [{
      ...edge('beta-alpha-flow', 'alpha', 'data-flow'),
      contractRef: { kind: 'project-contract', id: 'flow-contract' },
    }]),
  ]);
  manifest.locations = [{
    locationId: 'flow-contract-location',
    kind: 'contract',
    path: 'contracts/flow.json',
    required: true,
    include: [],
    exclude: [],
  }];
  manifest.projectContracts = [{
    id: 'flow-contract',
    type: 'json',
    locationId: 'flow-contract-location',
    version: '1.0.0',
    owner: 'alpha',
    consumers: ['alpha', 'beta'],
  }];
  const result = analyzeProjectManifest(manifest);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.diagnostics.some((item) => item.code === 'UNDECLARED_DATA_FLOW_CYCLE'), false);
  }
});


test('Project Graph handles a 5,000-module and approximately 20,000-edge dependency graph', () => {
  const count = 5_000;
  const modules = Array.from({ length: count }, (_, index) => {
    const moduleId = 'module-' + String(index).padStart(5, '0');
    const dependencies: Dependency[] = [];
    for (let offset = 1; offset <= 4 && index + offset < count; offset += 1) {
      const targetModuleId = 'module-' + String(index + offset).padStart(5, '0');
      dependencies.push(edge('edge-' + index + '-' + offset, targetModuleId));
    }
    return moduleNode(moduleId, dependencies);
  });
  const result = analyzeProjectManifest(projectWith(modules));
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.nodes.length, count);
    assert.equal(result.value.edges.length, 19_990);
    assert.equal(result.value.dependencyOrder.length, count);
    const positions = new Map(result.value.dependencyOrder.map((id, index) => [id, index]));
    for (let index = 0; index < count - 1; index += 1) {
      const consumer = 'module-' + String(index).padStart(5, '0');
      const provider = 'module-' + String(index + 1).padStart(5, '0');
      assert.ok(positions.get(provider)! < positions.get(consumer)!);
    }
  }
});


test('Project analysis does not mutate its input Manifest', () => {
  const manifest = projectWith([
    moduleNode('web', [edge('web-core', 'core')]),
    moduleNode('core'),
  ]);
  const before = JSON.stringify(manifest);
  deepFreeze(manifest);
  const result = analyzeProjectManifest(manifest);
  assert.equal(result.ok, true);
  assert.equal(JSON.stringify(manifest), before);
});


test('Project Graph is deeply immutable and does not retain mutable target aliases', () => {
  const base = projectWith([]);
  const remoteProjectId = base.projectId.slice(0, -1) + (base.projectId.endsWith('0') ? '1' : '0');
  const manifest: ProjectManifest = {
    ...base,
    modules: [moduleNode('web', [{
      id: 'web-remote',
      target: {
        kind: 'project-module',
        projectId: remoteProjectId,
        moduleId: 'remote-core',
        repository: {
          canonicalUrl: 'https://github.com/example/remote-core',
          commit: 'a'.repeat(40),
        },
      },
      kind: 'compile',
      optional: false,
      reason: 'Pinned remote module',
    }])],
  };
  const result = analyzeProjectManifest(manifest);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(Object.isFrozen(result.value), true);
    assert.equal(Object.isFrozen(result.value.nodes), true);
    assert.equal(Object.isFrozen(result.value.edges), true);
    assert.equal(Object.isFrozen(result.value.dependencyOrder), true);
    const graphTarget = result.value.edges[0]?.target;
    assert.equal(graphTarget?.kind, 'project-module');
    if (graphTarget?.kind === 'project-module') {
      assert.equal(Object.isFrozen(graphTarget), true);
      assert.equal(Object.isFrozen(graphTarget.repository), true);
      const sourceTarget = manifest.modules[0]?.dependencies[0]?.target;
      if (sourceTarget?.kind === 'project-module') {
        sourceTarget.repository.commit = 'b'.repeat(40);
      }
      assert.equal(graphTarget.repository.commit, 'a'.repeat(40));
    }
  }
});
