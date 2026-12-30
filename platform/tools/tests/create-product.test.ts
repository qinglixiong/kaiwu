import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { mkdtemp, readFile, rm, mkdir, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createProduct } from '../create-product.ts';
import { provisionDeclaredDependencies } from './helpers/provision-declared-dependencies.ts';

async function withTempParent(fn: (parent: string) => Promise<void>): Promise<void> {
  const parent = await mkdtemp(path.join(tmpdir(), 'kaiwu-product-generator-'));
  try { await fn(parent); } finally { await rm(parent, { recursive: true, force: true }); }
}

const PROFILE_CASES = [
  { kind: 'static-site', templateId: 'static-site', build: true, test: true, check: true },
  { kind: 'browser-web-app', templateId: 'browser-web-app', build: true, test: true, check: true },
  { kind: 'cloudflare-worker', templateId: 'cloudflare-worker', build: true, test: true, check: true },
  { kind: 'full-stack-web-app', templateId: 'full-stack-web-app', build: true, test: true, check: true },
  { kind: 'cli', templateId: 'cli', build: true, test: true, check: true },
  { kind: 'library', templateId: 'library', build: true, test: true, check: true },
  { kind: 'custom', templateId: 'custom', build: true, test: true, check: true },
] as const;

function run(cwd: string, args: string[]): number {
  const result = spawnSync(process.execPath, args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`命令失败：node ${args.join(' ')} (exit ${result.status ?? 'unknown'})\n${result.stdout ?? ''}${result.stderr ?? ''}`);
  }
  return result.status ?? 1;
}

test('creates a standalone TypeScript-first product with a single S03 declaration, project context and provenance', async () => {
  await withTempParent(async (parent: string) => {
    const out = path.join(parent, 'sample-product');
    const result = await createProduct({ id: 'sample-product', title: 'Sample "Product"', out, kind: 'node-service' });
    assert.equal(result.dryRun, false);
    assert.equal(result.gitInitialized, false);
    assert.equal(result.templateId, 'standalone-node-service');
    assert.equal(result.templateVersion, '2.3.0');
    const pkg = JSON.parse(await readFile(path.join(out, 'package.json'), 'utf8'));
    assert.equal(pkg.type, 'module');
    assert.equal(pkg.devDependencies.typescript, '7.1.2');
    assert.equal(pkg.engines.node, '>=24.0.0');
    await assert.rejects(readFile(path.join(out, 'project.config.json')), { code: 'ENOENT' });
    const declaration = JSON.parse(await readFile(path.join(out, 'kaiwu.project.json'), 'utf8'));
    assert.equal(declaration.schema, 'kaiwu.project/1');
    assert.equal(declaration.name, 'Sample "Product"');
    assert.equal(declaration.kind, 'service');
    assert.equal(declaration.sourcePolicy.languages[0].language, 'TypeScript');
    assert.ok(declaration.locations.some((location: { kind: string; path: string }) => location.kind === 'source' && location.path === 'frontend'));
    assert.equal(declaration.metadata['kaiwu.product'].templateProvenance.schema, 'kaiwu.template-provenance/1');
    assert.equal(declaration.metadata['kaiwu.product'].templateProvenance.templateId, 'standalone-node-service');
    assert.match(declaration.metadata['kaiwu.product'].templateProvenance.sourceDigest, /^[a-f0-9]{64}$/);
    const context = JSON.parse(await readFile(path.join(out, 'project-context.json'), 'utf8'));
    assert.equal(context.schema, 'kaiwu.project-context/1');
    assert.equal(context.projectId, result.projectId);
    const manifest = JSON.parse(await readFile(path.join(out, 'kaiwu.project.json'), 'utf8'));
    assert.equal(manifest.metadata['kaiwu.product'].maturity, 'prototype');
    assert.equal(manifest.metadata['kaiwu.product'].projectContext, 'project-context.json');
    assert.ok(context.entries.some((entry: { kind: string }) => entry.kind === 'ai-suggestion'));
    await assert.rejects(readFile(path.join(out, '.kaiwu-template.json')));
    assert.equal(JSON.parse(await readFile(path.join(out, 'assets/project-gate/.provenance.json'), 'utf8')).asset, 'project-gate');
    const gateManifest = JSON.parse(await readFile(path.join(out, 'assets/project-gate/manifest.json'), 'utf8'));
    const gateProvenance = JSON.parse(await readFile(path.join(out, 'assets/project-gate/.provenance.json'), 'utf8'));
    assert.equal(gateManifest.schema, 'kaiwu.capability-manifest/1');
    const versionRegistry = JSON.parse(await readFile(new URL('../../../platform/governance/standards/资产版本清单.json', import.meta.url), 'utf8'));
    const registryEntry = (versionRegistry.entries as Array<{ asset: string; version: string; source: string }>).find((item) => item.asset === 'project-gate');
    assert.equal(gateManifest.version, registryEntry?.version);
    assert.equal(gateProvenance.version, registryEntry?.version);
    assert.equal(gateProvenance.source, registryEntry?.source);
    assert.match(gateProvenance.sha256, /^[a-f0-9]{64}$/);
    const { readdirSync } = await import('node:fs');
    const countFiles = (dir: URL): number => readdirSync(dir, { withFileTypes: true })
      .reduce((total, item) => total + (item.isDirectory() ? countFiles(new URL(`${item.name}/`, dir)) : 1), 0);
    assert.equal(gateProvenance.files, countFiles(new URL('../../../platform/public/test-suites/project-gate/', import.meta.url)));
    const agents = await readFile(path.join(out, 'AGENTS.md'), 'utf8');
    assert.match(agents, /Sample "Product"/);
    assert.doesNotMatch(agents, /\{\{(?:id|title|kind|projectGateVersion|aiDevControlPlaneVersion)\}\}/);
    // 控制面随产品默认自带：根登记表归产品所有，工具来自能力资产副本（不含任务卡/交付报告模板）
    const registry = JSON.parse(await readFile(path.join(out, 'authority-registry.json'), 'utf8'));
    assert.equal(registry.schema, 'kaiwu.ai-control-plane.registry/1');
    assert.ok(Array.isArray(registry.topics) && registry.topics.length > 0);
    assert.equal(JSON.parse(await readFile(path.join(out, 'assets/ai-dev-control-plane/.provenance.json'), 'utf8')).asset, 'ai-dev-control-plane');
    await readFile(path.join(out, 'assets/ai-dev-control-plane/tools/control-plane.ts'), 'utf8');
    await assert.rejects(readFile(path.join(out, 'assets/ai-dev-control-plane/templates/任务卡.md')), { code: 'ENOENT' });
    const controlPlaneManifest = JSON.parse(await readFile(path.join(out, 'assets/ai-dev-control-plane/manifest.json'), 'utf8'));
    const controlPlaneProvenance = JSON.parse(await readFile(path.join(out, 'assets/ai-dev-control-plane/.provenance.json'), 'utf8'));
    const controlPlaneEntry = (versionRegistry.entries as Array<{ asset: string; version: string }>).find((item) => item.asset === 'ai-dev-control-plane');
    assert.equal(controlPlaneManifest.version, controlPlaneEntry?.version);
    assert.equal(controlPlaneProvenance.version, controlPlaneEntry?.version);
    await assert.rejects(readFile(path.join(out, 'package.json.tpl')));
  });
});

