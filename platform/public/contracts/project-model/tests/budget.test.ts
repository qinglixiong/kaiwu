import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProjectManifest, WorkspaceManifest } from '../types/index.js';
import { readContractFixture } from '../../test-utils/registry.ts';
import {
  canConsumeBudget,
  consumeBudget,
  createBudgetUsage,
  isBudgetUsageValid,
  isResolutionBudgetValid,
  type ResolutionBudget,
} from '../src/core/budget.ts';
import { resolveProjectLocations, type LocationResolutionBudget } from '../src/node/locations.ts';
import { resolveWorkspace, type WorkspaceResolutionBudget } from '../src/node/workspace-resolver.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../../../');

const locationBudget: LocationResolutionBudget = {
  maxFiles: 100,
  maxEntries: 1000,
  maxDepth: 12,
  maxBytes: 1024 * 1024,
};

const workspaceBudget: WorkspaceResolutionBudget = {
  maxMembers: 32,
  maxProjects: 16,
  maxPathEntries: 1000,
  maxManifestBytes: 1_000_000,
};

function unifiedBudget(): ResolutionBudget {
  return {
    ...locationBudget,
    maxMembers: workspaceBudget.maxMembers,
    maxProjects: workspaceBudget.maxProjects,
    maxPathEntries: workspaceBudget.maxPathEntries,
    maxManifestBytes: workspaceBudget.maxManifestBytes,
  };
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

function manifestWithRootLocation(base: ProjectManifest): ProjectManifest {
  return {
    ...base,
    locations: [{ locationId: 'root', kind: 'workspace-root', path: '.', required: true, include: [], exclude: [] }],
  };
}

async function writeFile(root: string, relativePath: string, content = 'x'): Promise<void> {
  const filePath = path.join(root, ...relativePath.split('/'));
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, 'utf8');
}

async function createRoot(t: TestContext, prefix = 'kaiwu-budget-'): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  t.after(async () => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

async function singleFileRoot(t: TestContext, name: string): Promise<string> {
  const dir = await createRoot(t, 'kaiwu-budget-' + name + '-');
  await writeFile(dir, name + '.ts');
  return dir;
}

test('createBudgetUsage starts every counter at zero and usage validation rejects invalid counters', () => {
  const usage = createBudgetUsage();
  assert.deepEqual(usage, {
    files: 0,
    entries: 0,
    bytes: 0,
    members: 0,
    projects: 0,
    pathEntries: 0,
    manifestBytes: 0,
  });
  assert.equal(isBudgetUsageValid(usage), true);
  assert.equal(isBudgetUsageValid({ ...usage, files: -1 }), false);
  assert.equal(isBudgetUsageValid({ ...usage, bytes: 1.5 }), false);
});

test('budget consumption is atomic and never advances a counter beyond its limit', () => {
  const usage = createBudgetUsage();
  assert.equal(canConsumeBudget(usage, 'files', 2, 2), true);
  assert.equal(consumeBudget(usage, 'files', 2, 2), true);
  assert.equal(consumeBudget(usage, 'files', 1, 2), false);
  assert.equal(usage.files, 2);
});

test('isResolutionBudgetValid enforces positive safe integers and allows maxDepth 0', () => {
  assert.equal(isResolutionBudgetValid(unifiedBudget()), true);
  assert.equal(isResolutionBudgetValid({ ...unifiedBudget(), maxDepth: 0 }), true);
  assert.equal(isResolutionBudgetValid({ ...unifiedBudget(), maxFiles: 0 }), false);
  assert.equal(isResolutionBudgetValid({ ...unifiedBudget(), maxMembers: -1 }), false);
  assert.equal(isResolutionBudgetValid({ ...unifiedBudget(), maxBytes: 1.5 }), false);
  assert.equal(isResolutionBudgetValid({ ...unifiedBudget(), maxDepth: -1 }), false);
});



test('Step 2C keeps accepting its narrow four-field budget unchanged', async (t) => {
  const root = await createRoot(t);
  await writeFile(root, 'app.ts');

  const result = await resolveProjectLocations(root, manifestWithRootLocation(project()), locationBudget);

  assert.equal(result.ok, true);
});

test('Step 2C accepts the unified superset budget and ignores unrelated limits', async (t) => {
  const root = await createRoot(t);
  await writeFile(root, 'app.ts');

  const result = await resolveProjectLocations(root, manifestWithRootLocation(project()), unifiedBudget());

  assert.equal(result.ok, true);
});

test('a shared usage object makes nested Location resolutions consume one quota', async (t) => {
  const first = await singleFileRoot(t, 'alpha');
  const second = await singleFileRoot(t, 'beta');
  const third = await singleFileRoot(t, 'gamma');
  const manifest = manifestWithRootLocation(project());
  const budget: LocationResolutionBudget = { ...locationBudget, maxFiles: 2 };
  const usage = createBudgetUsage();

  const one = await resolveProjectLocations(first, manifest, budget, { usage });
  const two = await resolveProjectLocations(second, manifest, budget, { usage });
  const three = await resolveProjectLocations(third, manifest, budget, { usage });

  assert.equal(one.ok, true);
  assert.equal(two.ok, true);
  assert.equal(three.ok, false);
  if (!three.ok) assert.equal(three.diagnostics[0]?.code, 'LOCATION_RESOLUTION_BUDGET_EXCEEDED');
  assert.equal(usage.files, 2);
});

test('without a shared usage object each Location resolution gets a fresh quota', async (t) => {
  const first = await singleFileRoot(t, 'alpha');
  const second = await singleFileRoot(t, 'beta');
  const third = await singleFileRoot(t, 'gamma');
  const manifest = manifestWithRootLocation(project());
  const budget: LocationResolutionBudget = { ...locationBudget, maxFiles: 2 };

  for (const root of [first, second, third]) {
    const result = await resolveProjectLocations(root, manifest, budget);
    assert.equal(result.ok, true);
  }
});

test('a shared usage object makes Workspace manifest bytes cumulative across runs', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  await writeFile(root, 'kaiwu.workspace.json', JSON.stringify(ws));
  await writeFile(root, 'kaiwu.project.json', JSON.stringify(project(ws.members[0]!.ref.projectId)));

  const probe = createBudgetUsage();
  const first = await resolveWorkspace(root, workspaceBudget, { usage: probe });
  assert.equal(first.ok, true);
  const consumed = probe.manifestBytes;
  assert.ok(consumed > 0);

  const usage = createBudgetUsage();
  const tight: WorkspaceResolutionBudget = { ...workspaceBudget, maxManifestBytes: consumed + 1 };
  const initial = await resolveWorkspace(root, tight, { usage });
  const repeated = await resolveWorkspace(root, tight, { usage });

  assert.equal(initial.ok, true);
  assert.equal(repeated.ok, false);
  if (!repeated.ok) {
    assert.ok(repeated.diagnostics.some((item) => item.code === 'WORKSPACE_RESOLUTION_BUDGET_EXCEEDED'));
  }
  assert.equal(usage.manifestBytes, consumed);
});

