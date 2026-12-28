/**
 * 平台发布清单：聚合资产版本、模板摘要与 Profile 版本，并把「仓库当前状态」与清单绑死。
 * 资产/模板/Profile 一改，本测试就会提示先运行 `npm run release:manifest`，避免发布清单悄悄过期。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  RELEASE_SCHEMA,
  buildReleaseManifest,
  diffReleaseManifests,
  digestTemplatesDirectory,
  readManifestFile,
} from '../release-manifest.ts';

test('发布清单聚合完整：版本双写一致、资产与 Profile 唯一', () => {
  const manifest = buildReleaseManifest('2026-12-28T00:00:00.000Z');
  assert.equal(manifest.schema, RELEASE_SCHEMA);
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.equal(manifest.cliVersion, manifest.version, 'CLI 包版本必须与平台版本一致');
  assert.ok(manifest.assets.length > 0, '必须聚合资产');
  assert.equal(new Set(manifest.assets.map((entry) => entry.asset)).size, manifest.assets.length, '资产名不得重复');
  for (const asset of manifest.assets) {
    assert.match(asset.version, /^\d+\.\d+\.\d+$/, `资产 ${asset.asset} 版本必须是 SemVer`);
    assert.match(asset.sha256, /^[0-9a-f]{64}$/, `资产 ${asset.asset} 必须有内容摘要`);
  }
  assert.ok(manifest.profiles.length > 0, '必须聚合 Profile');
  assert.equal(new Set(manifest.profiles.map((entry) => entry.id)).size, manifest.profiles.length, 'Profile 不得重复');
  assert.match(manifest.templatesSha256, /^[0-9a-f]{64}$/);
  assert.match(manifest.resourceDigest, /^[0-9a-f]{64}$/);
});

test('发布清单与仓库当前状态一致（改资产/模板后必须重算）', () => {
  const actual = readManifestFile();
  assert.ok(actual, 'platform/releases/manifest.json 必须存在；缺失时运行 npm run release:manifest');
  const problems = diffReleaseManifests(actual, buildReleaseManifest(actual.generatedAt));
  assert.deepEqual(problems, [], `发布清单已过期：\n  - ${problems.join('\n  - ')}`);
});

test('模板摘要忽略 gitignore 构建产物，本地脏工作区与干净 CI 检出结果一致', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-tpl-digest-'));
  try {
    fs.mkdirSync(path.join(tmp, 'clean'));
    fs.mkdirSync(path.join(tmp, 'dirty'));
    fs.writeFileSync(path.join(tmp, 'clean', 'index.html.tpl'), '<html></html>');
    fs.writeFileSync(path.join(tmp, 'dirty', 'index.html.tpl'), '<html></html>');
    for (const dir of ['dist', 'build', 'out', 'coverage']) {
      fs.mkdirSync(path.join(tmp, 'dirty', dir));
      fs.writeFileSync(path.join(tmp, 'dirty', dir, 'artifact.js'), 'built');
    }
    fs.writeFileSync(path.join(tmp, 'dirty', 'tsconfig.tsbuildinfo'), '{}');
    assert.equal(digestTemplatesDirectory(path.join(tmp, 'dirty')), digestTemplatesDirectory(path.join(tmp, 'clean')));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('清单比对能抓住版本、资产与摘要漂移', () => {
  const actual = buildReleaseManifest('2026-12-28T00:00:00.000Z');
  const expected = structuredClone(actual);
  expected.version = '9.9.9';
  expected.assets[0]!.version = '9.9.9';
  expected.templatesSha256 = 'f'.repeat(64);
  expected.resourceDigest = 'e'.repeat(64);
  const problems = diffReleaseManifests(actual, expected);
  assert.ok(problems.some((line) => line.startsWith('version')), '必须报告版本漂移');
  assert.ok(problems.some((line) => line.includes('资产版本')), '必须报告资产版本漂移');
  assert.ok(problems.some((line) => line.includes('templatesSha256')), '必须报告模板摘要漂移');
  assert.ok(problems.some((line) => line.includes('resourceDigest')), '必须报告资源摘要漂移');
});
