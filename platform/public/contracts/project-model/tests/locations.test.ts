import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProjectManifest } from '../types/index.js';
import { readContractFixture } from '../../test-utils/registry.ts';
import { resolveProjectLocations, type LocationResolutionBudget } from '../src/node/locations.ts';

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
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kaiwu-s03-locations-'));
  roots.push(root);
  return root;
}

function baseManifest(): ProjectManifest {
  return readContractFixture<ProjectManifest>(
    REPO,
    'platform/public/contracts/project-model/fixtures/valid/project-minimal.json',
  );
}

function moduleWithLocations(
  locationIds: string[],
  entrypoints: string[] = [],
): ProjectManifest['modules'][number] {
  return {
    moduleId: 'web',
    name: 'Web',
    kind: 'application',
    responsibility: 'Web application',
    locationIds,
    entrypoints,
    publicExports: [],
    publicInterfaces: [],
    dependencies: [],
    projectContractRefs: [],
    provides: [],
    consumes: [],
    targetRefIds: [],
    tags: [],
  };
}

function directoryLocation(
  locationId: string,
  relativePath: string,
  kind: ProjectManifest['locations'][number]['kind'] = 'source',
  required = true,
): ProjectManifest['locations'][number] {
  return {
    locationId,
    kind,
    path: relativePath,
    required,
    include: [],
    exclude: [],
  };
}

async function writeFile(root: string, relativePath: string, content = 'content'): Promise<void> {
  const filePath = path.join(root, ...relativePath.split('/'));
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, 'utf8');
}


/**
 * A volume that treats `Foo.ts` and `foo.ts` as the same file cannot host the case-collision fixture.
 * Probe instead of assuming: APFS on macOS is case-insensitive by default, Linux CI is sensitive.
 */
async function volumeIsCaseSensitive(): Promise<boolean> {
  const probe = await fs.mkdtemp(path.join(os.tmpdir(), 'kaiwu-case-probe-'));
  try {
    await fs.writeFile(path.join(probe, 'probe.ts'), 'x', 'utf8');
    try {
      await fs.stat(path.join(probe, 'PROBE.ts'));
      return false;
    } catch {
      return true;
    }
  } finally {
    await fs.rm(probe, { recursive: true, force: true });
  }
}

test.afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })));
});

test('resolver applies include and exclude relative to the Location root and returns stable file metadata', async () => {
  const root = await createRoot();
  await writeFile(root, 'packages/core/src/index.ts');
  await writeFile(root, 'packages/core/src/other.ts');
  await writeFile(root, 'packages/core/src/readme.md');
  await writeFile(root, 'packages/core/src/generated/build.ts');
  const manifest = baseManifest();
  manifest.locations = [{
    ...directoryLocation('core-src', 'packages/core/src'),
    include: ['**/*.ts'],
    exclude: ['generated/**'],
  }];
  const result = await resolveProjectLocations(root, manifest, budget);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(result.value.locations[0]?.files.map((file) => file.relativePath), [
      'packages/core/src/index.ts',
      'packages/core/src/other.ts',
    ]);
    assert.equal(result.value.locations[0]?.files[0]?.sizeBytes, 'content'.length);
    assert.equal(Object.isFrozen(result.value), true);
    assert.equal(Object.isFrozen(result.value.locations), true);
    assert.equal(Object.isFrozen(result.value.locations[0]?.files), true);
  }
});

test('resolver validates Module entrypoints and maps SourcePolicy extensions', async () => {
  const root = await createRoot();
  await writeFile(root, 'src/index.ts');
  await writeFile(root, 'src/README');
  const manifest = baseManifest();
  manifest.modules = [moduleWithLocations(['src'], ['src/index.ts'])];
  manifest.locations = [{
    ...directoryLocation('src', 'src'),
    ownerModuleId: 'web',
  }];
  manifest.sourcePolicy.languages = [{
    languageRefId: 'typescript',
    language: 'TypeScript',
    locationIds: ['src'],
    extensions: ['.ts'],
    extensionlessFileNames: ['README'],
  }];
  const result = await resolveProjectLocations(root, manifest, budget);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(result.value.sourceFiles.map((file) => [file.relativePath, file.extension]), [
      ['src/README', ''],
      ['src/index.ts', '.ts'],
    ]);
  }
});

