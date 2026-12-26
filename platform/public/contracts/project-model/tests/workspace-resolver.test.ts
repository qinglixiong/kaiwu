import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProjectManifest, WorkspaceManifest } from '../types/index.js';
import { readContractFixture } from '../../test-utils/registry.ts';
import { projectRootExclusions, resolveWorkspace, type WorkspaceResolutionBudget } from '../src/workspace-resolver.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../../../');

function makeProjectId(prefix: string, suffix: string): string {
  return [prefix, '0000', '7000', '8000', suffix.padStart(12, '0')].join('-');
}
const budget: WorkspaceResolutionBudget = {
  maxMembers: 32,
  maxProjects: 16,
  maxPathEntries: 1000,
  maxTotalManifestBytes: 1_000_000,
};

function workspace(): WorkspaceManifest {
  return readContractFixture<WorkspaceManifest>(
    REPO,
    'platform/public/contracts/project-model/fixtures/valid/workspace-monorepo.json',
  );
}

function project(projectId = workspace().members[0]!.ref.projectId): ProjectManifest {
  const value = readContractFixture<ProjectManifest>(
    REPO,
    'platform/public/contracts/project-model/fixtures/valid/project-minimal.json',
  );
  return { ...value, projectId };
}

async function createRoot(t: TestContext): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kaiwu-workspace-'));
  t.after(async () => fs.rm(root, { recursive: true, force: true }));
  return root;
}

async function writeJson(file: string, value: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(value), 'utf8');
}

test('resolver loads one Project at Workspace root and returns immutable deterministic records', async (t) => {
  const root = await createRoot(t);
  const manifest = workspace();
  await writeJson(path.join(root, 'kaiwu.workspace.json'), manifest);
  await writeJson(path.join(root, 'kaiwu.project.json'), project());
  const result = await resolveWorkspace(root, budget);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.projects.length, 1);
    assert.equal(result.value.members.length, 1);
    assert.equal(result.value.projects[0]?.rootRelativePath, '.');
    assert.equal(result.value.graph.modules.length, 0);
    assert.equal(Object.isFrozen(result.value), true);
    assert.equal(Object.isFrozen(result.value.projects[0]?.manifest), true);
  }
});

test('resolver loads nested Projects once and resolves Workspace project-module dependencies', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  const firstId = ws.members[0]!.ref.projectId;
  const secondId = makeProjectId('018f0000', '2');
  const commit = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  const url = 'https://github.com/acme/api';
  ws.members = [
    { memberId: 'app', ref: { kind: 'project', projectId: firstId }, path: 'apps/web' },
    { memberId: 'api', ref: { kind: 'project', projectId: secondId, repository: { canonicalUrl: url, commit } }, path: 'services/api' },
  ];
  const app = project(firstId);
  const api = project(secondId);
  api.repository = { provider: 'github', canonicalUrl: url, observedCommit: commit };
  app.modules = [{
    moduleId: 'web',
    name: 'Web',
    kind: 'application',
    responsibility: 'Web frontend',
    locationIds: [],
    entrypoints: [],
    publicExports: [],
    publicInterfaces: [],
    dependencies: [{
      id: 'web-api',
      target: { kind: 'project-module', projectId: secondId, moduleId: 'api', repository: { canonicalUrl: url, commit } },
      kind: 'compile',
      optional: false,
      reason: 'Uses API module',
    }],
    projectContractRefs: [],
    provides: [],
    consumes: [],
    targetRefIds: [],
    tags: [],
  }];
  api.modules = [{
    moduleId: 'api',
    name: 'API',
    kind: 'service',
    responsibility: 'API service',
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
  }];
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  await writeJson(path.join(root, 'apps/web/kaiwu.project.json'), app);
  await writeJson(path.join(root, 'services/api/kaiwu.project.json'), api);

  const result = await resolveWorkspace(root, budget);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.projects.length, 2);
    assert.deepEqual(result.value.graph.providerFirstOrder, [
      { projectId: secondId, moduleId: 'api' },
      { projectId: firstId, moduleId: 'web' },
    ]);
    assert.equal(result.value.graph.edges[0]?.resolution, 'workspace-module');
  }

  const changedApp = structuredClone(app);
  changedApp.modules[0] = {
    ...changedApp.modules[0]!,
    dependencies: [{
      ...changedApp.modules[0]!.dependencies[0]!,
      target: {
        kind: 'project-module',
        projectId: secondId,
        moduleId: 'api',
        repository: { canonicalUrl: url, commit: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' },
      },
    }],
  };
  await writeJson(path.join(root, 'apps/web/kaiwu.project.json'), changedApp);
  const mismatchedPin = await resolveWorkspace(root, budget);
  assert.equal(mismatchedPin.ok, false);
  if (!mismatchedPin.ok) {
    assert.ok(mismatchedPin.diagnostics.some((item) => item.code === 'WORKSPACE_REPOSITORY_PIN_MISMATCH'));
  }
});