test('every template profile generates an independent product that builds, tests and passes its own gate', async () => {
  await withTempParent(async (parent: string) => {
    for (const profile of PROFILE_CASES) {
      const out = path.join(parent, `product-${profile.kind}`);
      const result = await createProduct({ id: `sample-${profile.kind}`, title: `样例 ${profile.kind}`, out, kind: profile.kind });
      assert.equal(result.templateId, profile.templateId, profile.kind);
      assert.equal(result.kind, profile.kind);
      const declaration = JSON.parse(await readFile(path.join(out, 'kaiwu.project.json'), 'utf8'));
      assert.equal(declaration.schema, 'kaiwu.project/1', profile.kind);
      assert.ok(['application', 'service', 'library', 'cli', 'platform', 'tooling'].includes(declaration.kind), `${profile.kind} must map to a valid Project Model kind`);
      if (profile.kind === 'custom') assert.equal(declaration.kind, 'application');
      assert.equal(declaration.metadata['kaiwu.product'].templateProvenance.templateId, profile.templateId);
      assert.match(declaration.metadata['kaiwu.product'].templateProvenance.sourceDigest, /^[a-f0-9]{64}$/);
      const gateVersion = JSON.parse(await readFile(path.join(out, 'assets/project-gate/version.json'), 'utf8')).version as string;
      assert.equal(declaration.assetRefs[0].assetVersion, gateVersion, profile.kind);
      assert.equal(declaration.capabilityRefs[0].contractVersion, gateVersion, profile.kind);
      const context = JSON.parse(await readFile(path.join(out, 'project-context.json'), 'utf8'));
      assert.equal(context.projectId, result.projectId);
      assert.equal(profile.build, true);
      provisionDeclaredDependencies(out);
      run(out, ['build.ts']);
      const testFile = declaration.locations.find((location: { kind: string }) => location.kind === 'test').path as string;
      run(out, ['--disable-warning=ExperimentalWarning', '--test', testFile]);
      run(out, ['check.ts']);
    }
  });
});

