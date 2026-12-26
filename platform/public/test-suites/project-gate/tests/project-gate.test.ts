import test from 'node:test';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkProjectDir, gateProfile, listRelFiles, loadGateDefinition, loadGateManifest } from '../src/admission.ts';

type Fixture = { root: string; config: Record<string, unknown>; writeConfig: () => void };
function makeProduct(kind = 'node-service', runtime = 'node', entrypoint = 'src/index.ts'): Fixture {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-adaptive-gate-'));
  fs.mkdirSync(path.dirname(path.join(root, entrypoint)), { recursive: true });
  fs.writeFileSync(path.join(root, entrypoint), 'export const ready = true;\n');
  const config: Record<string, unknown> = {
    schema: 'kaiwu.product/2',
    id: 'fixture-product',
    name: 'Fixture Product',
    kind,
    runtimeTargets: [{ runtime, version: runtime === 'node' ? '26' : 'current', entrypoint }],
    sourcePolicy: { language: 'typescript', moduleSystem: 'esm' },
    commands: { build: ['npm', 'run', 'build'], test: ['npm', 'test'] },
    contracts: [],
    capabilities: [],
  };
  const writeConfig = () => fs.writeFileSync(path.join(root, 'project.config.json'), JSON.stringify(config, null, 2));
  writeConfig();
  return { root, config, writeConfig };
}
function cleanup(root: string): void { fs.rmSync(root, { recursive: true, force: true }); }

test('minimal static site passes without backend, contracts, tests or generated directories', () => {
  const f = makeProduct('static-site', 'static', 'index.html');
  try {
    fs.writeFileSync(path.join(f.root, 'index.html'), '<main>hello</main>');
    fs.rmSync(path.join(f.root, 'src'), { recursive: true, force: true });
    f.config.runtimeTargets = [{ runtime: 'static', version: 'current', entrypoint: 'index.html' }];
    f.config.paths = { sourceRoots: [] };
    f.writeConfig();
    const result = checkProjectDir(f.root);
    assert.equal(result.ok, true, result.errors.join('; '));
  } finally { cleanup(f.root); }
});

test('small CLI and Node service layouts are accepted without fixed directory names', () => {
  const f = makeProduct('cli', 'node', 'bin/cli.ts');
  try {
    fs.mkdirSync(path.join(f.root, 'migrations'), { recursive: true });
    fs.writeFileSync(path.join(f.root, 'migrations', '001.sql'), 'select 1;');
    const result = checkProjectDir(f.root);
    assert.equal(result.ok, true, result.errors.join('; '));
  } finally { cleanup(f.root); }
});

test('Cloudflare Worker layout is accepted without Node server assumptions', () => {
  const f = makeProduct('worker', 'cloudflare-workers', 'src/index.ts');
  try {
    fs.writeFileSync(path.join(f.root, 'wrangler.toml'), 'name = "fixture-worker"\n');
    const result = checkProjectDir(f.root);
    assert.equal(result.ok, true, result.errors.join('; '));
  } finally { cleanup(f.root); }
});

test('multi-app, services, packages, components and deep cohesive modules are accepted', () => {
  const f = makeProduct('web-app', 'node', 'apps/web/src/main.ts');
  try {
    const deep = path.join(f.root, 'services/api/modules/orders/domain/policies/authorization');
    fs.mkdirSync(deep, { recursive: true });
    fs.writeFileSync(path.join(deep, 'policy.ts'), 'export const policy = true;\n');
    fs.mkdirSync(path.join(f.root, 'packages/shared/src'), { recursive: true });
    fs.writeFileSync(path.join(f.root, 'packages/shared/src/index.ts'), 'export type Id = string;\n');
    fs.mkdirSync(path.join(f.root, 'components'), { recursive: true });
    const result = checkProjectDir(f.root);
    assert.equal(result.ok, true, result.errors.join('; '));
  } finally { cleanup(f.root); }
});

test('no real contract boundary does not require a contracts directory', () => {
  const f = makeProduct();
  try {
    assert.equal(fs.existsSync(path.join(f.root, 'contracts')), false);
    const result = checkProjectDir(f.root);
    assert.equal(result.ok, true, result.errors.join('; '));
  } finally { cleanup(f.root); }
});

test('declared missing contract is rejected', () => {
  const f = makeProduct();
  try {
    f.config.contracts = [{ type: 'json-schema', path: 'contracts/missing.schema.json', version: '1.0.0', consumers: ['api'] }];
    f.writeConfig();
    const result = checkProjectDir(f.root);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('声明契约不存在')));
  } finally { cleanup(f.root); }
});