test('resolver validates package members against the owning Project while path remains Project root', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  const projectId = ws.members[0]!.ref.projectId;
  ws.members = [{
    memberId: 'core-package',
    ref: { kind: 'engineering-package', projectId, packageId: 'core' },
    path: 'projects/owner',
  }];
  const manifest = project(projectId);
  manifest.packages = [{
    packageId: 'core',
    name: 'Core',
    kind: 'library',
    moduleIds: ['core-module'],
    projectContractRefs: [],
  }];
  manifest.modules = [{
    moduleId: 'core-module',
    name: 'Core',
    kind: 'library',
    responsibility: 'Core library',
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
  }];
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  await writeJson(path.join(root, 'projects/owner/kaiwu.project.json'), manifest);
  const result = await resolveWorkspace(root, budget);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.members[0]?.packageId, 'core');
    assert.equal(result.value.members[0]?.projectRootRelativePath, 'projects/owner');
  }
});

test('resolver rejects Workspace member paths that escape through symlinks', { skip: process.platform === 'win32' }, async (t) => {
  const root = await createRoot(t);
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'kaiwu-outside-'));
  t.after(async () => fs.rm(outside, { recursive: true, force: true }));
  const ws = workspace();
  ws.members[0]!.path = 'external';
  await fs.symlink(outside, path.join(root, 'external'));
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  const result = await resolveWorkspace(root, budget);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.diagnostics.some((item) => item.code === 'WORKSPACE_MEMBER_PATH_ESCAPE'));
});

test('resolver rejects two Project identities that alias the same real directory', { skip: process.platform === 'win32' }, async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  const rootId = makeProjectId('ffffffff', 'ffffffffffff');
  const aliasId = makeProjectId('00000000', '1');
  ws.members = [
    { memberId: 'alias', ref: { kind: 'project', projectId: aliasId }, path: 'alias' },
    { memberId: 'root', ref: { kind: 'project', projectId: rootId }, path: '.' },
  ];
  await fs.symlink(root, path.join(root, 'alias'));
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  await writeJson(path.join(root, 'kaiwu.project.json'), project(rootId));
  const result = await resolveWorkspace(root, budget);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(
    result.diagnostics.some((item) => item.code === 'WORKSPACE_PROJECT_ROOT_ALIAS'),
    JSON.stringify(result.diagnostics.map((item) => ({ code: item.code, pointer: item.pointer }))),
  );
});

test('resolver rejects a Project identity mismatch and never returns partial values', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  await writeJson(path.join(root, 'kaiwu.project.json'), project(makeProjectId('018f0000', '2')));
  const result = await resolveWorkspace(root, budget);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.ok(result.diagnostics.some((item) => item.code === 'WORKSPACE_PROJECT_ID_MISMATCH'
      && item.pointer === '/members/0/ref/projectId'
      && item.subjectRef === ws.members[0]!.memberId));
    assert.equal('value' in result, false);
  }
});

