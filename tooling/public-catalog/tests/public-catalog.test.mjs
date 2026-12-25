import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYamlSubset } from '../yaml-subset.mjs';
import { buildPublicCatalog, isPublicEligible, scanSecrets, DEFAULT_FIXTURES } from '../build.mjs';
import { loadSchema, validateSchemaDefinition } from '../../../platform/delivery/I01_build/tools/validate-schemas.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCHEMAS = ['kaiwu-project', 'asset', 'catalog', 'kaiwu-assets-lock', 'provenance'];

function copyFixtures() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-public-catalog-'));
  const fixtures = path.join(tmp, 'fixtures');
  const out = path.join(tmp, 'dist');
  fs.cpSync(DEFAULT_FIXTURES, fixtures, { recursive: true });
  return { tmp, fixtures, out };
}

test('五项开发者平台契约 Schema 自身合法', () => {
  for (const name of SCHEMAS) {
    assert.deepEqual(validateSchemaDefinition(loadSchema(name)), [], `${name} Schema 自身非法`);
  }
});

test('YAML 子集解析：支持嵌套映射与标量列表，拒绝不支持语法', () => {
  const parsed = parseYamlSubset('schemaVersion: kaiwu.asset/1\nruntimeCompat:\n  - node>=22\n  - browser\ndependencies: []\n');
  assert.equal(parsed.schemaVersion, 'kaiwu.asset/1');
  assert.deepEqual(parsed.runtimeCompat, ['node>=22', 'browser']);
  assert.deepEqual(parsed.dependencies, []);
  for (const bad of ['a:\n\tb: 1\n', 'a: &anchor x\n', 'a: |\n  block\n', 'a: {x: 1}\n', 'a: 1\na: 2\n']) {
    assert.throws(() => parseYamlSubset(bad), `应拒绝：${bad}`);
  }
});

test('公共目录投影：Public opt-in 入索引，Private 与 canary 不进入任何产物', () => {
  const { tmp, fixtures, out } = copyFixtures();
  try {
    const r = buildPublicCatalog({ fixturesDir: fixtures, outDir: out });
    assert.equal(r.assets, 2);
    assert.equal(r.publicProjects, 1);
    assert.deepEqual(r.excludedProjects, ['demo-private']);
    const catalog = JSON.parse(fs.readFileSync(path.join(out, 'catalog.json'), 'utf8'));
    assert.deepEqual(catalog.projects.map((p) => p.projectId), ['demo-public']);
    assert.equal(catalog.assets.every((a) => a.license.spdx && a.contractVersion && a.verification.command && a.exit.uninstallCommand), true);
    for (const name of ['catalog.json', 'search-index.json', 'index.html']) {
      const text = fs.readFileSync(path.join(out, name), 'utf8');
      assert.ok(!text.includes('demo-private'), `${name} 泄漏私有项目 id`);
      assert.ok(!text.includes('CANARY_PRIVATE_ONLY_DO_NOT_PUBLISH'), `${name} 泄漏私有 canary`);
      assert.ok(!text.includes('CANARY_ENV_SECRET'), `${name} 泄漏环境 canary`);
      assert.deepEqual(scanSecrets(text), [], `${name} 命中敏感模式`);
    }
    // 二次构建字节完全一致（确定性）
    const before = Object.fromEntries(r.files.map((f) => [f, fs.readFileSync(path.join(out, f), 'utf8')]));
    const r2 = buildPublicCatalog({ fixturesDir: fixtures, outDir: out });
    assert.deepEqual(r2.changed, []);
    for (const [f, content] of Object.entries(before)) assert.equal(fs.readFileSync(path.join(out, f), 'utf8'), content);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('公开准入拒绝：缺许可证 / 私有仓库声明 Public / 未 opt-in 均不得入索引', () => {
  const { tmp, fixtures, out } = copyFixtures();
  try {
    const assetFile = path.join(fixtures, 'assets/design-tokens.yaml');
    fs.writeFileSync(assetFile, fs.readFileSync(assetFile, 'utf8').replace('  spdx: AGPL-3.0-only', '  spdx: ""'));
    assert.throws(() => buildPublicCatalog({ fixturesDir: fixtures, outDir: out }), /minLength|spdx/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }

  const c2 = copyFixtures();
  try {
    const projFile = path.join(c2.fixtures, 'projects/public-opt-in.json');
    const proj = JSON.parse(fs.readFileSync(projFile, 'utf8'));
    proj.repository.visibility = 'private';
    assert.equal(isPublicEligible(proj), false);
    fs.writeFileSync(projFile, JSON.stringify(proj, null, 2));
    const r = buildPublicCatalog({ fixturesDir: c2.fixtures, outDir: c2.out });
    assert.equal(r.publicProjects, 0);
  } finally { fs.rmSync(c2.tmp, { recursive: true, force: true }); }
});

test('消费锁与副本凭证必须与权威资产许可证/契约版本一致', () => {
  const { tmp, fixtures, out } = copyFixtures();
  try {
    const lockFile = path.join(fixtures, 'locks/public-opt-in.assets.lock.json');
    const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
    lock.assets[0].license = 'MIT';
    fs.writeFileSync(lockFile, JSON.stringify(lock, null, 2));
    assert.throws(() => buildPublicCatalog({ fixturesDir: fixtures, outDir: out }), /许可\/契约版本不一致/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('敏感模式扫描器拦截真实密钥样式', () => {
  assert.ok(scanSecrets('token=ghp_1234567890abcdef').includes('github-pat'));
  assert.ok(scanSecrets('key=' + 'AK' + 'IA1234567890ABCDEF').includes('aws-access-key'));
  assert.deepEqual(scanSecrets('schemaVersion: kaiwu.public-catalog/1'), []);
});