test('path traversal and secret files fail closed', () => {
  const f = makeProduct();
  try {
    f.config.runtimeTargets = [{ runtime: 'node', version: '26', entrypoint: '../outside.ts' }];
    f.writeConfig();
    fs.writeFileSync(path.join(f.root, '.env'), 'API_KEY=secret');
    const result = checkProjectDir(f.root);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('路径不安全')));
    assert.ok(result.errors.some((e) => e.includes('私有凭证文件')));
  } finally { cleanup(f.root); }
});

test('non-TypeScript source requires a path-specific explanation', () => {
  const f = makeProduct();
  try {
    fs.writeFileSync(path.join(f.root, 'legacy.mjs'), 'export const old = true;\n');
    let result = checkProjectDir(f.root);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('第一方源码必须使用 TypeScript')));
    f.config.sourcePolicy = { language: 'typescript', moduleSystem: 'esm', allowedNonTypeScript: [{ path: 'legacy.mjs', reason: 'Third-party tool requires native ESM config format.' }] };
    f.writeConfig();
    result = checkProjectDir(f.root);
    assert.equal(result.ok, true, result.errors.join('; '));
  } finally { cleanup(f.root); }
});

test('symlink escape is rejected', () => {
  const f = makeProduct();
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-gate-outside-'));
  try {
    fs.symlinkSync(outside, path.join(f.root, 'external-link'), 'dir');
    const result = checkProjectDir(f.root);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('符号链接逃逸')));
  } finally { cleanup(f.root); cleanup(outside); }
});

test('declared vendored capability validates provenance, version, contract surface and removability', () => {
  const f = makeProduct();
  try {
    const assetDir = path.join(f.root, 'assets', 'alpha');
    fs.mkdirSync(path.join(assetDir, 'tests'), { recursive: true });
    fs.writeFileSync(path.join(assetDir, 'contract.d.ts'), 'export interface Alpha { id: string }\n');
    fs.writeFileSync(path.join(assetDir, 'README.md'), '# alpha\n');
    fs.writeFileSync(path.join(assetDir, 'manifest.json'), JSON.stringify({ capability: 'alpha', version: '1.0.0', contractVersion: '1.0.0', side: 'public' }));
    fs.writeFileSync(path.join(assetDir, 'tests', 'alpha.test.ts'), 'export {};\n');
    const digest = createHash('sha256');
    for (const rel of listRelFiles(assetDir, new Set(['.provenance.json'])).sort()) {
      const fileHash = createHash('sha256').update(fs.readFileSync(path.join(assetDir, rel))).digest('hex');
      digest.update(rel + '\0' + fileHash + '\n');
    }
    const provenance = {
      provenanceFormat: 'kaiwu-copy-asset/1', asset: 'alpha', version: '1.0.0', date: '2026-12-26',
      source: 'platform/public/contracts/alpha', sha256: digest.digest('hex'), side: 'public',
      admission: { versioned: true, contractSurface: true, removable: true },
    };
    fs.writeFileSync(path.join(assetDir, '.provenance.json'), JSON.stringify(provenance));
    f.config.capabilities = [{ id: 'alpha', version: '1.0.0', deliveryMode: 'vendored-copy', contractVersion: '1.0.0' }];
    f.writeConfig();
    const manifest = { entries: [{ asset: 'alpha', version: '1.0.0', semver: '1.0.0', source: provenance.source, side: 'public', contractSurface: true, removable: true }] };
    const result = checkProjectDir(f.root, { manifest });
    assert.equal(result.ok, true, result.errors.join('; '));
    assert.equal(result.assets.length, 1);
  } finally { cleanup(f.root); }
});

test('unlisted local capability copy is rejected', () => {
  const f = makeProduct();
  try {
    fs.mkdirSync(path.join(f.root, 'assets', 'rogue'), { recursive: true });
    const result = checkProjectDir(f.root);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('未声明的本地能力副本')));
  } finally { cleanup(f.root); }
});

test('profile and pinned manifests describe adaptive policy, not directory limits', () => {
  const profile = gateProfile();
  const policy = loadGateDefinition();
  const manifest = loadGateManifest();
  assert.equal(profile.manifestSchema, 'kaiwu.product/2');
  assert.equal(profile.sourceLanguage, 'typescript');
  assert.equal(profile.moduleSystem, 'esm');
  assert.equal('allowedDirs' in profile, false);
  assert.equal(policy.schema, 'kaiwu.project-gate-policy/2');
  assert.ok(Array.isArray(manifest.entries));
});
