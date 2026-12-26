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
  createBudgetUsage,
  isResolutionBudgetValid,
  toWorkspaceBudget,
  type ResolutionBudget,
} from '../src/budget.ts';
import { resolveProjectLocations, type LocationResolutionBudget } from '../src/locations.ts';
import { resolveWorkspace, type WorkspaceResolutionBudget } from '../src/workspace-resolver.ts';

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
  maxTotalManifestBytes: 1_000_000,
};

function unifiedBudget(): ResolutionBudget {
  return {
    ...locationBudget,
    maxMembers: workspaceBudget.maxMembers,
    maxProjects: workspaceBudget.maxProjects,
    maxPathEntries: workspaceBudget.maxPathEntries,
    maxManifestBytes: workspaceBudget.maxTotalManifestBytes,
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

test('createBudgetUsage starts every counter at zero and accepts a seed', () => {
  assert.deepEqual(createBudgetUsage(), {
    files: 0,
    entries: 0,
    bytes: 0,
    members: 0,
    projects: 0,
    pathEntries: 0,
    manifestBytes: 0,
  });
  assert.equal(createBudgetUsage({ files: 3 }).files, 3);
});

test('isResolutionBudgetValid enforces positive safe integers and allows maxDepth 0', () => {
  assert.equal(isResolutionBudgetValid(unifiedBudget()), true);
  assert.equal(isResolutionBudgetValid({ ...unifiedBudget(), maxDepth: 0 }), true);
  assert.equal(isResolutionBudgetValid({ ...unifiedBudget(), maxFiles: 0 }), false);
  assert.equal(isResolutionBudgetValid({ ...unifiedBudget(), maxMembers: -1 }), false);
  assert.equal(isResolutionBudgetValid({ ...unifiedBudget(), maxBytes: 1.5 }), false);
  assert.equal(isResolutionBudgetValid({ ...unifiedBudget(), maxDepth: -1 }), false);
});

test('toWorkspaceBudget projects the unified limits onto the narrow Step 2D contract', () => {
  const mapped = toWorkspaceBudget({ ...unifiedBudget(), maxManifestBytes: 4242 });
  assert.deepEqual(mapped, {
    maxMembers: workspaceBudget.maxMembers,
    maxProjects: workspaceBudget.maxProjects,
    maxPathEntries: workspaceBudget.maxPathEntries,
    maxTotalManifestBytes: 4242,
  });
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
  assert.equal(usage.files, 3);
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
  const tight: WorkspaceResolutionBudget = { ...workspaceBudget, maxTotalManifestBytes: consumed + 1 };
  const initial = await resolveWorkspace(root, tight, { usage });
  const repeated = await resolveWorkspace(root, tight, { usage });

  assert.equal(initial.ok, true);
  assert.equal(repeated.ok, false);
  if (!repeated.ok) {
    assert.ok(repeated.diagnostics.some((item) => item.code === 'WORKSPACE_RESOLUTION_BUDGET_EXCEEDED'));
  }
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
});