test('resolver rejects Module entrypoints outside declared Module Locations and excluded entrypoints', async () => {
  const root = await createRoot();
  await writeFile(root, 'src/index.ts');
  await writeFile(root, 'src/other.ts');
  await writeFile(root, 'outside.ts');
  const outside = baseManifest();
  outside.modules = [moduleWithLocations(['src'], ['outside.ts'])];
  outside.locations = [directoryLocation('src', 'src')];
  const outsideResult = await resolveProjectLocations(root, outside, budget);
  assert.equal(outsideResult.ok, false);
  if (!outsideResult.ok) assert.ok(outsideResult.diagnostics.some((item) => item.code === 'ENTRYPOINT_OUTSIDE_MODULE_LOCATIONS'));

  const excluded = baseManifest();
  excluded.modules = [moduleWithLocations(['src'], ['src/index.ts'])];
  excluded.locations = [{
    ...directoryLocation('src', 'src'),
    include: ['**/*.ts'],
    exclude: ['index.ts'],
  }];
  const excludedResult = await resolveProjectLocations(root, excluded, budget);
  assert.equal(excludedResult.ok, false);
  if (!excludedResult.ok) assert.ok(excludedResult.diagnostics.some((item) => item.code === 'ENTRYPOINT_EXCLUDED'));
});

test('required missing Location fails while optional missing Location is a warning with explicit status', async () => {
  const root = await createRoot();
  const required = baseManifest();
  required.locations = [directoryLocation('required-src', 'missing', 'source', true)];
  const requiredResult = await resolveProjectLocations(root, required, budget);
  assert.equal(requiredResult.ok, false);
  if (!requiredResult.ok) assert.equal(requiredResult.diagnostics[0]?.code, 'LOCATION_REQUIRED_MISSING');

  const optional = baseManifest();
  optional.locations = [directoryLocation('optional-docs', 'missing-docs', 'docs', false)];
  const optionalResult = await resolveProjectLocations(root, optional, budget);
  assert.equal(optionalResult.ok, true);
  if (optionalResult.ok) {
    assert.equal(optionalResult.value.locations[0]?.status, 'missing');
    assert.ok(optionalResult.diagnostics.some((item) => item.code === 'LOCATION_OPTIONAL_MISSING' && item.severity === 'warning'));
  }
});


test('resolver does not follow a symlink explicitly excluded by Location patterns', async () => {
  const root = await createRoot();
  const outside = await createRoot();
  await writeFile(outside, 'secret.ts');
  await fs.mkdir(path.join(root, 'src'));
  await fs.symlink(outside, path.join(root, 'src', 'external'));
  const manifest = baseManifest();
  manifest.locations = [{
    ...directoryLocation('src', 'src'),
    exclude: ['external/**'],
  }];
  const result = await resolveProjectLocations(root, manifest, budget);
  assert.equal(result.ok, true);
  if (result.ok) assert.deepEqual(result.value.locations[0]?.files, []);
});

test('resolver rejects symlinks escaping the Location root even when still inside Project root', async () => {
  const root = await createRoot();
  await writeFile(root, 'outside.ts');
  await fs.mkdir(path.join(root, 'src'));
  await fs.symlink(path.join(root, 'outside.ts'), path.join(root, 'src', 'linked.ts'));
  const manifest = baseManifest();
  manifest.locations = [directoryLocation('src', 'src')];
  const result = await resolveProjectLocations(root, manifest, budget);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.diagnostics.some((item) => item.code === 'LOCATION_SYMLINK_ESCAPE'));
});

