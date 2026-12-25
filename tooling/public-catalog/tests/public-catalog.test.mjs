import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseYamlSubset } from '../yaml-subset.mjs';
import { buildPublicCatalog, scanSecrets, DEFAULT_FIXTURES } from '../build.mjs';
import { evaluatePublication, projectPublicProjection, loadAuthorityLicense } from '../publication-policy.mjs';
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
  verificationRevision: 'v1', licenseSpdx: 'AGPL-3.0', ...over,
});
const decide = (over = {}) => evaluatePublication({
  declaration: declaration(), registration: registration(), verification: verification(), now: NOW,
  allowedLicense: 'AGPL-3.0', ...over,
});
function tmpOut() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-public-catalog-'));
  return { tmp, out: path.join(tmp, 'dist') };
}
const trust = () => loadTestTrustInputs({ fixturesDir: TEST_FIXTURES_DIR });
const build = ({ registrations, verifications, outDir, now = NOW, fixturesDir = DEFAULT_FIXTURES, allowedLicense = 'AGPL-3.0' } = {}) =>
  buildPublicCatalog({ fixturesDir, registrations, verifications, now, outDir, write: true, allowedLicense });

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
    verification: pubVerification, now: NOW, allowedLicense: 'AGPL-3.0',
  });
  assert.equal(d.eligible, false);
  assert.ok(d.reasonCodes.includes('PUBLICATION_OPT_IN_REQUIRED'));
  const { tmp, out } = tmpOut();
  try {
    const r = build({ registrations: t.registrations, verifications: t.verifications.map((v) => v.repositoryId === 1002 ? pubVerification : v), outDir: out });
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

/* ---------- 阶段 1.1.1 修正 A：许可政策单一事实源 ---------- */

test('A1. 当前权威策略 AGPL-3.0 可按策略通过', () => {
  const { tmp, out } = tmpOut();
  try {
    const authority = loadAuthorityLicense();
    assert.equal(authority, 'AGPL-3.0');
    const r = build({ ...trust(), outDir: out, allowedLicense: authority });
    assert.equal(r.authorityLicense, 'AGPL-3.0');
    assert.equal(r.publicProjects, 1);
    assert.equal(r.catalog.projects[0].license, 'AGPL-3.0');
    assert.equal(r.decisions.find((d) => d.projectId === 'demo-public').eligible, true);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('A2. 策略外 AGPL-3.0-only 被拒绝', () => {
  const { tmp, out } = tmpOut();
  try {
    const r = build({ ...trust(), outDir: out, allowedLicense: 'AGPL-3.0-only' });
    assert.equal(r.publicProjects, 0);
    assert.ok(r.decisions.find((d) => d.projectId === 'demo-public').reasonCodes.includes('LICENSE_REQUIRED'));
    const d = decide({ allowedLicense: 'AGPL-3.0', verification: verification({ licenseSpdx: 'AGPL-3.0-only' }) });
    assert.equal(d.eligible, false);
    assert.ok(d.reasonCodes.includes('LICENSE_REQUIRED'));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('A3. 缺失/空白/非法许可策略 fail closed', () => {
  const { tmp } = tmpOut();
  try {
    const policyDir = path.join(tmp, 'platform/governance/J08_legal');
    assert.throws(() => loadAuthorityLicense({ repoRoot: tmp }), /缺失/);
    fs.mkdirSync(policyDir, { recursive: true });
    const file = path.join(policyDir, '许可策略.yaml');
    for (const bad of ['license:\n  spdx: ""\n', 'license:\n  spdx: "AGPL 3.0"\n', 'license:\n  file: LICENSE\n']) {
      fs.writeFileSync(file, bad, 'utf8');
      assert.throws(() => loadAuthorityLicense({ repoRoot: tmp }), /缺失或格式非法/);
    }
    assert.throws(() => evaluatePublication({ declaration: declaration(), registration: registration(), verification: verification(), now: NOW }), /缺少权威许可策略输入/);
    assert.throws(() => buildPublicCatalog({ ...trust(), allowedLicense: '', write: false }), /缺少权威许可策略输入/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('A4. 变更权威策略输入后发布资格随之变化（无第二份许可清单）', () => {
  const { tmp, out } = tmpOut();
  try {
    const policyDir = path.join(tmp, 'platform/governance/J08_legal');
    fs.mkdirSync(policyDir, { recursive: true });
    fs.writeFileSync(path.join(policyDir, '许可策略.yaml'), 'license:\n  spdx: MIT\n', 'utf8');
    const authority = loadAuthorityLicense({ repoRoot: tmp });
    assert.equal(authority, 'MIT');
    const mitVerification = verification({ licenseSpdx: 'MIT' });
    assert.equal(decide({ verification: mitVerification, allowedLicense: 'AGPL-3.0' }).eligible, false);
    assert.equal(decide({ verification: mitVerification, allowedLicense: authority }).eligible, true);
    const t = trust();
    t.verifications = t.verifications.map((v) => v.repositoryId === 1001 ? mitVerification : v);
    assert.equal(build({ ...t, outDir: out, allowedLicense: authority }).publicProjects, 1);
    assert.equal(build({ ...t, outDir: out, allowedLicense: 'AGPL-3.0' }).publicProjects, 0);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

/* ---------- 阶段 1.1.1 修正 B：重复/冲突输入唯一性 ---------- */

test('B1. 重复 ProjectDeclaration projectId 拒绝整次构建', () => {
  const { tmp, fixtures, out } = (() => {
    const t = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-dup-decl-'));
    const f = path.join(t, 'decl');
    fs.cpSync(DEFAULT_FIXTURES, f, { recursive: true });
    return { tmp: t, fixtures: f, out: path.join(t, 'dist') };
  })();
  try {
    const file = path.join(fixtures, 'projects/public-opt-in.json');
    const text = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(path.join(fixtures, 'projects/public-opt-in-copy.json'), text, 'utf8');
    assert.throws(() => build({ fixturesDir: fixtures, ...trust(), outDir: out }), /重复 ProjectDeclaration projectId/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('B2. 相同 projectId 的重复 Registration 拒绝整次构建', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    t.registrations = [...t.registrations, { ...t.registrations[0] }];
    assert.throws(() => build({ ...t, outDir: out }), /重复 ProjectRegistration projectId/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('B3. 一个 repository identity 绑定多个 projectId 拒绝整次构建', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    t.registrations = [...t.registrations, { ...t.registrations[0], projectId: 'another-project', registrationId: 'reg-other' }];
    assert.throws(() => build({ ...t, outDir: out }), /同时绑定多个 projectId/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('B4. 重复 RepositoryVerification identity 拒绝整次构建', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    t.verifications = [...t.verifications, { ...t.verifications[0] }];
    assert.throws(() => build({ ...t, outDir: out }), /重复 RepositoryVerification identity/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('B5. 同一 identity 不同 revision 的两条核验记录拒绝整次构建', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    t.verifications = [...t.verifications, { ...t.verifications[0], verificationRevision: 'v2', expiresAt: '2027-03-01T00:00:00Z' }];
    assert.throws(() => build({ ...t, outDir: out }), /revision v1 \/ v2|重复 RepositoryVerification identity/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('B6. 输入数组顺序交换后合法产物完全相同', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    const a = build({ ...t, outDir: out });
    const bytes = Object.fromEntries(a.files.map((f) => [f, fs.readFileSync(path.join(out, f), 'utf8')]));
    const b = build({
      registrations: [...t.registrations].reverse(),
      verifications: [...t.verifications].reverse(),
      outDir: out,
    });
    assert.deepEqual(b.changed, []);
    for (const [f, content] of Object.entries(bytes)) assert.equal(fs.readFileSync(path.join(out, f), 'utf8'), content);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('B7. 任一歧义输入都不写出新的 catalog/search-index/HTML；失败不覆盖旧产物', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    build({ ...t, outDir: out });
    const before = Object.fromEntries(['catalog.json', 'search-index.json', 'index.html']
      .map((f) => [f, fs.readFileSync(path.join(out, f), 'utf8')]));
    const ambiguous = [
      { ...t, registrations: [...t.registrations, { ...t.registrations[0] }] },
      { ...t, verifications: [...t.verifications, { ...t.verifications[0], verificationRevision: 'v9' }] },
    ];
    for (const input of ambiguous) {
      assert.throws(() => build({ ...input, outDir: out }));
      const files = fs.readdirSync(out).sort();
      assert.deepEqual(files, ['catalog.json', 'index.html', 'search-index.json'], '失败构建不得留下部分文件或临时文件');
      for (const [f, content] of Object.entries(before)) assert.equal(fs.readFileSync(path.join(out, f), 'utf8'), content);
    }
    const freshOut = path.join(tmp, 'fresh-dist');
    assert.throws(() => build({ ...ambiguous[0], outDir: freshOut }));
    assert.equal(fs.existsSync(freshOut), false, '歧义输入不得创建新输出目录');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

/* ---------- 阶段 1.1.1 修正 C：Registration / Verification 规范名一致 ---------- */

test('C1. 初始登记名与核验名一致时正常通过', () => {
  const d = decide();
  assert.equal(d.eligible, true);
  assert.ok(!d.reasonCodes.includes('REGISTRATION_CANONICAL_NAME_MISMATCH'));
});

test('C2. Registration 旧名、Verification 新名时拒绝并返回新 reason code', () => {
  const newName = 'qinglixiong/kaiwu-renamed-fixture';
  const d = decide({
    registration: registration({ initialBinding: false }),
    verification: verification({ canonicalFullName: newName }),
  });
  assert.equal(d.eligible, false);
  assert.equal(d.status, 'suspended');
  assert.ok(d.reasonCodes.includes('REGISTRATION_CANONICAL_NAME_MISMATCH'));
});

test('C3. Registration 与 Verification 同步更新名称且 ID 不变时允许发布', () => {
  const newName = 'qinglixiong/kaiwu-renamed-fixture';
  const d = decide({
    registration: registration({ canonicalFullName: newName, initialBinding: false, registrationRevision: 'r2' }),
    verification: verification({ canonicalFullName: newName, verificationRevision: 'v2' }),
  });
  assert.equal(d.eligible, true);
  assert.deepEqual(d.reasonCodes, []);
  const p = projectPublicProjection(declaration(), verification({ canonicalFullName: newName }), d);
  assert.equal(p.repositoryUrl, `https://github.com/${newName}`);
});

test('C4. ownerId 变化仍按原规则 suspended', () => {
  const d = decide({ verification: verification({ ownerId: 3003, canonicalFullName: 'new-owner/kaiwu-fixture-public' }) });
  assert.equal(d.status, 'suspended');
  assert.ok(d.reasonCodes.includes('OWNER_ID_MISMATCH'));
});

test('C5. 规范名不一致记录不得生成任何公共项目条目', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    t.registrations = t.registrations.map((r) => r.projectId === 'demo-public' ? { ...r, initialBinding: false } : r);
    t.verifications = t.verifications.map((v) => v.repositoryId === 1001 ? { ...v, canonicalFullName: 'qinglixiong/kaiwu-renamed-fixture' } : v);
    const r = build({ ...t, outDir: out });
    assert.equal(r.publicProjects, 0);
    assert.ok(r.decisions.find((d) => d.projectId === 'demo-public').reasonCodes.includes('REGISTRATION_CANONICAL_NAME_MISMATCH'));
    const text = fs.readFileSync(path.join(out, 'catalog.json'), 'utf8');
    assert.ok(!text.includes('kaiwu-renamed-fixture') && !text.includes('demo-public'));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('产物原子性：失败构建不留下部分更新或临时文件', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    build({ ...t, outDir: out });
    const before = Object.fromEntries(['catalog.json', 'search-index.json', 'index.html']
      .map((f) => [f, fs.readFileSync(path.join(out, f), 'utf8')]));
    const bad = { ...t, verifications: [...t.verifications, { ...t.verifications[0], verificationRevision: 'v9' }] };
    assert.throws(() => build({ ...bad, outDir: out }));
    assert.deepEqual(fs.readdirSync(out).sort(), ['catalog.json', 'index.html', 'search-index.json']);
    for (const [f, content] of Object.entries(before)) assert.equal(fs.readFileSync(path.join(out, f), 'utf8'), content);
    const rejected = build({ ...t, allowedLicense: 'AGPL-3.0-only', outDir: out });
    assert.equal(rejected.publicProjects, 0);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

/* ---------- 阶段 1.1.2：仓库所有权变更端到端核验（通过 buildPublicCatalog 入口） ---------- */

test('1.1.2-1. Registration ownerId=A、Verification ownerId=B（同 repositoryId）：suspended 且项目不公开', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    t.verifications = t.verifications.map((v) => v.repositoryId === 1001 ? { ...v, ownerId: 3003 } : v);
    const r = build({ ...t, outDir: out });
    const d = r.decisions.find((x) => x.projectId === 'demo-public');
    assert.equal(d.eligible, false);
    assert.equal(d.status, 'suspended');
    assert.ok(d.reasonCodes.includes('OWNER_ID_MISMATCH'));
    assert.equal(r.publicProjects, 0);
    assert.ok(!fs.readFileSync(path.join(out, 'catalog.json'), 'utf8').includes('demo-public'));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('1.1.2-2. Registration 与 Verification repositoryId/ownerId 一致：Public opt-in 继续 eligible', () => {
  const { tmp, out } = tmpOut();
  try {
    const r = build({ ...trust(), outDir: out });
    const d = r.decisions.find((x) => x.projectId === 'demo-public');
    assert.equal(d.eligible, true);
    assert.equal(d.status, 'eligible');
    assert.deepEqual(d.reasonCodes, []);
    assert.equal(r.publicProjects, 1);
    assert.equal(r.catalog.projects[0].projectId, 'demo-public');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('1.1.2-3. Verification 不存在对应 repositoryId：pending 且 VERIFICATION_MISSING', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    t.verifications = t.verifications.filter((v) => v.repositoryId !== 1001);
    const r = build({ ...t, outDir: out });
    const d = r.decisions.find((x) => x.projectId === 'demo-public');
    assert.equal(d.eligible, false);
    assert.equal(d.status, 'pending');
    assert.ok(d.reasonCodes.includes('VERIFICATION_MISSING'));
    assert.equal(r.publicProjects, 0);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('1.1.2-4. 同一 repositoryId 两条 Verification（ownerId 相同或不同）整次构建拒绝，不覆盖旧产物', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    build({ ...t, outDir: out });
    const before = Object.fromEntries(['catalog.json', 'search-index.json', 'index.html']
      .map((f) => [f, fs.readFileSync(path.join(out, f), 'utf8')]));
    const cases = [
      [...t.verifications, { ...t.verifications[0], verificationRevision: 'v2' }],
      [...t.verifications, { ...t.verifications[0], ownerId: 3003, verificationRevision: 'v2' }],
    ];
    for (const verifications of cases) {
      assert.throws(() => build({ ...t, verifications, outDir: out }), /重复 RepositoryVerification identity/);
      assert.deepEqual(fs.readdirSync(out).sort(), ['catalog.json', 'index.html', 'search-index.json']);
      for (const [f, content] of Object.entries(before)) assert.equal(fs.readFileSync(path.join(out, f), 'utf8'), content);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('1.1.2-5. 所有权变化不得自动更新 Registration.ownerId，也不得自动继承原发布资格', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    const before = JSON.stringify(t.registrations);
    const transferred = {
      ...t,
      verifications: t.verifications.map((v) => v.repositoryId === 1001 ? { ...v, ownerId: 3003 } : v),
    };
    const r1 = build({ ...transferred, outDir: out });
    assert.equal(JSON.stringify(t.registrations), before, '构建不得修改 Registration');
    assert.equal(r1.decisions.find((d) => d.projectId === 'demo-public').status, 'suspended');
    assert.equal(r1.publicProjects, 0);
    // 未重新授权/核验（Verification ownerId 恢复前）不得仅因时间推移继承旧资格
    const r2 = build({ ...t, now: '2026-12-26T12:00:00Z', outDir: out });
    assert.equal(r2.decisions.find((d) => d.projectId === 'demo-public').status, 'eligible');
    assert.equal(JSON.stringify(t.registrations), before);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