test('a shared usage object makes member counts cumulative across runs', async (t) => {
  const root = await createRoot(t);
  const ws = workspace();
  await writeFile(root, 'kaiwu.workspace.json', JSON.stringify(ws));
  await writeFile(root, 'kaiwu.project.json', JSON.stringify(project(ws.members[0]!.ref.projectId)));

  const usage = createBudgetUsage();
  const budget: WorkspaceResolutionBudget = { ...workspaceBudget, maxMembers: 1 };
  const initial = await resolveWorkspace(root, budget, { usage });
  const repeated = await resolveWorkspace(root, budget, { usage });

  assert.equal(initial.ok, true);
  assert.equal(repeated.ok, false);
  if (!repeated.ok) {
    assert.ok(repeated.diagnostics.some((item) => item.code === 'WORKSPACE_RESOLUTION_BUDGET_EXCEEDED'));
  }
  assert.equal(usage.members, 1);
});


test('one BudgetUsage object accounts for both Workspace manifests and Project Location files', async (t) => {
  const workspaceRoot = await createRoot(t, 'kaiwu-budget-combined-');
  const projectRoot = path.join(workspaceRoot, 'apps', 'app');
  await fs.mkdir(projectRoot, { recursive: true });
  const ws = workspace();
  const projectId = ws.members[0]!.ref.projectId;
  ws.members = [{ memberId: 'app', ref: { kind: 'project', projectId }, path: 'apps/app' }];
  await writeFile(workspaceRoot, 'kaiwu.workspace.json', JSON.stringify(ws));
  await writeFile(projectRoot, 'kaiwu.project.json', JSON.stringify(project(projectId)));
  await writeFile(projectRoot, 'app.ts', 'source');

  const usage = createBudgetUsage();
  const unified = unifiedBudget();
  const workspaceResult = await resolveWorkspace(workspaceRoot, unified, { usage });
  assert.equal(workspaceResult.ok, true);
  assert.ok(usage.members > 0);
  assert.ok(usage.projects > 0);
  assert.ok(usage.pathEntries > 0);
  assert.ok(usage.manifestBytes > 0);

  const locationResult = await resolveProjectLocations(
    projectRoot,
    manifestWithRootLocation(project(projectId)),
    unified,
    { usage },
  );
  assert.equal(locationResult.ok, true);
  assert.ok(usage.files > 0);
  assert.ok(usage.entries > 0);
  assert.ok(usage.bytes > 0);
});


