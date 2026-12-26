import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Diagnostic } from '../../shared/types/index.js';
import type { ProjectManifest, WorkspaceManifest } from '../types/index.js';
import { readContractFixture } from '../../test-utils/registry.ts';
import { resolveWorkspace, type WorkspaceResolutionBudget } from '../src/node/workspace-resolver.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../../../');

const budget: WorkspaceResolutionBudget = {
  maxMembers: 32,
  maxProjects: 16,
  maxPathEntries: 1000,
  maxManifestBytes: 1_000_000,
};

function makeProjectId(prefix: string, suffix: string): string {
  return [prefix, '0000', '7000', '8000', suffix.padStart(12, '0')].join('-');
}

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

function projectWithPackages(projectId: string, packageIds: string[]): ProjectManifest {
  const manifest = project(projectId);
  manifest.modules = [{
    moduleId: 'pkg-module',
    name: 'Package module',
    kind: 'library',
    responsibility: 'Package module',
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
  manifest.packages = packageIds.map((packageId) => ({
    packageId,
    name: packageId,
    kind: 'library' as const,
    moduleIds: ['pkg-module'],
    projectContractRefs: [],
  }));
  return manifest;
}

async function createRoot(t: TestContext): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kaiwu-workspace-diagnostics-'));
  t.after(async () => fs.rm(root, { recursive: true, force: true }));
  return root;
}

async function writeJson(file: string, value: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(value), 'utf8');
}

function pick(diagnostics: readonly Diagnostic[], code: string): Diagnostic[] {
  return diagnostics.filter((item) => item.code === code);
}

test('missing Project Manifest is reported once per member reference', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  const projectId = ws.members[0]!.ref.projectId;
  ws.members = [
    { memberId: 'package-a', ref: { kind: 'engineering-package', projectId, packageId: 'a' }, path: 'projects/owner' },
    { memberId: 'package-b', ref: { kind: 'engineering-package', projectId, packageId: 'b' }, path: 'projects/owner' },
  ];
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  await fs.mkdir(path.join(root, 'projects', 'owner'), { recursive: true });

  const result = await resolveWorkspace(root, budget);

  assert.equal(result.ok, false);
  if (!result.ok) {
    const hits = pick(result.diagnostics, 'WORKSPACE_PROJECT_MANIFEST_NOT_FOUND');
    assert.equal(hits.length, 2);
    assert.deepEqual(hits.map((item) => item.pointer), ['/members/0/path', '/members/1/path']);
    assert.deepEqual(hits.map((item) => item.subjectRef), ['package-a', 'package-b']);
  }
});

test('Project projectId mismatch is attributed to the member reference, not the Project', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  const declaredId = ws.members[0]!.ref.projectId;
  ws.members = [{ memberId: 'app-member', ref: { kind: 'project', projectId: declaredId }, path: '.' }];
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  await writeJson(path.join(root, 'kaiwu.project.json'), project(makeProjectId('ffffffff', '9')));

  const result = await resolveWorkspace(root, budget);

  assert.equal(result.ok, false);
  if (!result.ok) {
    const hits = pick(result.diagnostics, 'WORKSPACE_PROJECT_ID_MISMATCH');
    assert.equal(hits.length, 1);
    assert.equal(hits[0]?.subjectRef, 'app-member');
    assert.equal(hits[0]?.pointer, '/members/0/ref/projectId');
  }
});

test('member path failure names only the member whose path is broken', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  const firstId = ws.members[0]!.ref.projectId;
  const secondId = makeProjectId('ffffffff', '7');
  ws.members = [
    { memberId: 'healthy', ref: { kind: 'project', projectId: firstId }, path: '.' },
    { memberId: 'broken', ref: { kind: 'project', projectId: secondId }, path: 'apps/missing' },
  ];
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  await writeJson(path.join(root, 'kaiwu.project.json'), project(firstId));

  const result = await resolveWorkspace(root, budget);

  assert.equal(result.ok, false);
  if (!result.ok) {
    const hits = pick(result.diagnostics, 'WORKSPACE_MEMBER_PATH_NOT_FOUND');
    assert.equal(hits.length, 1);
    assert.equal(hits[0]?.subjectRef, 'broken');
    assert.equal(hits[0]?.pointer, '/members/1/path');
  }
});

test('unknown packageId is attributed to the exact package member', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  const projectId = ws.members[0]!.ref.projectId;
  ws.members = [
    { memberId: 'package-a', ref: { kind: 'engineering-package', projectId, packageId: 'a' }, path: '.' },
    { memberId: 'package-b', ref: { kind: 'engineering-package', projectId, packageId: 'b' }, path: '.' },
  ];
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  await writeJson(path.join(root, 'kaiwu.project.json'), projectWithPackages(projectId, ['a']));

  const result = await resolveWorkspace(root, budget);

  assert.equal(result.ok, false);
  if (!result.ok) {
    const hits = pick(result.diagnostics, 'WORKSPACE_PACKAGE_NOT_FOUND');
    assert.equal(hits.length, 1);
    assert.equal(hits[0]?.subjectRef, 'package-b');
    assert.equal(hits[0]?.pointer, '/members/1/ref/packageId');
  }
});

test('multiple package members of one Project load that Project exactly once', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  const projectId = ws.members[0]!.ref.projectId;
  ws.members = [
    { memberId: 'package-a', ref: { kind: 'engineering-package', projectId, packageId: 'a' }, path: '.' },
    { memberId: 'package-b', ref: { kind: 'engineering-package', projectId, packageId: 'b' }, path: '.' },
  ];
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  await writeJson(path.join(root, 'kaiwu.project.json'), projectWithPackages(projectId, ['a', 'b']));

  const result = await resolveWorkspace(root, budget);

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.projects.length, 1);
    assert.equal(result.value.members.length, 2);
    assert.deepEqual(result.value.members.map((item) => item.packageId), ['a', 'b']);
    assert.equal(result.value.graph.projects.length, 1);
  }
});

test('diagnostics keep a deterministic order across repeated resolutions', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  const projectId = ws.members[0]!.ref.projectId;
  ws.members = [
    { memberId: 'package-b', ref: { kind: 'engineering-package', projectId, packageId: 'b' }, path: '.' },
    { memberId: 'package-a', ref: { kind: 'engineering-package', projectId, packageId: 'a' }, path: '.' },
  ];
  await writeJson(path.join(root, 'kaiwu.workspace.json'), ws);
  await writeJson(path.join(root, 'kaiwu.project.json'), projectWithPackages(projectId, ['z']));

  const first = await resolveWorkspace(root, budget);
  const second = await resolveWorkspace(root, budget);

  assert.equal(first.ok, false);
  assert.equal(second.ok, false);
  if (!first.ok && !second.ok) {
    assert.deepEqual(first.diagnostics, second.diagnostics);
  }
});