test('resolver rejects symlinks escaping Project root and broken symlinks', async () => {
  const root = await createRoot();
  const outside = await createRoot();
  await writeFile(outside, 'secret.ts');
  await fs.mkdir(path.join(root, 'src'));
  await fs.symlink(path.join(outside, 'secret.ts'), path.join(root, 'src', 'external.ts'));
  const manifest = baseManifest();
  manifest.locations = [directoryLocation('src', 'src')];
  const escape = await resolveProjectLocations(root, manifest, budget);
  assert.equal(escape.ok, false);
  if (!escape.ok) assert.ok(escape.diagnostics.some((item) => item.code === 'LOCATION_SYMLINK_ESCAPE'));

  await fs.rm(path.join(root, 'src', 'external.ts'));
  await fs.symlink(path.join(root, 'missing.ts'), path.join(root, 'src', 'broken.ts'));
  const broken = await resolveProjectLocations(root, manifest, budget);
  assert.equal(broken.ok, false);
  if (!broken.ok) assert.ok(broken.diagnostics.some((item) => item.code === 'LOCATION_BROKEN_SYMLINK'));
});

test('resolver detects symlink directory cycles and duplicate real-directory aliases', async () => {
  const root = await createRoot();
  await writeFile(root, 'src/sub/file.ts');
  await fs.symlink(path.join(root, 'src'), path.join(root, 'src', 'loop'));
  const manifest = baseManifest();
  manifest.locations = [directoryLocation('src', 'src')];
  const cycle = await resolveProjectLocations(root, manifest, budget);
  assert.equal(cycle.ok, false);
  if (!cycle.ok) assert.ok(cycle.diagnostics.some((item) => item.code === 'LOCATION_SYMLINK_CYCLE'));

  await fs.rm(path.join(root, 'src', 'loop'));
  await fs.symlink(path.join(root, 'src', 'sub'), path.join(root, 'src', 'alias'));
  const alias = await resolveProjectLocations(root, manifest, budget);
  assert.equal(alias.ok, true);
  if (alias.ok) assert.ok(alias.diagnostics.some((item) => item.code === 'LOCATION_SYMLINK_ALIAS' && item.severity === 'warning'));
});

test('resolver rejects case-colliding directory entries and mismatched manifest path casing', async (t) => {
  if (!(await volumeIsCaseSensitive())) {
    t.skip('本机卷大小写不敏感，无法创建 Foo.ts / foo.ts 并存的碰撞样例；该用例由 Linux CI 覆盖。');
    return;
  }
  const root = await createRoot();
  await writeFile(root, 'src/Foo.ts');
  await writeFile(root, 'src/foo.ts');
  const manifest = baseManifest();
  manifest.locations = [directoryLocation('src', 'src')];
  const collision = await resolveProjectLocations(root, manifest, budget);
  assert.equal(collision.ok, false);
  if (!collision.ok) assert.ok(collision.diagnostics.some((item) => item.code === 'LOCATION_CASE_COLLISION'));

  await fs.rm(path.join(root, 'src', 'foo.ts'));
  const mismatch = baseManifest();
  mismatch.locations = [directoryLocation('src', 'Src')];
  const caseResult = await resolveProjectLocations(root, mismatch, budget);
  assert.equal(caseResult.ok, false);
  if (!caseResult.ok) assert.ok(caseResult.diagnostics.some((item) => item.code === 'LOCATION_PATH_CASE_MISMATCH'));
});

test('resolver enforces each caller-provided budget and never returns partial success', async () => {
  const root = await createRoot();
  await writeFile(root, 'src/a.ts', '12345');
  await writeFile(root, 'src/nested/b.ts', '12345');
  const manifest = baseManifest();
  manifest.locations = [directoryLocation('src', 'src')];
  const budgets: LocationResolutionBudget[] = [
    { ...budget, maxFiles: 1 },
    { ...budget, maxEntries: 1 },
    { ...budget, maxDepth: 1 },
    { ...budget, maxBytes: 6 },
  ];
  for (const limited of budgets) {
    const result = await resolveProjectLocations(root, manifest, limited);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.ok(result.diagnostics.some((item) => item.code === 'LOCATION_RESOLUTION_BUDGET_EXCEEDED'));
      assert.equal('value' in result, false);
    }
  }
});

