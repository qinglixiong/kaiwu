import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, mkdir, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createProduct } from '../create-product.ts';

async function withTempParent(fn: (parent: string) => Promise<void>): Promise<void> {
  const parent = await mkdtemp(path.join(tmpdir(), 'kaiwu-product-generator-'));
  try { await fn(parent); } finally { await rm(parent, { recursive: true, force: true }); }
}

test('creates a standalone TypeScript-first product with provenance and no unresolved placeholders', async () => {
  await withTempParent(async (parent: string) => {
    const out = path.join(parent, 'sample-product');
    const result = await createProduct({ id: 'sample-product', title: 'Sample "Product"', out, kind: 'node-service' });
    assert.equal(result.dryRun, false);
    assert.equal(result.gitInitialized, false);
    const pkg = JSON.parse(await readFile(path.join(out, 'package.json'), 'utf8'));
    assert.equal(pkg.type, 'module');
    assert.equal(pkg.devDependencies.typescript, '7.1.2');
    assert.equal(pkg.engines.node, '>=26');
    const projectConfig = JSON.parse(await readFile(path.join(out, 'project.config.json'), 'utf8'));
    assert.equal(projectConfig.schema, 'kaiwu.product/2');
    assert.equal(projectConfig.name, 'Sample "Product"');
    assert.equal(projectConfig.sourcePolicy.language, 'typescript');
    assert.equal(projectConfig.runtimeTargets[0].runtime, 'node');
    assert.equal(projectConfig.runtimeTargets[0].version, '>=26');
    assert.equal(projectConfig.runtimeTargets[0].entrypoint, 'server.ts');
    assert.deepEqual(projectConfig.commands.build, ['npm', 'run', 'build']);
    assert.equal(projectConfig.contracts[0].path, 'contracts/types.d.ts');
    assert.equal(projectConfig.capabilities[0].id, 'project-gate');
    assert.equal(projectConfig.capabilities[0].version, '0.2.0');
    assert.equal(projectConfig.templateProvenance.schema, 'kaiwu.template-provenance/1');
    assert.equal(projectConfig.templateProvenance.templateId, 'standalone-node-service');
    assert.match(projectConfig.templateProvenance.sourceDigest, /^[a-f0-9]{64}$/);
    await assert.rejects(readFile(path.join(out, '.kaiwu-template.json')));
    assert.equal(JSON.parse(await readFile(path.join(out, 'assets/project-gate/.provenance.json'), 'utf8')).asset, 'project-gate');
    const gateManifest = JSON.parse(await readFile(path.join(out, 'assets/project-gate/manifest.json'), 'utf8'));
    const gateProvenance = JSON.parse(await readFile(path.join(out, 'assets/project-gate/.provenance.json'), 'utf8'));
    assert.equal(gateManifest.schema, 'kaiwu.capability-manifest/1');
    const templateProvenance = JSON.parse(await readFile(new URL('../../../templates/standalone/assets/project-gate/.provenance.json', import.meta.url), 'utf8'));
    assert.equal(gateManifest.version, templateProvenance.version);
    assert.equal(gateProvenance.version, templateProvenance.version);
    assert.equal(gateProvenance.sha256, templateProvenance.sha256);
    const agents = await readFile(path.join(out, 'AGENTS.md'), 'utf8');
    assert.match(agents, /Sample "Product"/);
    assert.doesNotMatch(agents, /\{\{(?:id|title)\}\}/);
    await assert.rejects(readFile(path.join(out, 'package.json.tpl')));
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
    assert.ok(result.files.includes('project.config.json'));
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
