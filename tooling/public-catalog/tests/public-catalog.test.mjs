import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseYamlSubset } from '../yaml-subset.mjs';
import { buildPublicCatalog, scanSecrets, DEFAULT_FIXTURES } from '../build.mjs';
import { evaluatePublication, projectPublicProjection } from '../publication-policy.mjs';
import { loadTestTrustInputs, TEST_FIXTURES_DIR } from '../test-adapter.mjs';
import { loadSchema, validateSchemaDefinition, validate } from '../../../platform/delivery/I01_build/tools/validate-schemas.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BUILDER = path.resolve(HERE, '../build.mjs');
const NOW = '2026-12-25T12:00:00Z';
const SCHEMAS = ['kaiwu-project', 'asset', 'catalog', 'kaiwu-assets-lock', 'provenance',
  'repository-verification', 'project-registration', 'publication-decision'];

const declaration = (over = {}) => ({
  schemaVersion: 'kaiwu.project/1',
  projectId: 'demo-public',
  name: 'Kaiwu Public Reference Fixture',
  summary: 'Public opt-in fixture',
  platform: { baseline: 'f2eaae8f896b83d2291ca59b6b226039eaa7781d', capabilities: ['design-tokens'] },
  repository: { provider: 'github', owner: 'qinglixiong', name: 'kaiwu-fixture-public' },
  environments: [{ name: 'local', purpose: '本地开发' }],
  publication: { optIn: true },
  ...over,
});
const registration = (over = {}) => ({
  registrationId: 'reg-1', projectId: 'demo-public', provider: 'github',
  repositoryId: 1001, ownerId: 2001, canonicalFullName: 'qinglixiong/kaiwu-fixture-public',
  status: 'verified', createdAt: '2026-12-25T00:00:00Z', updatedAt: '2026-12-25T00:00:00Z',
  registrationRevision: 'r1', initialBinding: true, ...over,
});
const verification = (over = {}) => ({
  provider: 'github', repositoryId: 1001, ownerId: 2001,
  canonicalFullName: 'qinglixiong/kaiwu-fixture-public', visibility: 'public',
  defaultBranch: 'main', archived: false, installationAuthorizationStatus: 'active',
  verifiedAt: '2026-12-25T00:00:00Z', expiresAt: '2027-01-25T00:00:00Z',
  verificationRevision: 'v1', licenseSpdx: 'AGPL-3.0-only', ...over,
});
const decide = (over = {}) => evaluatePublication({
  declaration: declaration(), registration: registration(), verification: verification(), now: NOW, ...over,
});
function tmpOut() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-public-catalog-'));
  return { tmp, out: path.join(tmp, 'dist') };
}
const trust = () => loadTestTrustInputs({ fixturesDir: TEST_FIXTURES_DIR });
const build = ({ registrations, verifications, outDir, now = NOW, fixturesDir = DEFAULT_FIXTURES } = {}) =>
  buildPublicCatalog({ fixturesDir, registrations, verifications, now, outDir, write: true });

/* ---------- 保留阶段 1 既有测试（不删除、不弱化） ---------- */

