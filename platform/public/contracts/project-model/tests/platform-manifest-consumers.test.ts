import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProjectManifest } from '../types/index.js';
import { readContractFixture } from '../../test-utils/registry.ts';
import { loadProjectManifest } from '../src/node/load.ts';
import { analyzeProjectManifest } from '../src/core/analyze.ts';
import { resolveProjectLocations, type LocationResolutionBudget } from '../src/node/locations.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../../../');
const roots: string[] = [];

const budget: LocationResolutionBudget = {
  maxFiles: 5000,
  maxEntries: 20000,
  maxDepth: 24,
  maxBytes: 16 * 1024 * 1024,
};

test.after(async () => {
  for (const root of roots) await fs.rm(root, { recursive: true, force: true });
});

async function createRoot(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kaiwu-s03-consumers-'));
  roots.push(root);
  return root;
}

async function writeFiles(root: string, files: readonly string[]): Promise<void> {
  for (const relative of files) {
    const absolute = path.join(root, relative);
    await fs.mkdir(path.dirname(absolute), { recursive: true });
    await fs.writeFile(absolute, '// fixture\n', 'utf8');
  }
}

async function resolveFixture(fixturePath: string, files: readonly string[]) {
  const manifest = readContractFixture<ProjectManifest>(REPO, fixturePath);
  const root = await createRoot();
  await writeFiles(root, files);
  const resolved = await resolveProjectLocations(root, manifest, budget);
  assert.equal(resolved.ok, true, JSON.stringify(resolved.diagnostics?.map((d) => d.code) ?? []));
  return resolved.value;
}

test('平台根 kaiwu.project.json 可被公开契约加载与分析', async () => {
  const loaded = await loadProjectManifest(REPO);
  assert.equal(loaded.ok, true, JSON.stringify(loaded.diagnostics?.map((d) => d.code) ?? []));
  assert.equal(loaded.value.kind, 'platform');
  assert.ok(loaded.value.modules.length > 0);
  assert.ok(loaded.value.locations.length > 0);

  const analyzed = analyzeProjectManifest(loaded.value);
  assert.equal(analyzed.ok, true, JSON.stringify(analyzed.diagnostics?.map((d) => d.code) ?? []));
});

test('平台根 kaiwu.project.json 的 Location 可被解析且不产生错误诊断', async () => {
  const loaded = await loadProjectManifest(REPO);
  assert.equal(loaded.ok, true);
  const resolved = await resolveProjectLocations(REPO, loaded.value, budget);
  const errors = resolved.diagnostics.filter((item) => item.severity === 'error');
  assert.deepEqual(errors.map((item) => item.code), []);
  assert.equal(resolved.ok, true);

  const byId = new Map(resolved.value.locations.map((item) => [item.locationId, item]));
  assert.equal(byId.size, loaded.value.locations.length);
  for (const location of loaded.value.locations) {
    assert.ok(byId.has(location.locationId), location.locationId);
  }

  const tools = byId.get('platform-tools');
  assert.ok(tools);
  assert.equal(tools.status, 'resolved');
  assert.ok(tools.files.some((file) => file.relativePath.endsWith('check-all.ts')));

  const templates = byId.get('templates');
  assert.ok(templates);
  assert.equal(templates.status, 'resolved');

  const sourcePaths = resolved.value.sourceFiles.map((file) => file.relativePath);
  assert.ok(sourcePaths.some((file) => file.endsWith('platform/tools/check-all.ts')));
  assert.ok(sourcePaths.some((file) => file.endsWith('templates/standalone/build.ts')));
  assert.ok(sourcePaths.every((file) => file.endsWith('.ts')));
});

test('Web App 布局消费者：apps/web + packages/shared 可解析', async () => {
  const resolved = await resolveFixture(
    'platform/public/contracts/project-model/fixtures/valid/project-web-app-layout.json',
    [
      'apps/web/src/main.ts',
      'apps/web/src/pages/home.ts',
      'apps/web/src/pages/home.test.ts',
      'apps/web/public/site.css',
      'packages/shared/src/index.ts',
      'packages/shared/src/format.ts',
    ],
  );

  const byId = new Map(resolved.locations.map((item) => [item.locationId, item]));
  assert.deepEqual(byId.get('web-app')?.files.map((file) => file.relativePath).sort(), [
    'apps/web/src/main.ts',
    'apps/web/src/pages/home.ts',
  ]);
  assert.deepEqual(byId.get('web-assets')?.files.map((file) => file.relativePath).sort(), [
    'apps/web/public/site.css',
  ]);
  assert.deepEqual(byId.get('shared-package')?.files.map((file) => file.relativePath).sort(), [
    'packages/shared/src/format.ts',
    'packages/shared/src/index.ts',
  ]);
  assert.deepEqual(resolved.sourceFiles.map((file) => file.relativePath).sort(), [
    'apps/web/src/main.ts',
    'apps/web/src/pages/home.ts',
    'packages/shared/src/format.ts',
    'packages/shared/src/index.ts',
  ]);
});

test('服务/CLI 布局消费者：src + cmd + internal 可解析且方言区分迁移文件', async () => {
  const resolved = await resolveFixture(
    'platform/public/contracts/project-model/fixtures/valid/project-service-cli-layout.json',
    [
      'src/index.ts',
      'src/routes/charge.ts',
      'cmd/main.ts',
      'internal/billing/core.ts',
      'internal/billing/core.test.ts',
      'config/service.json',
      'migrations/0001_init.sql',
    ],
  );

  const byId = new Map(resolved.locations.map((item) => [item.locationId, item]));
  assert.deepEqual(byId.get('service-src')?.files.map((file) => file.relativePath).sort(), [
    'src/index.ts',
    'src/routes/charge.ts',
  ]);
  assert.deepEqual(byId.get('cli-cmd')?.files.map((file) => file.relativePath).sort(), ['cmd/main.ts']);
  assert.deepEqual(byId.get('core-internal')?.files.map((file) => file.relativePath).sort(), [
    'internal/billing/core.ts',
  ]);
  assert.deepEqual(byId.get('core-config')?.files.map((file) => file.relativePath).sort(), [
    'config/service.json',
  ]);
  assert.deepEqual(byId.get('service-migrations')?.files.map((file) => file.relativePath).sort(), [
    'migrations/0001_init.sql',
  ]);

  assert.deepEqual(resolved.sourceFiles.map((file) => file.relativePath).sort(), [
    'cmd/main.ts',
    'internal/billing/core.ts',
    'src/index.ts',
    'src/routes/charge.ts',
  ]);
  assert.deepEqual(
    resolved.sourceFiles.map((file) => file.languageRefId).sort(),
    ['typescript', 'typescript', 'typescript', 'typescript'],
  );
});
