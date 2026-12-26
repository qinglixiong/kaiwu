import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProjectManifest } from '../../../platform/public/contracts/project-model/src/index.ts';
import { resolveProjectLocations } from '../../../platform/public/contracts/project-model/src/locations.ts';
import { createBudgetUsage } from '../../../platform/public/contracts/project-model/src/budget.ts';
import { generateUuidV7 } from '../../../platform/public/contracts/project-model/src/identity.ts';
import { discoverProjects } from '../manager/discovery.ts';
import { ManagerError } from '../manager/errors.ts';
import {
  copyManagedProject,
  createManagedProject,
  initManagedProject,
} from '../manager/project.ts';
import {
  getWorkspaceStatus,
  initializeWorkspace,
  listWorkspaceMembers,
  loadWorkspace,
  relocateWorkspaceMember,
  removeWorkspaceMember,
  upsertWorkspaceMember,
} from '../manager/workspace.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

async function withTemp(fn: (root: string) => Promise<void>): Promise<void> {
  const root = realpathSync(await mkdtemp(path.join(tmpdir(), 'kaiwu-manager-')));
  try {
    await fn(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

function git(cwd: string, args: string[]): string {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout.trim();
}

async function expectCode(promise: Promise<unknown>, code: string, exitCode?: number): Promise<ManagerError> {
  try {
    await promise;
    assert.fail(`expected ManagerError ${code}`);
  } catch (error) {
    assert.ok(error instanceof ManagerError, `expected ManagerError, got ${String(error)}`);
    assert.equal(error.code, code);
    if (exitCode !== undefined) assert.equal(error.exitCode, exitCode);
    return error;
  }
}

test('workspace init creates local descriptor and projects directory without a shared manifest', async () => {
  await withTemp(async (root) => {
    const result = await initializeWorkspace({ dir: 'ws', name: 'My Workspace', cwd: root });
    assert.equal(result.created, true);
    assert.equal(result.name, 'My Workspace');
    const local = JSON.parse(await readFile(path.join(result.rootPath, '.kaiwu/workspace.local.json'), 'utf8'));
    assert.equal(local.schema, 'kaiwu.workspace-local/1');
    assert.equal(local.workspaceId, result.workspaceId);
    assert.deepEqual(local.externalMembers, []);
    await assert.rejects(readFile(path.join(result.rootPath, 'kaiwu.workspace.json')));
    const listed = await listWorkspaceMembers(result.rootPath);
    assert.deepEqual(listed.members, []);
    await expectCode(initializeWorkspace({ dir: 'ws', cwd: root }), 'WORKSPACE_ALREADY_EXISTS', 3);
  });
});

test('project create in a workspace writes a valid manifest, shared member and independent Git root', async () => {
  await withTemp(async (root) => {
    const workspace = await initializeWorkspace({ dir: 'ws', cwd: root });
    const created = await createManagedProject({ name: 'demo-app', title: 'Demo App', workspace: workspace.rootPath, cwd: root });
    assert.equal(created.projectId.length, 36);
    assert.equal(created.gitInitialized, true);
    assert.equal(created.workspace?.scope, 'workspace');
    assert.equal(created.workspace?.memberId, 'demo-app');

    const manifest = JSON.parse(await readFile(path.join(created.rootPath, 'kaiwu.project.json'), 'utf8'));
    assert.equal(manifest.schema, 'kaiwu.project/1');
    assert.equal(manifest.projectId, created.projectId);
    assert.equal(manifest.name, 'Demo App');
    assert.equal(manifest.kind, 'service');
    assert.deepEqual(manifest.workspaceRef, { workspaceId: workspace.workspaceId });
    assert.deepEqual(manifest.repository, undefined);

    const loaded = await loadProjectManifest(created.rootPath);
    assert.equal(loaded.ok, true);
    const locations = await resolveProjectLocations(created.rootPath, loaded.ok ? loaded.value : ({} as never), {
      maxFiles: 20000, maxEntries: 100000, maxDepth: 32, maxBytes: 64 * 1024 * 1024,
    }, { usage: createBudgetUsage() });
    assert.equal(locations.ok, true, locations.ok ? '' : JSON.stringify(locations.diagnostics));

    const shared = JSON.parse(await readFile(path.join(workspace.rootPath, 'kaiwu.workspace.json'), 'utf8'));
    assert.equal(shared.workspaceId, workspace.workspaceId);
    assert.deepEqual(shared.members.map((member: { memberId: string; path: string }) => [member.memberId, member.path]), [['demo-app', 'projects/demo-app']]);
    assert.equal(git(created.rootPath, ['rev-parse', '--show-toplevel']), created.rootPath);

    const status = await getWorkspaceStatus(workspace.rootPath);
    assert.equal(status.ok, true, JSON.stringify(status.diagnostics));
    assert.equal(status.members[0]?.git, 'root');
  });
});

test('external projects are registered in the local overlay and never force workspace-root membership', async () => {
  await withTemp(async (root) => {
    const workspace = await initializeWorkspace({ dir: 'ws', cwd: root });
    const created = await createManagedProject({
      name: 'outside-app',
      title: 'Outside App',
      template: 'static-site',
      workspace: workspace.rootPath,
      path: path.join(root, 'apps/outside-app'),
      cwd: root,
    });
    assert.equal(created.workspace?.scope, 'external');
    await assert.rejects(readFile(path.join(workspace.rootPath, 'kaiwu.workspace.json')));
    const local = JSON.parse(await readFile(path.join(workspace.rootPath, '.kaiwu/workspace.local.json'), 'utf8'));
    assert.equal(local.externalMembers.length, 1);
    assert.equal(local.externalMembers[0].memberId, 'outside-app');
    assert.equal(local.externalMembers[0].kind, 'project');
    assert.equal(local.externalMembers[0].projectId, created.projectId);
    assert.ok(local.externalMembers[0].path.startsWith('..'));
    const loaded = await loadWorkspace(workspace.rootPath);
    assert.equal(loaded.members[0]?.scope, 'external');
    const status = await getWorkspaceStatus(workspace.rootPath);
    assert.equal(status.ok, true, JSON.stringify(status.diagnostics));
    assert.equal(status.members[0]?.git, 'root');
  });
});

test('attach, idempotent add, detach without deleting files, and relocate after a move', async () => {
  await withTemp(async (root) => {
    const workspace = await initializeWorkspace({ dir: 'ws', cwd: root });
    const project = await createManagedProject({ name: 'existing-app', title: 'Existing App', cwd: root, git: false });
    const first = await upsertWorkspaceMember({ workspaceRoot: workspace.rootPath, projectPath: project.rootPath });
    assert.equal(first.changed, true);
    assert.equal(first.scope, 'external');
    const second = await upsertWorkspaceMember({ workspaceRoot: workspace.rootPath, projectPath: project.rootPath });
    assert.equal(second.changed, false);

    const moved = path.join(root, 'moved-existing-app');
    await rename(project.rootPath, moved);
    const beforeRelocate = await getWorkspaceStatus(workspace.rootPath);
    assert.equal(beforeRelocate.ok, false);
    assert.ok(beforeRelocate.diagnostics.some((item) => item.code === 'MEMBER_PATH_MISSING'));

    const relocated = await relocateWorkspaceMember({ workspaceRoot: workspace.rootPath, memberId: 'existing-app', newPath: moved });
    assert.equal(relocated.changed, true);
    assert.equal(relocated.member.absolutePath, moved);
    const afterRelocate = await getWorkspaceStatus(workspace.rootPath);
    assert.equal(afterRelocate.members[0]?.absolutePath, moved);
    assert.equal(afterRelocate.diagnostics.some((item) => item.code === 'MEMBER_PATH_MISSING'), false);

    const removed = await removeWorkspaceMember({ workspaceRoot: workspace.rootPath, memberId: 'existing-app' });
    assert.equal(removed.removed, true);
    assert.equal((await listWorkspaceMembers(workspace.rootPath)).members.length, 0);
    // Removing membership never deletes the project directory or its manifest.
    assert.equal((await loadProjectManifest(moved)).ok, true);
    const removedAgain = await removeWorkspaceMember({ workspaceRoot: workspace.rootPath, memberId: 'existing-app' });
    assert.equal(removedAgain.removed, false);
  });
});

test('relocating across the workspace boundary moves membership between shared manifest and local overlay', async () => {
  await withTemp(async (root) => {
    const workspace = await initializeWorkspace({ dir: 'ws', cwd: root });
    const project = await createManagedProject({ name: 'in-app', title: 'In App', workspace: workspace.rootPath, cwd: root });
    const outside = path.join(root, 'outside-in-app');
    await rename(project.rootPath, outside);
    const relocated = await relocateWorkspaceMember({ workspaceRoot: workspace.rootPath, memberId: 'in-app', newPath: outside });
    assert.equal(relocated.scope, 'external');
    assert.equal(relocated.sharedManifestRemoved, true);
    await assert.rejects(readFile(path.join(workspace.rootPath, 'kaiwu.workspace.json')));
    const local = JSON.parse(await readFile(path.join(workspace.rootPath, '.kaiwu/workspace.local.json'), 'utf8'));
    assert.equal(local.externalMembers[0].memberId, 'in-app');

    const backInside = path.join(workspace.rootPath, 'projects/in-app');
    await rename(outside, backInside);
    const back = await relocateWorkspaceMember({ workspaceRoot: workspace.rootPath, memberId: 'in-app', newPath: backInside });
    assert.equal(back.scope, 'workspace');
    const shared = JSON.parse(await readFile(path.join(workspace.rootPath, 'kaiwu.workspace.json'), 'utf8'));
    assert.equal(shared.members[0].path, 'projects/in-app');
    const localAfter = JSON.parse(await readFile(path.join(workspace.rootPath, '.kaiwu/workspace.local.json'), 'utf8'));
    assert.deepEqual(localAfter.externalMembers, []);
  });
});

test('status detects a non-Git project nested in a workspace repository and repository members', async () => {
  await withTemp(async (root) => {
    const workspace = await initializeWorkspace({ dir: 'ws', cwd: root });
    git(workspace.rootPath, ['init', '-b', 'main']);
    const project = await createManagedProject({ name: 'nested-app', title: 'Nested App', workspace: workspace.rootPath, cwd: root, git: false });
    const status = await getWorkspaceStatus(workspace.rootPath);
    assert.equal(status.ok, false);
    assert.ok(status.diagnostics.some((item) => item.code === 'MEMBER_NESTED_GIT_REPOSITORY' && item.memberId === 'nested-app'));
    // A project with its own Git root inside the workspace repository is independent.
    git(project.rootPath, ['init', '-b', 'main']);
    const independent = await getWorkspaceStatus(workspace.rootPath);
    assert.equal(independent.ok, true, JSON.stringify(independent.diagnostics));

    const plainRepo = path.join(root, 'platform-like-repo');
    await mkdir(plainRepo);
    git(plainRepo, ['init', '-b', 'main']);
    const repository = await upsertWorkspaceMember({ workspaceRoot: workspace.rootPath, projectPath: plainRepo, as: 'repository' });
    assert.equal(repository.scope, 'external');
    assert.equal(repository.member.kind, 'repository');
    const withRepository = await getWorkspaceStatus(workspace.rootPath);
    assert.equal(withRepository.ok, true, JSON.stringify(withRepository.diagnostics));
  });
});

test('project init only accepts an empty or git-only directory and rejects overwrites', async () => {
  await withTemp(async (root) => {
    const empty = path.join(root, 'empty-app');
    await mkdir(empty);
    const dry = await initManagedProject({ dir: empty, name: 'empty-app', cwd: root, dryRun: true });
    assert.equal(dry.dryRun, true);
    assert.deepEqual(await import('node:fs/promises').then((fs) => fs.readdir(empty)), []);

    const created = await initManagedProject({ dir: empty, name: 'empty-app', title: 'Empty App', cwd: root });
    assert.equal(created.rootPath, empty);
    assert.equal(created.gitInitialized, true);
    assert.equal((await loadProjectManifest(empty)).ok, true);
    assert.equal(git(empty, ['rev-parse', '--show-toplevel']), empty);
    await expectCode(initManagedProject({ dir: empty, name: 'empty-app', cwd: root }), 'PROJECT_ALREADY_INITIALIZED', 3);

    const nonEmpty = path.join(root, 'non-empty');
    await mkdir(nonEmpty);
    await writeFile(path.join(nonEmpty, 'notes.txt'), 'keep me\n');
    await expectCode(initManagedProject({ dir: nonEmpty, name: 'non-empty', cwd: root }), 'PROJECT_DIRECTORY_NOT_EMPTY', 3);
    assert.equal(await readFile(path.join(nonEmpty, 'notes.txt'), 'utf8'), 'keep me\n');

    const gitOnly = path.join(root, 'git-only');
    await mkdir(gitOnly);
    git(gitOnly, ['init', '-b', 'main']);
    const inGit = await initManagedProject({ dir: gitOnly, name: 'git-only', cwd: root });
    assert.equal(inGit.gitInitialized, false);
    assert.equal(git(gitOnly, ['rev-parse', '--show-toplevel']), gitOnly);
  });
});

test('project copy creates an independent identity, excludes .git/secrets/symlinks, and keeps the source intact', async () => {
  await withTemp(async (root) => {
    const source = await createManagedProject({ name: 'source-app', title: 'Source App', cwd: root });
    const sourceManifestBefore = JSON.parse(await readFile(path.join(source.rootPath, 'kaiwu.project.json'), 'utf8'));
    await writeFile(path.join(source.rootPath, '.env'), 'SECRET=do-not-copy\n');
    await symlink(path.join(source.rootPath, 'README.md'), path.join(source.rootPath, 'linked-readme.md'));

    const copied = await copyManagedProject({ source: source.rootPath, name: 'copied-app', title: 'Copied App', cwd: root });
    assert.notEqual(copied.projectId, source.projectId);
    assert.equal(copied.sourceProjectId, source.projectId);
    assert.equal(copied.skippedSymlinks, 1);
    const copiedManifest = JSON.parse(await readFile(path.join(copied.rootPath, 'kaiwu.project.json'), 'utf8'));
    assert.equal(copiedManifest.projectId, copied.projectId);
    assert.equal(copiedManifest.name, 'Copied App');
    assert.equal(copiedManifest.repository, undefined);
    assert.equal(copiedManifest.workspaceRef, undefined);
    await assert.rejects(readFile(path.join(copied.rootPath, '.env')));
    await assert.rejects(readFile(path.join(copied.rootPath, 'linked-readme.md')));
    assert.equal(git(copied.rootPath, ['rev-parse', '--show-toplevel']), copied.rootPath);
    assert.notEqual(git(copied.rootPath, ['rev-parse', '--absolute-git-dir']), git(source.rootPath, ['rev-parse', '--absolute-git-dir']));
    const sourceManifestAfter = JSON.parse(await readFile(path.join(source.rootPath, 'kaiwu.project.json'), 'utf8'));
    assert.deepEqual(sourceManifestAfter, sourceManifestBefore);
    assert.equal(await readFile(path.join(source.rootPath, '.env'), 'utf8'), 'SECRET=do-not-copy\n');
    await expectCode(copyManagedProject({ source: source.rootPath, name: 'copied-app', cwd: root }), 'PROJECT_DIRECTORY_EXISTS', 3);
  });
});

test('path safety rejects platform-repo targets, existing targets and nested Git repositories', async () => {
  await withTemp(async (root) => {
    const insidePlatform = path.join(REPO_ROOT, `.kaiwu-manager-test-${generateUuidV7()}`);
    await expectCode(createManagedProject({ name: 'inside-platform', title: 'Inside', path: insidePlatform, cwd: root }), 'PROJECT_INSIDE_PLATFORM_REPO', 1);
    await assert.rejects(readFile(path.join(insidePlatform, 'kaiwu.project.json')));

    const parentRepo = path.join(root, 'parent-repo');
    await mkdir(parentRepo);
    git(parentRepo, ['init', '-b', 'main']);
    const target = path.join(parentRepo, 'nested-app');
    await expectCode(createManagedProject({ name: 'nested-app', title: 'Nested', path: target, cwd: root }), 'NESTED_GIT_REPOSITORY', 3);
    await assert.rejects(readFile(path.join(target, 'kaiwu.project.json')));
    const allowed = await createManagedProject({ name: 'nested-app', title: 'Nested', path: target, cwd: root, allowNestedGit: true });
    assert.equal(allowed.gitInitialized, true);
    await expectCode(createManagedProject({ name: 'nested-app', title: 'Nested', path: target, cwd: root }), 'PROJECT_DIRECTORY_EXISTS', 3);
  });
});

test('discovery stops at project roots, reports invalid candidates, and skips symlinks by default', async () => {
  await withTemp(async (root) => {
    const scanRoot = path.join(root, 'scan');
    await mkdir(scanRoot);
    const app = await createManagedProject({ name: 'app-one', title: 'App One', path: path.join(scanRoot, 'apps/app-one'), cwd: root, git: false });
    const nestedRoot = path.join(app.rootPath, 'nested');
    await mkdir(nestedRoot);
    const nestedManifest = JSON.parse(await readFile(path.join(app.rootPath, 'kaiwu.project.json'), 'utf8'));
    nestedManifest.projectId = generateUuidV7();
    nestedManifest.name = 'Nested Project';
    await writeFile(path.join(nestedRoot, 'kaiwu.project.json'), JSON.stringify(nestedManifest, null, 2));
    const invalidRoot = path.join(scanRoot, 'broken');
    await mkdir(invalidRoot);
    await writeFile(path.join(invalidRoot, 'kaiwu.project.json'), '{"schema":"kaiwu.project/1"}\n');
    const outside = path.join(root, 'outside');
    await createManagedProject({ name: 'outside-one', title: 'Outside One', path: outside, cwd: root, git: false });
    await symlink(outside, path.join(scanRoot, 'linked-outside'));

    const result = await discoverProjects(scanRoot);
    assert.deepEqual(result.projects.map((project) => project.relativePath), ['apps/app-one']);
    assert.equal(result.projects[0]?.projectId, app.projectId);
    assert.deepEqual(result.invalid.map((item) => item.relativePath), ['broken']);
    assert.ok(result.skippedSymlinks >= 1);
    assert.equal(result.truncated, false);
    // Discovery is read-only and never auto-registers members.
    await assert.rejects(readFile(path.join(scanRoot, 'kaiwu.workspace.json')));
  });
});

test('workspace root acts as an implicit project context, while nested workspace init is rejected', async () => {
  await withTemp(async (root) => {
    const workspace = await initializeWorkspace({ dir: 'ws', cwd: root });
    const created = await createManagedProject({ name: 'implicit-app', title: 'Implicit App', cwd: workspace.rootPath });
    assert.equal(created.workspace?.scope, 'workspace');
    assert.equal(created.rootPath, path.join(workspace.rootPath, 'projects/implicit-app'));
    const shared = JSON.parse(await readFile(path.join(workspace.rootPath, 'kaiwu.workspace.json'), 'utf8'));
    assert.equal(shared.members[0].memberId, 'implicit-app');
    await expectCode(initializeWorkspace({ dir: 'nested-ws', cwd: workspace.rootPath }), 'WORKSPACE_NESTED', 3);
    const emptyNested = path.join(workspace.rootPath, 'empty-nested');
    await mkdir(emptyNested);
    await expectCode(initializeWorkspace({ dir: emptyNested, cwd: root }), 'WORKSPACE_NESTED', 3);
    assert.deepEqual(await import('node:fs/promises').then((fs) => fs.readdir(emptyNested)), []);
  });
});

test('workspace init can create missing parent directories and rolls back on failure', async () => {
  await withTemp(async (root) => {
    const result = await initializeWorkspace({ dir: 'a/b/new-ws', cwd: root });
    assert.equal(result.created, true);
    assert.equal((await loadWorkspace(result.rootPath)).workspaceId, result.workspaceId);
    const blocked = path.join(root, 'blocked');
    await writeFile(blocked, 'file, not directory\n');
    await expectCode(initializeWorkspace({ dir: 'blocked/child', cwd: root }), 'PATH_INVALID', 1);
    assert.equal(await readFile(blocked, 'utf8'), 'file, not directory\n');
    await expectCode(initializeWorkspace({ dir: path.join(REPO_ROOT, `.kaiwu-ws-test-${generateUuidV7()}`), cwd: root }), 'WORKSPACE_INSIDE_PLATFORM_REPO', 1);
  });
});