test('resolver validates portable globs and only workspace-root may point to dot', async () => {
  const root = await createRoot();
  const invalidGlob = baseManifest();
  invalidGlob.locations = [{
    ...directoryLocation('src', 'src'),
    include: ['../*.ts'],
  }];
  const globResult = await resolveProjectLocations(root, invalidGlob, budget);
  assert.equal(globResult.ok, false);
  if (!globResult.ok) assert.ok(globResult.diagnostics.some((item) => item.code === 'INVALID_LOCATION_GLOB'));

  const invalidRoot = baseManifest();
  invalidRoot.locations = [directoryLocation('root', '.', 'source')];
  const rootResult = await resolveProjectLocations(root, invalidRoot, budget);
  assert.equal(rootResult.ok, false);
  if (!rootResult.ok) assert.ok(rootResult.diagnostics.some((item) => item.code === 'INVALID_LOCATION_PATH'));
});

test('resolver rejects SourcePolicy mappings to non-source Locations and reports unmapped files', async () => {
  const root = await createRoot();
  await writeFile(root, 'docs/readme.md');
  const wrongKind = baseManifest();
  wrongKind.locations = [directoryLocation('docs', 'docs', 'docs')];
  wrongKind.sourcePolicy.languages = [{
    languageRefId: 'ts',
    language: 'TypeScript',
    locationIds: ['docs'],
    extensions: ['.ts'],
  }];
  const wrongKindResult = await resolveProjectLocations(root, wrongKind, budget);
  assert.equal(wrongKindResult.ok, false);
  if (!wrongKindResult.ok) assert.ok(wrongKindResult.diagnostics.some((item) => item.code === 'SOURCE_POLICY_LOCATION_KIND_MISMATCH'));

  await writeFile(root, 'src/unknown.bin');
  const unmapped = baseManifest();
  unmapped.locations = [directoryLocation('src', 'src')];
  unmapped.sourcePolicy.languages = [{
    languageRefId: 'ts',
    language: 'TypeScript',
    locationIds: ['src'],
    extensions: ['.ts'],
  }];
  const unmappedResult = await resolveProjectLocations(root, unmapped, budget);
  assert.equal(unmappedResult.ok, true);
  if (unmappedResult.ok) assert.ok(unmappedResult.diagnostics.some((item) => item.code === 'UNCLASSIFIED_SOURCE_FILE' && item.severity === 'warning'));
});

test('resolver rejects ambiguous SourcePolicy language mappings', async () => {
  const root = await createRoot();
  await writeFile(root, 'src/index.ts');
  const manifest = baseManifest();
  manifest.locations = [directoryLocation('src', 'src')];
  manifest.sourcePolicy.languages = [
    { languageRefId: 'ts', language: 'TypeScript', locationIds: ['src'], extensions: ['.ts'] },
    { languageRefId: 'alt-ts', language: 'Alternate TS', locationIds: ['src'], extensions: ['.ts'] },
  ];
  const result = await resolveProjectLocations(root, manifest, budget);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.diagnostics.some((item) => item.code === 'AMBIGUOUS_SOURCE_LANGUAGE'));
});

test('resolver supports a file Location and does not parse or read file content', async () => {
  const root = await createRoot();
  await writeFile(root, 'README.md', '\u0000not-json\u0000');
  const manifest = baseManifest();
  manifest.locations = [directoryLocation('readme', 'README.md', 'docs')];
  const result = await resolveProjectLocations(root, manifest, budget);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.locations[0]?.entryType, 'file');
    assert.equal(result.value.locations[0]?.files[0]?.sizeBytes, 10);
  }
});

test('resolver leaves a frozen Manifest unchanged', async () => {
  const root = await createRoot();
  await writeFile(root, 'src/index.ts');
  const manifest = baseManifest();
  manifest.locations = [directoryLocation('src', 'src')];
  Object.freeze(manifest.locations);
  Object.freeze(manifest);
  const result = await resolveProjectLocations(root, manifest, budget);
  assert.equal(result.ok, true);
  assert.equal(Object.isFrozen(manifest), true);
});