test('refuses unknown kinds and lists supported profiles', async () => {
  await withTempParent(async (parent: string) => {
    await assert.rejects(
      createProduct({ id: 'unknown-kind', title: 'Unknown', out: path.join(parent, 'bad-kind'), kind: 'mobile-native' }),
      /不支持的 --kind mobile-native/,
    );
  });
});

test('refuses an invalid product identifier', async () => {
  await withTempParent(async (parent: string) => {
    await assert.rejects(
      createProduct({ id: '../escape', title: 'Bad', out: path.join(parent, 'bad') }),
      /kebab-case/,
    );
  });
});

test('refuses to overwrite an existing output directory', async () => {
  await withTempParent(async (parent: string) => {
    const out = path.join(parent, 'existing');
    await mkdir(out);
    await assert.rejects(
      createProduct({ id: 'existing-product', title: 'Existing', out }),
      /已存在/,
    );
  });
});

test('dry-run reports the generated file set without creating output', async () => {
  await withTempParent(async (parent: string) => {
    const out = path.join(parent, 'dry-product');
    const result = await createProduct({ id: 'dry-product', title: 'Dry Product', out, dryRun: true });
    assert.equal(result.dryRun, true);
    assert.ok(result.files.includes('package.json'));
    assert.ok(result.files.includes('kaiwu.project.json'));
    assert.ok(!result.files.includes('project.config.json'));
    assert.ok(result.files.includes('project-context.json'));
    assert.ok(result.files.includes('assets/project-gate/src/admission.ts'));
    assert.ok(result.files.includes('assets/ai-dev-control-plane/tools/control-plane.ts'));
    assert.ok(!result.files.includes('assets/ai-dev-control-plane/templates/任务卡.md'));
    assert.ok(result.files.includes('authority-registry.json'));
    assert.ok(!result.files.includes('.kaiwu-template.json'));
    await assert.rejects(readFile(out), { code: 'ENOENT' });
  });
});

test('refuses output paths inside the platform repository', async () => {
  await assert.rejects(
    createProduct({ id: 'inside-product', title: 'Inside', out: path.join(process.cwd(), 'should-not-create') }),
    /不能位于 Kaiwu 平台仓库内/,
  );
});

test('refuses a parent symlink that resolves inside the platform repository', async () => {
  await withTempParent(async (parent: string) => {
    const link = path.join(parent, 'platform-link');
    await symlink(process.cwd(), link, 'dir');
    await assert.rejects(
      createProduct({ id: 'symlink-product', title: 'Symlink', out: path.join(link, 'product') }),
      /符号链接解析后落在平台仓库内/,
    );
  });
});
test('writes a valid kaiwu.project/1 manifest with stable projectId and optional workspaceRef', async () => {
  const { loadProjectManifest } = await import('../../public/contracts/project-model/src/index.ts');
  await withTempParent(async (parent) => {
    const projectId = ['0193a0b7', '4c21', '7000', '8000', '0000000000c1'].join('-');
    const workspaceId = ['0193a0b7', '4c21', '7000', '8000', '0000000000c2'].join('-');
    const out = path.join(parent, 'manifest-product');
    const result = await createProduct({
      id: 'manifest-product',
      title: 'Manifest Product',
      out,
      kind: 'static-site',
      projectId,
      workspaceRef: { workspaceId },
    });
    assert.equal(result.projectId, projectId);
    assert.equal(result.manifestPath, path.join(realpathSync(out), 'kaiwu.project.json'));
    const loaded = await loadProjectManifest(out);
    assert.equal(loaded.ok, true, loaded.ok ? '' : JSON.stringify(loaded.diagnostics));
    if (!loaded.ok) return;
    assert.equal(loaded.value.schema, 'kaiwu.project/1');
    assert.equal(loaded.value.projectId, projectId);
    assert.equal(loaded.value.name, 'Manifest Product');
    assert.equal(loaded.value.kind, 'application');
    assert.deepEqual(loaded.value.workspaceRef, { workspaceId });
    assert.equal(loaded.value.locations.some((location) => location.kind === 'source' && location.path === 'src'), true);

    await assert.rejects(
      createProduct({ id: 'bad-id-product', title: 'Bad', out: path.join(parent, 'bad-id'), projectId: 'not-a-uuid' }),
      /UUIDv7/,
    );
  });
});

