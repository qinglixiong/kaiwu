import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProjectManifest } from '../types/index.js';
import { readContractFixture } from '../../test-utils/registry.ts';
import { resolveProjectLocations, type LocationResolutionBudget } from '../src/node/locations.ts';
import { createBudgetUsage } from '../src/core/budget.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../../../');
const roots: string[] = [];

const budget: LocationResolutionBudget = {
  maxFiles: 100,
  maxEntries: 1000,
  maxDepth: 12,
  maxBytes: 1024 * 1024,
};

async function createRoot(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kaiwu-s03-locations-nested-'));
  roots.push(root);
  return root;
}

function baseManifest(): ProjectManifest {
  const manifest = readContractFixture<ProjectManifest>(
    REPO,
    'platform/public/contracts/project-model/fixtures/valid/project-minimal.json',
  );
  return {
    ...manifest,
    modules: [],
    locations: [{ locationId: 'root', kind: 'workspace-root', path: '.', required: true, include: [], exclude: [] }],
  };
}

async function writeFile(root: string, relativePath: string, content = 'content'): Promise<void> {
  const filePath = path.join(root, ...relativePath.split('/'));
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, 'utf8');
}

function relativePathsOf(result: Awaited<ReturnType<typeof resolveProjectLocations>>): string[] {
  assert.equal(result.ok, true);
  if (!result.ok) return [];
  return result.value.locations.flatMap((location) => location.files.map((file) => file.relativePath)).sort();
}

test.afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })));
});

test('without exclusions a parent Project still owns files of a nested Project', async () => {
  const root = await createRoot();
  await writeFile(root, 'src/app.ts');
  await writeFile(root, 'packages/child/src/child.ts');

  const result = await resolveProjectLocations(root, baseManifest(), budget);

  assert.deepEqual(relativePathsOf(result), ['packages/child/src/child.ts', 'src/app.ts']);
});

test('two Projects resolving their own roots never count the same file twice', async () => {
  const root = await createRoot();
  const childRoot = path.join(root, 'packages', 'child');
  await writeFile(root, 'src/app.ts');
  await writeFile(root, 'packages/child/src/child.ts');

  const parent = await resolveProjectLocations(root, baseManifest(), budget, {
    excludedProjectRoots: [childRoot],
  });
  const child = await resolveProjectLocations(childRoot, baseManifest(), budget);

  assert.deepEqual(relativePathsOf(parent), ['src/app.ts']);
  assert.deepEqual(relativePathsOf(child), ['src/child.ts']);
});

test('shared usage accounting accumulates across nested Location resolutions', async () => {
  const root = await createRoot();
  const childRoot = path.join(root, 'packages', 'child');
  await writeFile(root, 'src/app.ts', 'parent');
  await writeFile(root, 'packages/child/src/child.ts', 'child');
  const usage = createBudgetUsage();

  const parent = await resolveProjectLocations(root, baseManifest(), budget, {
    usage,
    excludedProjectRoots: [childRoot],
  });
  assert.equal(parent.ok, true);
  const afterParent = usage.files;
  assert.equal(afterParent, 1);

  const child = await resolveProjectLocations(childRoot, baseManifest(), budget, { usage });
  assert.equal(child.ok, true);
  assert.equal(usage.files, 2);
  assert.ok(usage.bytes > 0);
});