test('resolver enforces member, project, path-entry and total manifest byte budgets', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  await writeJson(path.join(root, 'kaiwu.project.json'), project());
  const result = await resolveWorkspace(root, {
    ...budget,
    maxMembers: 1,
    maxProjects: 1,
    maxPathEntries: 1,
    maxTotalManifestBytes: 10,
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.diagnostics.some((item) => item.code === 'WORKSPACE_RESOLUTION_BUDGET_EXCEEDED'));
});

test('resolver preserves external Project dependencies without network access', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  const localId = ws.members[0]!.ref.projectId;
  const manifest = project(localId);
  manifest.modules = [{
    moduleId: 'app',
    name: 'App',
    kind: 'application',
    responsibility: 'Application',
    locationIds: [],
    entrypoints: [],
    publicExports: [],
    publicInterfaces: [],
    dependencies: [{
      id: 'external-lib',
      target: {
        kind: 'project-module',
        projectId: makeProjectId('018f0000', '3'),
        moduleId: 'lib',
        repository: { canonicalUrl: 'https://github.com/acme/lib', commit: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' },
      },
      kind: 'runtime',
      optional: false,
      reason: 'External project',
    }],
    projectContractRefs: [],
    provides: [],
    consumes: [],
    targetRefIds: [],
    tags: [],
  }];
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  await writeJson(path.join(root, 'kaiwu.project.json'), manifest);
  const result = await resolveWorkspace(root, budget);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.value.graph.edges[0]?.resolution, 'external-project');
});


test('resolver rejects Package members whose packageId is absent from the owning Project', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  const projectId = ws.members[0]!.ref.projectId;
  ws.members = [{ memberId: 'missing-package', ref: { kind: 'engineering-package', projectId, packageId: 'missing' }, path: '.' }];
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  await writeJson(path.join(root, 'kaiwu.project.json'), project(projectId));
  const result = await resolveWorkspace(root, budget);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.diagnostics.some((item) => item.code === 'WORKSPACE_PACKAGE_NOT_FOUND'
    && item.pointer === '/members/0/ref/packageId' && item.subjectRef === 'missing-package'));
});

test('resolver enforces the optional Project.workspaceRef reverse declaration', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  const manifest = project(ws.members[0]!.ref.projectId);
  manifest.workspaceRef = { workspaceId: makeProjectId('018f0000', '9') };
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  await writeJson(path.join(root, 'kaiwu.project.json'), manifest);
  const result = await resolveWorkspace(root, budget);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.diagnostics.some((item) => item.code === 'WORKSPACE_PROJECT_WORKSPACE_REF_MISMATCH'));
});

test('resolver rejects a Workspace repository pin that conflicts with Project Manifest facts', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  const projectId = ws.members[0]!.ref.projectId;
  const url = 'https://github.com/acme/pinned';
  ws.members = [{
    memberId: 'pinned',
    ref: { kind: 'project', projectId, repository: { canonicalUrl: url, commit: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' } },
    path: '.',
  }];
  const manifest = project(projectId);
  manifest.repository = {
    provider: 'github',
    canonicalUrl: url,
    observedCommit: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
  };
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  await writeJson(path.join(root, 'kaiwu.project.json'), manifest);
  const result = await resolveWorkspace(root, budget);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.diagnostics.some((item) => item.code === 'WORKSPACE_REPOSITORY_PIN_MISMATCH'
    && item.pointer === '/members/0/ref/repository' && item.subjectRef === 'pinned'));
});

test('resolver detects case-mismatched member path segments', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  ws.members[0]!.path = 'Apps/Web';
  await fs.mkdir(path.join(root, 'apps', 'web'), { recursive: true });
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  const result = await resolveWorkspace(root, budget);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.diagnostics.some((item) => item.code === 'WORKSPACE_MEMBER_PATH_CASE_MISMATCH'));
});

test('resolver enforces maxMembers before loading any Project', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  const projectId = ws.members[0]!.ref.projectId;
  ws.members = [
    { memberId: 'package-a', ref: { kind: 'engineering-package', projectId, packageId: 'a' }, path: '.' },
    { memberId: 'package-b', ref: { kind: 'engineering-package', projectId, packageId: 'b' }, path: '.' },
  ];
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  const result = await resolveWorkspace(root, { ...budget, maxMembers: 1 });
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.diagnostics.some((item) => item.code === 'WORKSPACE_RESOLUTION_BUDGET_EXCEEDED'));
});