test('开发者平台契约 Schema 均通过自身合法性校验', () => {
  for (const name of SCHEMAS) assert.deepEqual(validateSchemaDefinition(loadSchema(name)), [], `${name} Schema 自身非法`);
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

test('公共目录投影：显式注入独立登记/核验后 Public opt-in 入索引，Private 与 canary 不进入任何产物', () => {
  const { tmp, out } = tmpOut();
  try {
    const r = build({ ...trust(), outDir: out });
    assert.equal(r.assets, 2);
    assert.equal(r.publicProjects, 1);
    assert.deepEqual(r.excludedProjects, ['demo-private']);
    const catalog = JSON.parse(fs.readFileSync(path.join(out, 'catalog.json'), 'utf8'));
    assert.deepEqual(catalog.projects.map((p) => p.projectId), ['demo-public']);
    assert.equal(catalog.projects[0].repositoryUrl, 'https://github.com/qinglixiong/kaiwu-fixture-public');
    assert.equal(catalog.assets.every((a) => a.license.spdx && a.contractVersion && a.verification.command && a.exit.uninstallCommand), true);
    for (const name of ['catalog.json', 'search-index.json', 'index.html']) {
      const text = fs.readFileSync(path.join(out, name), 'utf8');
      assert.ok(!text.includes('demo-private'), `${name} 泄漏私有项目 id`);
      assert.ok(!text.includes('CANARY_PRIVATE_ONLY_DO_NOT_PUBLISH'), `${name} 泄漏私有 canary`);
      assert.ok(!text.includes('CANARY_ENV_SECRET'), `${name} 泄漏环境 canary`);
      assert.deepEqual(scanSecrets(text), [], `${name} 命中敏感模式`);
    }
    const before = Object.fromEntries(r.files.map((f) => [f, fs.readFileSync(path.join(out, f), 'utf8')]));
    const r2 = build({ ...trust(), outDir: out });
    assert.deepEqual(r2.changed, []);
    for (const [f, content] of Object.entries(before)) assert.equal(fs.readFileSync(path.join(out, f), 'utf8'), content);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('公开准入拒绝：缺许可证 / 私有仓库声明 Public / 未 opt-in 均不得入索引', () => {
  const { tmp, out } = tmpOut();
  try {
    const noLicense = trust();
    noLicense.verifications = noLicense.verifications.map((v) => { const c = { ...v }; delete c.licenseSpdx; return c; });
    assert.equal(build({ ...noLicense, outDir: out }).publicProjects, 0);
    const privateFact = trust();
    privateFact.verifications = privateFact.verifications.map((v) => v.repositoryId === 1001 ? { ...v, visibility: 'private' } : v);
    assert.equal(build({ ...privateFact, outDir: out }).publicProjects, 0);
    assert.equal(decide({ declaration: declaration({ publication: { optIn: false } }) }).eligible, false);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('消费锁与副本凭证必须与权威资产许可证/契约版本一致', () => {
  const { tmp, fixtures, out } = (() => {
    const t = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-asset-loop-'));
    const f = path.join(t, 'fixtures');
    fs.cpSync(DEFAULT_FIXTURES, f, { recursive: true });
    return { tmp: t, fixtures: f, out: path.join(t, 'dist') };
  })();
  try {
    const lockFile = path.join(fixtures, 'locks/public-opt-in.assets.lock.json');
    const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
    lock.assets[0].license = 'MIT';
    fs.writeFileSync(lockFile, JSON.stringify(lock, null, 2));
    assert.throws(() => build({ ...trust(), fixturesDir: fixtures, outDir: out }), /许可\/契约版本不一致/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('敏感模式扫描器拦截真实密钥样式', () => {
  assert.ok(scanSecrets('token=ghp_1234567890abcdef').includes('github-pat'));
  assert.ok(scanSecrets('key=' + 'AK' + 'IA1234567890ABCDEF').includes('aws-access-key'));
  assert.deepEqual(scanSecrets('schemaVersion: kaiwu.public-catalog/1'), []);
});

/* ---------- 设计 §8 的 23 项独立场景测试 ---------- */

test('1. 项目自报 Public，独立核验为 Private：不公开', () => {
  const d = decide({ verification: verification({ visibility: 'private' }) });
  assert.equal(d.eligible, false);
  assert.ok(d.reasonCodes.includes('REPOSITORY_NOT_PUBLIC'));
});

test('2. 项目自报 verified 字段：Schema 拒绝或忽略且不能产生信任', () => {
  const selfTrusted = declaration({
    publication: { optIn: true, visibility: 'public', verifiedPublic: true, verifiedAt: '2026-12-25T00:00:00Z' },
  });
  assert.ok(validate(selfTrusted, loadSchema('kaiwu-project')).length > 0, 'Schema 必须拒绝自报核验字段');
  const d = decide({ declaration: selfTrusted });
  assert.equal(d.eligible, false);
  assert.ok(d.reasonCodes.includes('DECLARATION_MISSING'));
});

test('3. 无 Registration：不公开', () => {
  const d = decide({ registration: null });
  assert.equal(d.eligible, false);
  assert.ok(d.reasonCodes.includes('REGISTRATION_MISSING'));
});

test('4. 无 Verification：不公开', () => {
  const d = decide({ verification: null });
  assert.equal(d.eligible, false);
  assert.ok(d.reasonCodes.includes('VERIFICATION_MISSING'));
});

test('5. Repository ID 不匹配：不公开', () => {
  const d = decide({ registration: registration({ repositoryId: 9999 }) });
  assert.equal(d.eligible, false);
  assert.ok(d.reasonCodes.includes('REPOSITORY_ID_MISMATCH'));
});

test('6. Owner ID 不匹配：不公开', () => {
  const d = decide({ verification: verification({ ownerId: 9001 }) });
  assert.equal(d.eligible, false);
  assert.ok(d.reasonCodes.includes('OWNER_ID_MISMATCH'));
});

test('7. 首次 owner/name 不匹配：不公开', () => {
  const d = decide({ declaration: declaration({ repository: { provider: 'github', owner: 'other', name: 'renamed' } }) });
  assert.equal(d.eligible, false);
  assert.ok(d.reasonCodes.includes('INITIAL_REPOSITORY_NAME_MISMATCH'));
});

test('8. 已绑定仓库改名且 ID/owner ID 不变、重新核验成功：允许更新 canonical URL', () => {
  const oldName = 'qinglixiong/kaiwu-fixture-public';
  const newName = 'qinglixiong/kaiwu-renamed-fixture';
  const d = decide({
    declaration: declaration({ repository: { provider: 'github', owner: 'qinglixiong', name: 'kaiwu-fixture-public' } }),
    registration: registration({ canonicalFullName: newName, initialBinding: false, registrationRevision: 'r2' }),
    verification: verification({ canonicalFullName: newName, verificationRevision: 'v2', expiresAt: '2027-02-01T00:00:00Z' }),
  });
  assert.equal(d.eligible, true);
  assert.deepEqual(d.reasonCodes, []);
  const p = projectPublicProjection(declaration(), verification({ canonicalFullName: newName }), d);
  assert.equal(p.repositoryUrl, `https://github.com/${newName}`);
  assert.notEqual(p.repositoryUrl, `https://github.com/${oldName}`);
});

test('9. owner 转移：暂停公开', () => {
  // 登记仍绑定旧 ownerId，新核验报告 ownerId 变化：立即 suspended，不自动沿用发布资格
  const d = decide({ verification: verification({ ownerId: 3003, canonicalFullName: 'new-owner/kaiwu-fixture-public' }) });
  assert.equal(d.eligible, false);
  assert.equal(d.status, 'suspended');
  assert.ok(d.reasonCodes.includes('OWNER_ID_MISMATCH'));
});

test('10. verification 过期：不公开', () => {
  const d = decide({ now: '2027-01-25T00:00:00Z' });
  assert.equal(d.eligible, false);
  assert.ok(d.reasonCodes.includes('VERIFICATION_EXPIRED'));
});

test('11. Public → Private：新目录构建移除项目', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    t.verifications = t.verifications.map((v) => v.repositoryId === 1001 ? { ...v, visibility: 'private', verificationRevision: 'v2' } : v);
    const r = build({ ...t, outDir: out });
    assert.equal(r.publicProjects, 0);
    assert.ok(r.excludedProjects.includes('demo-public'));
    assert.ok(!fs.readFileSync(path.join(out, 'catalog.json'), 'utf8').includes('demo-public'));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('12. Private → Public：未重新 opt-in/核验不得自动发布', () => {
  const t = trust();
  const pubVerification = verification({ repositoryId: 1002, ownerId: 2001, canonicalFullName: 'qinglixiong/kaiwu-fixture-private', visibility: 'public' });
  const d = evaluatePublication({
    declaration: { ...declaration(), projectId: 'demo-private', publication: { optIn: false } },
    registration: t.registrations.find((r) => r.projectId === 'demo-private'),
    verification: pubVerification, now: NOW,
  });
  assert.equal(d.eligible, false);
  assert.ok(d.reasonCodes.includes('PUBLICATION_OPT_IN_REQUIRED'));
  const { tmp, out } = tmpOut();
  try {
    const r = build({ registrations: t.registrations, verifications: [...t.verifications, pubVerification], outDir: out });
    assert.ok(!r.catalog.projects.some((p) => p.projectId === 'demo-private'));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('13. opt-in 撤销：新目录构建移除项目', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = fs.mkdtempSync(path.join(tmp, 'decl-'));
    fs.cpSync(DEFAULT_FIXTURES, t, { recursive: true });
    const f = path.join(t, 'projects/public-opt-in.json');
    const decl = JSON.parse(fs.readFileSync(f, 'utf8'));
    decl.publication.optIn = false;
    fs.writeFileSync(f, JSON.stringify(decl, null, 2));
    const r = build({ fixturesDir: t, ...trust(), outDir: out });
    assert.equal(r.publicProjects, 0);
    assert.ok(!fs.readFileSync(path.join(out, 'catalog.json'), 'utf8').includes('demo-public'));
    const decision = r.decisions.find((d) => d.projectId === 'demo-public');
    assert.equal(decision.status, 'withdrawn');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('14. opt-in 重新开启：重新评估，不继承旧 published 决策', () => {
  const first = decide({ declaration: declaration({ publication: { optIn: false } }) });
  assert.equal(first.eligible, false);
  assert.equal(first.status, 'withdrawn');
  const second = decide({ declaration: declaration({ publication: { optIn: true } }) });
  assert.equal(second.eligible, true);
  assert.equal(second.status, 'eligible');
  assert.equal(second.reasonCodes.length, 0);
});

test('15. GitHub API 故障：不延长核验有效期', () => {
  const failedAt = '2027-01-20T12:00:00Z';
  const d = decide({ now: failedAt, verification: verification({ expiresAt: '2027-01-15T00:00:00Z' }) });
  assert.equal(d.eligible, false);
  assert.ok(d.reasonCodes.includes('VERIFICATION_EXPIRED'));
  assert.equal(d.verificationRevision, 'v1', '不得伪造新核验版本');
});

test('16. installation 授权 revoked/unknown：不公开', () => {
  for (const status of ['revoked', 'unknown']) {
    const d = decide({ verification: verification({ installationAuthorizationStatus: status }) });
    assert.equal(d.eligible, false);
    assert.ok(d.reasonCodes.includes('INSTALLATION_NOT_ACTIVE'));
    assert.equal(d.status, 'suspended');
  }
});

test('17. archived repository：不公开', () => {
  const d = decide({ verification: verification({ archived: true }) });
  assert.equal(d.eligible, false);
  assert.ok(d.reasonCodes.includes('REPOSITORY_ARCHIVED'));
});

test('18. license 缺失：不公开', () => {
  const v = verification(); delete v.licenseSpdx;
  const d = decide({ verification: v });
  assert.equal(d.eligible, false);
  assert.ok(d.reasonCodes.includes('LICENSE_REQUIRED'));
});

test('19. fixture-only 数据未显式注入时不能进入生产构建输入', () => {
  const { tmp, out } = tmpOut();
  try {
    assert.throws(() => buildPublicCatalog({ fixturesDir: DEFAULT_FIXTURES, outDir: out, now: NOW }), /fail closed|缺少独立登记\/核验输入/);
    const r = spawnSync(process.execPath, [BUILDER, '--out', out], { encoding: 'utf8' });
    assert.equal(r.status, 1, '生产构建入口默认必须拒绝自动信任 fixture');
    assert.match(r.stderr, /fail closed|缺少可信登记\/核验输入/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('20. Private/canary 数据零泄漏', () => {
  const { tmp, out } = tmpOut();
  try {
    build({ ...trust(), outDir: out });
    for (const name of ['catalog.json', 'search-index.json', 'index.html']) {
      const text = fs.readFileSync(path.join(out, name), 'utf8');
      for (const needle of ['demo-private', 'CANARY_PRIVATE_ONLY_DO_NOT_PUBLISH', 'CANARY_ENV_SECRET', 'ghp_CANARY_NOT_A_REAL_TOKEN']) {
        assert.ok(!text.includes(needle), `${name} 泄漏 ${needle}`);
      }
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('21. 最终所有公共产物 secret scan', () => {
  const { tmp, out } = tmpOut();
  try {
    const r = build({ ...trust(), outDir: out });
    for (const name of r.files) {
      assert.deepEqual(scanSecrets(fs.readFileSync(path.join(out, name), 'utf8')), [], `${name} 命中敏感模式`);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('22. 相同输入重复构建产物完全确定', () => {
  const { tmp, out } = tmpOut();
  try {
    const first = build({ ...trust(), outDir: out });
    const bytes = Object.fromEntries(first.files.map((f) => [f, fs.readFileSync(path.join(out, f), 'utf8')]));
    const second = build({ ...trust(), outDir: out });
    assert.deepEqual(second.changed, []);
    for (const [f, content] of Object.entries(bytes)) assert.equal(fs.readFileSync(path.join(out, f), 'utf8'), content);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('23. 非法时间、缺字段、未知状态均 fail closed', () => {
  const invalidCases = [
    { verification: verification({ expiresAt: '2026-12-01T00:00:00Z', verifiedAt: '2026-12-25T00:00:00Z' }) },
    { verification: verification({ verifiedAt: 'not-a-date' }) },
    { registration: registration({ status: 'bogus' }) },
    { verification: verification({ installationAuthorizationStatus: 'bogus' }) },
    { declaration: declaration({ projectId: undefined }) },
    { verification: verification({ repositoryId: undefined }) },
    { now: 'bad-date' },
  ];
  for (const c of invalidCases) {
    const d = decide(c);
    assert.equal(d.eligible, false, `应 fail closed：${JSON.stringify(c)}`);
    assert.ok(d.reasonCodes.length > 0);
    assert.deepEqual(validate(d, loadSchema('publication-decision')), []);
  }
});
