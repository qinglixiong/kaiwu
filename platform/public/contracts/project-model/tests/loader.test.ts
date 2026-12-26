import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadProjectManifest } from '../src/node/load.ts';
import { readContractFixture } from '../../test-utils/registry.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../../../');
const temporaryRoots: string[] = [];

async function createRoot(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kaiwu-s03-project-'));
  temporaryRoots.push(root);
  return root;
}

async function writeValidManifest(filePath: string): Promise<void> {
  const value = readContractFixture(REPO, 'platform/public/contracts/project-model/fixtures/valid/project-minimal.json');
  await fs.writeFile(filePath, JSON.stringify(value), 'utf8');
}

test.afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })));
});

test('loadProjectManifest loads only kaiwu.project.json from an explicit absolute root', async () => {
  const root = await createRoot();
  await writeValidManifest(path.join(root, 'kaiwu.project.json'));
  const result = await loadProjectManifest(root);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.value.schema, 'kaiwu.project/1');
});

test('loadProjectManifest rejects relative roots without cwd inference', async () => {
  const result = await loadProjectManifest('.');
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.diagnostics[0]?.code, 'PROJECT_ROOT_NOT_ABSOLUTE');
});

test('loadProjectManifest reports a missing root and missing manifest distinctly', async () => {
  const missingRoot = path.join(os.tmpdir(), 'kaiwu-root-that-does-not-exist');
  const rootResult = await loadProjectManifest(missingRoot);
  assert.equal(rootResult.ok, false);
  if (!rootResult.ok) assert.equal(rootResult.diagnostics[0]?.code, 'PROJECT_ROOT_NOT_FOUND');

  const parent = await createRoot();
  const nonDirectoryRoot = path.join(parent, 'not-a-directory');
  await fs.writeFile(nonDirectoryRoot, 'not a directory', 'utf8');
  const nonDirectoryResult = await loadProjectManifest(nonDirectoryRoot);
  assert.equal(nonDirectoryResult.ok, false);
  if (!nonDirectoryResult.ok) assert.equal(nonDirectoryResult.diagnostics[0]?.code, 'PROJECT_ROOT_NOT_FOUND');

  const root = await createRoot();
  const manifestResult = await loadProjectManifest(root);
  assert.equal(manifestResult.ok, false);
  if (!manifestResult.ok) assert.equal(manifestResult.diagnostics[0]?.code, 'PROJECT_MANIFEST_NOT_FOUND');
});

test('loadProjectManifest rejects a manifest symlink escaping the project root', async () => {
  const root = await createRoot();
  const outside = await createRoot();
  const externalManifest = path.join(outside, 'external.json');
  await writeValidManifest(externalManifest);
  await fs.symlink(externalManifest, path.join(root, 'kaiwu.project.json'));

  const result = await loadProjectManifest(root);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.diagnostics[0]?.code, 'PROJECT_MANIFEST_PATH_ESCAPE');
});

test('loadProjectManifest permits a manifest symlink whose target remains inside the project root', async () => {
  const root = await createRoot();
  const target = path.join(root, 'metadata', 'project.json');
  await fs.mkdir(path.dirname(target));
  await writeValidManifest(target);
  await fs.symlink(target, path.join(root, 'kaiwu.project.json'));

  const result = await loadProjectManifest(root);
  assert.equal(result.ok, true);
});

test('loadProjectManifest rejects directories and safely reports malformed JSON', async () => {
  const directoryRoot = await createRoot();
  await fs.mkdir(path.join(directoryRoot, 'kaiwu.project.json'));
  const directoryResult = await loadProjectManifest(directoryRoot);
  assert.equal(directoryResult.ok, false);
  if (!directoryResult.ok) assert.equal(directoryResult.diagnostics[0]?.code, 'PROJECT_MANIFEST_READ_FAILED');

  const malformedRoot = await createRoot();
  await fs.writeFile(path.join(malformedRoot, 'kaiwu.project.json'), '{"secret":"DO_NOT_LEAK"} trailing', 'utf8');
  const malformedResult = await loadProjectManifest(malformedRoot);
  assert.equal(malformedResult.ok, false);
  if (!malformedResult.ok) {
    assert.equal(malformedResult.diagnostics[0]?.code, 'INVALID_JSON');
    assert.equal(malformedResult.diagnostics[0]?.message.includes('DO_NOT_LEAK'), false);
  }
});