test('resolver enforces maxProjects before filesystem member resolution', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  ws.members = [
    { memberId: 'one', ref: { kind: 'project', projectId: makeProjectId('00000000', '1') }, path: 'apps/one' },
    { memberId: 'two', ref: { kind: 'project', projectId: makeProjectId('ffffffff', '2') }, path: 'apps/two' },
  ];
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  const result = await resolveWorkspace(root, { ...budget, maxProjects: 1 });
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.diagnostics.some((item) => item.code === 'WORKSPACE_RESOLUTION_BUDGET_EXCEEDED'));
});

test('resolver enforces maxPathEntries while enumerating member path segments', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  ws.members[0]!.path = 'apps/web';
  await fs.mkdir(path.join(root, 'apps', 'web'), { recursive: true });
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  const result = await resolveWorkspace(root, { ...budget, maxPathEntries: 1 });
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.diagnostics.some((item) => item.code === 'WORKSPACE_RESOLUTION_BUDGET_EXCEEDED'));
});


test('resolver warns when a declared repository pin cannot be independently verified', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  const projectId = ws.members[0]!.ref.projectId;
  const url = 'https://github.com/acme/unverified';
  ws.members = [{
    memberId: 'pinned',
    ref: { kind: 'project', projectId, repository: { canonicalUrl: url, commit: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' } },
    path: '.',
  }];
  const manifest = project(projectId);
  manifest.repository = { provider: 'github', canonicalUrl: url };
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  await writeJson(path.join(root, 'kaiwu.project.json'), manifest);
  const result = await resolveWorkspace(root, budget);
  assert.equal(result.ok, true);
  if (result.ok) assert.ok(result.diagnostics.some((item) => item.code === 'WORKSPACE_REPOSITORY_PIN_UNVERIFIED'));
});


test('resolver attributes shared Project-root failures to every affected Workspace member', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  const projectId = ws.members[0]!.ref.projectId;
  ws.members = Array.from({ length: 12 }, (_, index) => ({
    memberId: 'package-' + index,
    ref: { kind: 'engineering-package' as const, projectId, packageId: 'package-' + index },
    path: 'missing',
  }));
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  const result = await resolveWorkspace(root, budget);
  assert.equal(result.ok, false);
  if (!result.ok) {
    const memberDiagnostics = result.diagnostics.filter((item) => item.code === 'WORKSPACE_MEMBER_PATH_NOT_FOUND');
    assert.deepEqual(
      memberDiagnostics.map((item) => [item.pointer, item.subjectRef]),
      Array.from({ length: 12 }, (_, index) => ['/members/' + index + '/path', 'package-' + index]),
    );
  }
});

test('resolver never discovers members by scanning directories', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  const projectId = ws.members[0]!.ref.projectId;
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  await writeJson(path.join(root, 'kaiwu.project.json'), project(projectId));
  await writeJson(path.join(root, 'apps/ghost/kaiwu.project.json'), project(makeProjectId('ffffffff', '5')));

  const result = await resolveWorkspace(root, budget);

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.members.length, 1);
    assert.equal(result.value.projects.length, 1);
    assert.equal(result.value.members.some((member) => member.projectRootRelativePath === 'apps/ghost'), false);
    assert.deepEqual(projectRootExclusions(result.value), [result.value.projects[0]!.rootPath]);
    assert.deepEqual(projectRootExclusions(result.value, { exceptProjectId: projectId }), []);
  }
});

test('resolver rejects Glob-like member paths instead of expanding them into members', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  ws.members[0]!.path = 'apps/*';
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);

  const result = await resolveWorkspace(root, budget);

  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.ok(result.diagnostics.some((item) =>
      item.code.startsWith('WORKSPACE_MEMBER_PATH_') || item.code === 'INVALID_WORKSPACE_SCHEMA'),
    );
  }
});