test('Location byte and file counters do not advance when the next file exceeds either limit', async (t) => {
  const first = await createRoot(t, 'kaiwu-budget-small-');
  const second = await createRoot(t, 'kaiwu-budget-large-');
  await writeFile(first, 'small.ts', 'x');
  await writeFile(second, 'large.ts', 'oversized');
  const usage = createBudgetUsage();
  const manifest = manifestWithRootLocation(project());
  const budget: LocationResolutionBudget = { ...locationBudget, maxFiles: 2, maxBytes: 2 };

  const one = await resolveProjectLocations(first, manifest, budget, { usage });
  const two = await resolveProjectLocations(second, manifest, budget, { usage });

  assert.equal(one.ok, true);
  assert.equal(two.ok, false);
  assert.equal(usage.files, 1);
  assert.equal(usage.bytes, 1);
});

test('one directory entry consumes one maxEntries unit, not two', async (t) => {
  const root = await createRoot(t, 'kaiwu-budget-entry-');
  await writeFile(root, 'only.ts', 'x');
  const usage = createBudgetUsage();
  const result = await resolveProjectLocations(
    root,
    manifestWithRootLocation(project()),
    { ...locationBudget, maxEntries: 1 },
    { usage },
  );
  assert.equal(result.ok, true);
  assert.equal(usage.entries, 1);
});

test('Workspace path-entry counters remain within the limit after a failed repeated resolution', async (t) => {
  const root = await createRoot(t, 'kaiwu-budget-path-');
  const projectRoot = path.join(root, 'apps', 'app');
  await fs.mkdir(projectRoot, { recursive: true });
  const ws = workspace();
  const projectId = ws.members[0]!.ref.projectId;
  ws.members = [{ memberId: 'app', ref: { kind: 'project', projectId }, path: 'apps/app' }];
  await writeFile(root, 'kaiwu.workspace.json', JSON.stringify(ws));
  await writeFile(projectRoot, 'kaiwu.project.json', JSON.stringify(project(projectId)));
  const usage = createBudgetUsage();
  const budget: WorkspaceResolutionBudget = { ...workspaceBudget, maxPathEntries: 3 };

  const first = await resolveWorkspace(root, budget, { usage });
  const second = await resolveWorkspace(root, budget, { usage });

  assert.equal(first.ok, true);
  assert.equal(second.ok, false);
  assert.equal(usage.pathEntries, 3);
});

test('Location resolver snapshots the supplied BudgetUsage reference before asynchronous filesystem work', async (t) => {
  const root = await createRoot(t, 'kaiwu-budget-snapshot-');
  await writeFile(root, 'only.ts', 'x');
  const firstUsage = createBudgetUsage();
  const replacementUsage = createBudgetUsage();
  const options = { usage: firstUsage };
  const pending = resolveProjectLocations(root, manifestWithRootLocation(project()), locationBudget, options);
  options.usage = replacementUsage;
  const result = await pending;

  assert.equal(result.ok, true);
  assert.ok(firstUsage.files > 0);
  assert.equal(replacementUsage.files, 0);
});


test('Workspace resolver snapshots the supplied BudgetUsage reference before asynchronous filesystem work', async (t) => {
  const root = await createRoot(t, 'kaiwu-budget-workspace-snapshot-');
  const ws = workspace();
  await writeFile(root, 'kaiwu.workspace.json', JSON.stringify(ws));
  await writeFile(root, 'kaiwu.project.json', JSON.stringify(project(ws.members[0]!.ref.projectId)));
  const firstUsage = createBudgetUsage();
  const replacementUsage = createBudgetUsage();
  const options = { usage: firstUsage };
  const pending = resolveWorkspace(root, workspaceBudget, options);
  options.usage = replacementUsage;
  const result = await pending;

  assert.equal(result.ok, true);
  assert.ok(firstUsage.manifestBytes > 0);
  assert.equal(replacementUsage.manifestBytes, 0);
});