test('resolver snapshots the Manifest and caller budget before asynchronous filesystem work', async () => {
  const root = await createRoot();
  await writeFile(root, 'src/index.ts');
  const manifest = baseManifest();
  manifest.locations = [directoryLocation('src', 'src')];
  const mutableBudget = { ...budget };
  const pending = resolveProjectLocations(root, manifest, mutableBudget);
  manifest.locations[0] = directoryLocation('src', 'missing-after-call');
  mutableBudget.maxFiles = 0;
  const result = await pending;
  assert.equal(result.ok, true);
  if (result.ok) assert.deepEqual(result.value.locations[0]?.files.map((file) => file.relativePath), ['src/index.ts']);
});

test('resolver rejects file names containing POSIX backslash separators for cross-platform safety', { skip: process.platform === 'win32' }, async () => {
  const root = await createRoot();
  await writeFile(root, 'src/file\\name.ts');
  const manifest = baseManifest();
  manifest.locations = [directoryLocation('src', 'src')];
  const result = await resolveProjectLocations(root, manifest, budget);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.diagnostics.some((item) => item.code === 'LOCATION_UNPORTABLE_ENTRY_NAME'));
});


test('resolver excludes nested declared Project roots and symlink aliases from parent asset ownership', async () => {
  const root = await createRoot();
  const childRoot = path.join(root, 'apps', 'child');
  await writeFile(root, 'src/parent.ts');
  await writeFile(root, 'apps/child/src/child.ts');
  await writeFile(root, 'apps/child/nested/src/deep.ts');
  await fs.symlink(childRoot, path.join(root, 'child-alias'));
  const manifest = baseManifest();
  manifest.modules = [];
  manifest.locations = [directoryLocation('project-root', '.', 'workspace-root')];

  const result = await resolveProjectLocations(root, manifest, budget, {
    excludedProjectRoots: [childRoot],
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(
      result.value.locations[0]?.files.map((file) => file.relativePath),
      ['src/parent.ts'],
    );
  }
});

test('resolver rejects a Location whose own root belongs to a nested declared Project', async () => {
  const root = await createRoot();
  const childRoot = path.join(root, 'apps', 'child');
  await writeFile(root, 'apps/child/src/child.ts');
  const manifest = baseManifest();
  manifest.modules = [];
  manifest.locations = [directoryLocation('child-source', 'apps/child')];

  const result = await resolveProjectLocations(root, manifest, budget, {
    excludedProjectRoots: [childRoot],
  });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.ok(result.diagnostics.some((item) => item.code === 'LOCATION_EXCLUDED_ROOT'));
  }
});

test('resolver validates explicit Project exclusion roots', async () => {
  const root = await createRoot();
  const manifest = baseManifest();
  manifest.modules = [];
  manifest.locations = [directoryLocation('src', 'src')];
  const relative = await resolveProjectLocations(root, manifest, budget, {
    excludedProjectRoots: ['relative/project'],
  });
  assert.equal(relative.ok, false);
  if (!relative.ok) assert.equal(relative.diagnostics[0]?.code, 'LOCATION_EXCLUSION_INVALID');

  const self = await resolveProjectLocations(root, manifest, budget, {
    excludedProjectRoots: [root],
  });
  assert.equal(self.ok, false);
  if (!self.ok) assert.equal(self.diagnostics[0]?.code, 'LOCATION_EXCLUSION_INVALID');
});


test('resolver snapshots explicit Project exclusions before asynchronous filesystem work', async () => {
  const root = await createRoot();
  const childRoot = path.join(root, 'apps', 'child');
  await writeFile(root, 'src/parent.ts');
  await writeFile(root, 'apps/child/src/child.ts');
  const manifest = baseManifest();
  manifest.modules = [];
  manifest.locations = [directoryLocation('project-root', '.', 'workspace-root')];
  const options = { excludedProjectRoots: [childRoot] };
  const pending = resolveProjectLocations(root, manifest, budget, options);
  options.excludedProjectRoots.splice(0, 1);
  const result = await pending;
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(
      result.value.locations[0]?.files.map((file) => file.relativePath),
      ['src/parent.ts'],
    );
  }
});
