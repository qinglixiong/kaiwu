import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseYamlSubset } from '../yaml-subset.ts';
import { buildPublicCatalog, scanSecrets, DEFAULT_FIXTURES, readCurrentRelease } from '../build.ts';
import { evaluatePublication, projectPublicProjection, loadPlatformLicense, loadCatalogAdmissionPolicy, evaluateCatalogPublication } from '../publication-policy.ts';
import { loadTestTrustInputs, TEST_FIXTURES_DIR } from '../test-adapter.ts';
import { loadSchema, validateSchemaDefinition, validate } from '../../shared/validate-schemas.ts';
import type {
  CatalogAdmissionPolicy, ProjectDeclaration, ProjectRegistration, PublicCatalog, PublicationDecision, RepositoryVerification,
} from '../../shared/contract-types.ts';
import type { BuildPublicCatalogOptions, BuildPublicCatalogResult } from '../build.ts';
import type { EvaluatePublicationInput } from '../publication-policy.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BUILDER = path.resolve(HERE, '../build.ts');
const NOW = '2026-12-25T12:00:00Z';
const sha40 = 'f2eaae8f896b83d2291ca59b6b226039eaa7781d';
const SCHEMAS = ['kaiwu-project', 'asset', 'catalog', 'kaiwu-assets-lock', 'provenance',
  'repository-verification', 'project-registration', 'publication-decision'];

const declaration = (over: Record<string, unknown> = {}): ProjectDeclaration => ({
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
const registration = (over: Record<string, unknown> = {}): ProjectRegistration => ({
  registrationId: 'reg-1', projectId: 'demo-public', provider: 'github',
  repositoryId: 1001, ownerId: 2001, installationId: 3001, canonicalFullName: 'qinglixiong/kaiwu-fixture-public',
  status: 'verified', createdAt: '2026-12-25T00:00:00Z', updatedAt: '2026-12-25T00:00:00Z',
  registrationRevision: 'r1', initialBinding: true, ...over,
});
const verification = (over: Record<string, unknown> = {}): RepositoryVerification => ({
  provider: 'github', repositoryId: 1001, ownerId: 2001, installationId: 3001,
  registrationRevision: 'r1', canonicalFullName: 'qinglixiong/kaiwu-fixture-public', visibility: 'public',
  defaultBranch: 'main', archived: false, installationAuthorizationStatus: 'active',
  verifiedAt: '2026-12-25T00:00:00Z', expiresAt: '2027-01-24T00:00:00Z',
  verificationRevision: 'v1', licenseSpdx: 'AGPL-3.0', licenseEvidenceStatus: 'verified',
  thirdPartyLicenseStatus: 'clear', licenseEvidenceDigest: 'a'.repeat(64), ...over,
});
const decide = (over: EvaluatePublicationInput = {}): PublicationDecision => evaluatePublication({
  declaration: declaration(), registration: registration(), verification: verification(), now: NOW,
  ...over,
});
function tmpOut(): { tmp: string; out: string } {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-public-catalog-'));
  return { tmp, out: path.join(tmp, 'dist') };
}
const trust = (): { registrations: ProjectRegistration[]; verifications: RepositoryVerification[] } =>
  loadTestTrustInputs({ fixturesDir: TEST_FIXTURES_DIR });
const build = ({
  registrations = null, verifications = null, outDir, now = NOW,
  fixturesDir = DEFAULT_FIXTURES, catalogPolicy = null, failAt = null,
}: BuildPublicCatalogOptions = {}): BuildPublicCatalogResult =>
  buildPublicCatalog({ fixturesDir, registrations, verifications, now, outDir, write: true, catalogPolicy, failAt });
const releaseFiles = (out: string): Record<string, string> => {
  const r = readCurrentRelease(out);
  return r ? Object.fromEntries(['catalog.json', 'search-index.json', 'index.html'].map((f) => [f, fs.readFileSync(path.join(r.releaseDir, f), 'utf8')])) : {};
};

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
    const catalog = JSON.parse(releaseFiles(out)['catalog.json']!) as PublicCatalog;
    assert.deepEqual(catalog.projects.map((p) => p.projectId), ['demo-public']);
    assert.equal(catalog.projects[0]!.repositoryUrl, 'https://github.com/qinglixiong/kaiwu-fixture-public');
    assert.equal(catalog.assets.every((a) => a.license.spdx && a.contractVersion && ['source-copy', 'package', 'external-interface'].includes(a.delivery.mode)), true);
    for (const asset of catalog.assets) {
      for (const internalField of ['source', 'verification', 'upgrade', 'exit']) {
        assert.equal(Object.hasOwn(asset, internalField), false, `public asset projection leaked ${internalField}`);
      }
    }
    const publicCatalogText = JSON.stringify(catalog);
    for (const internalToken of ['uninstallCommand', 'verifyCommand', 'platform/tools/copy-asset', 'dataImpact']) {
      assert.equal(publicCatalogText.includes(internalToken), false, `public catalog leaked internal token ${internalToken}`);
    }
    for (const [name, text] of Object.entries(releaseFiles(out))) {
      assert.ok(!text.includes('demo-private'), `${name} 泄漏私有项目 id`);
      assert.ok(!text.includes('CANARY_PRIVATE_ONLY_DO_NOT_PUBLISH'), `${name} 泄漏私有 canary`);
      assert.ok(!text.includes('CANARY_ENV_SECRET'), `${name} 泄漏环境 canary`);
      assert.deepEqual(scanSecrets(text), [], `${name} 命中敏感模式`);
    }
    const before = Object.fromEntries(r.files.map((f) => [f, releaseFiles(out)[f]!]));
    const r2 = build({ ...trust(), outDir: out });
    assert.deepEqual(r2.changed, []);
    for (const [f, content] of Object.entries(before)) assert.equal(releaseFiles(out)[f]!, content);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('公开准入拒绝：缺许可证 / 私有仓库声明 Public / 未 opt-in 均不得入索引', () => {
  const { tmp, out } = tmpOut();
  try {
    const noLicense = trust();
    noLicense.verifications = noLicense.verifications.map((v) => ({ ...v, licenseEvidenceStatus: 'missing', thirdPartyLicenseStatus: 'unknown' }));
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
    verification: verification({ canonicalFullName: newName, registrationRevision: 'r2', verificationRevision: 'v2', expiresAt: '2027-01-24T00:00:00Z' }),
  });
  assert.equal(d.eligible, true);
  assert.deepEqual(d.reasonCodes, []);
  const p = projectPublicProjection(declaration(), verification({ canonicalFullName: newName }), d)!;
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
    assert.ok(!releaseFiles(out)['catalog.json']!.includes('demo-public'));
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
    assert.ok(!releaseFiles(out)['catalog.json']!.includes('demo-public'));
    const decision = r.decisions.find((d) => d.projectId === 'demo-public')!;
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
  const v = verification({ licenseEvidenceStatus: 'missing' }); delete v.licenseSpdx;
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
    for (const [name, text] of Object.entries(releaseFiles(out))) {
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
      assert.deepEqual(scanSecrets(releaseFiles(out)[name]!), [], `${name} 命中敏感模式`);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('22. 相同输入重复构建产物完全确定', () => {
  const { tmp, out } = tmpOut();
  try {
    const first = build({ ...trust(), outDir: out });
    const bytes = Object.fromEntries(first.files.map((f) => [f, releaseFiles(out)[f]!]));
    const second = build({ ...trust(), outDir: out });
    assert.deepEqual(second.changed, []);
    for (const [f, content] of Object.entries(bytes)) assert.equal(releaseFiles(out)[f]!, content);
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

test('A1. 权威平台许可策略与独立目录准入策略分离并可正常通过', () => {
  const { tmp, out } = tmpOut();
  try {
    assert.equal(loadPlatformLicense(), 'Apache-2.0');
    const policy = loadCatalogAdmissionPolicy();
    assert.equal(policy.policyVersion, 'catalog-admission/1');
    assert.equal(policy.platformLicense!.spdx, 'Apache-2.0');
    assert.equal(policy.platformLicense!.note!.includes('不作为被索引项目准入许可证'), true);
    assert.equal(policy.catalogAdmission.requireLicenseEvidence, 'verified');
    const r = build({ ...trust(), outDir: out });
    assert.equal(r.platformLicense, 'Apache-2.0');
    assert.equal(r.policyVersion, 'catalog-admission/1');
    assert.equal(r.publicProjects, 1);
    assert.equal(r.catalog.projects[0]!.license, 'AGPL-3.0');
    assert.equal(r.catalog.projects[0]!.licenseEvidenceStatus, 'verified');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('A2. 不在目录准入策略中的 AGPL-3.0-only 被拒绝（不是平台许可自动继承）', () => {
  const { tmp, out } = tmpOut();
  try {
    const r = build({ ...trust(), outDir: out });
    assert.equal(r.publicProjects, 1);
    const t = trust();
    t.verifications = t.verifications.map((v) => v.repositoryId === 1001 ? { ...v, licenseSpdx: 'AGPL-3.0-only' } : v);
    const r2 = build({ ...t, outDir: out });
    assert.equal(r2.publicProjects, 0);
    assert.ok(r2.decisions.find((d) => d.projectId === 'demo-public')!.reasonCodes.includes('LICENSE_REQUIRED'));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('A3. 缺失/空白/非法许可策略与目录准入策略 fail closed', () => {
  const { tmp } = tmpOut();
  try {
    const policyDir = path.join(tmp, 'platform/governance/standards');
    assert.throws(() => loadPlatformLicense({ repoRoot: tmp }), /缺失/);
    assert.throws(() => loadCatalogAdmissionPolicy({ repoRoot: tmp }), /缺失/);
    fs.mkdirSync(policyDir, { recursive: true });
    const file = path.join(policyDir, '许可策略.yaml');
    for (const bad of ['license:\n  spdx: ""\n', 'license:\n  spdx: "AGPL 3.0"\n', 'license:\n  file: LICENSE\n']) {
      fs.writeFileSync(file, bad, 'utf8');
      assert.throws(() => loadPlatformLicense({ repoRoot: tmp }), /缺失或格式非法/);
    }
    assert.throws(() => evaluatePublication({ declaration: declaration(), registration: registration(), verification: verification(), now: NOW, allowedLicense: 'AGPL-3.0' }), /allowedLicense 参数已弃用/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('A4. 变更目录准入策略输入后发布资格随之变化（不与平台许可耦合）', () => {
  const { tmp, out } = tmpOut();
  try {
    const custom = { ...loadCatalogAdmissionPolicy(), policyVersion: 'catalog-admission/test', catalogAdmission: { ...loadCatalogAdmissionPolicy().catalogAdmission, allowedProjectLicenses: ['MIT'] } };
    const t = trust();
    t.verifications = t.verifications.map((v) => v.repositoryId === 1001 ? { ...v, licenseSpdx: 'MIT' } : v);
    assert.equal(build({ ...t, outDir: out, catalogPolicy: custom }).publicProjects, 1);
    assert.equal(build({ ...t, outDir: out }).publicProjects, 0);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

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
    t.registrations = [...t.registrations, { ...t.registrations[0]! }];
    assert.throws(() => build({ ...t, outDir: out }), /重复 ProjectRegistration projectId/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('B3. 一个 repository identity 绑定多个 projectId 拒绝整次构建', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    t.registrations = [...t.registrations, { ...t.registrations[0]!, projectId: 'another-project', registrationId: 'reg-other' }];
    assert.throws(() => build({ ...t, outDir: out }), /同时绑定多个 projectId/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('B4. 重复 RepositoryVerification identity 拒绝整次构建', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    t.verifications = [...t.verifications, { ...t.verifications[0]! }];
    assert.throws(() => build({ ...t, outDir: out }), /重复 RepositoryVerification identity/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('B5. 同一 identity 不同 revision 的两条核验记录拒绝整次构建', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    t.verifications = [...t.verifications, { ...t.verifications[0]!, verificationRevision: 'v2', expiresAt: '2027-03-01T00:00:00Z' }];
    assert.throws(() => build({ ...t, outDir: out }), /revision v1 \/ v2|重复 RepositoryVerification identity/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('B6. 输入数组顺序交换后合法产物完全相同', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    const a = build({ ...t, outDir: out });
    const bytes = Object.fromEntries(a.files.map((f) => [f, releaseFiles(out)[f]!]));
    const b = build({
      registrations: [...t.registrations].reverse(),
      verifications: [...t.verifications].reverse(),
      outDir: out,
    });
    assert.deepEqual(b.changed, []);
    for (const [f, content] of Object.entries(bytes)) assert.equal(releaseFiles(out)[f]!, content);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('B7. 任一歧义输入都不写出新的 catalog/search-index/HTML；失败不覆盖旧产物', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    build({ ...t, outDir: out });
    const before = releaseFiles(out);
    const beforeBuildId = readCurrentRelease(out)!.pointer.buildId;
    const ambiguous = [
      { ...t, registrations: [...t.registrations, { ...t.registrations[0]! }] },
      { ...t, verifications: [...t.verifications, { ...t.verifications[0]!, verificationRevision: 'v9' }] },
    ];
    for (const input of ambiguous) {
      assert.throws(() => build({ ...input, outDir: out }));
      assert.equal(readCurrentRelease(out)!.pointer.buildId, beforeBuildId, '失败构建不得切换指针或覆盖旧版本');
      assert.equal(fs.readdirSync(path.join(out, 'releases')).some((n) => n.startsWith('.tmp-')), false);
      for (const [f, content] of Object.entries(before)) assert.equal(releaseFiles(out)[f]!, content);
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
  const v = verification({ canonicalFullName: newName, registrationRevision: 'r2', verificationRevision: 'v2' });
  const d = decide({
    registration: registration({ canonicalFullName: newName, initialBinding: false, registrationRevision: 'r2' }),
    verification: v,
  });
  assert.equal(d.eligible, true, `unexpected reasonCodes: ${JSON.stringify(d.reasonCodes)}`);
  assert.deepEqual(d.reasonCodes, []);
  const p = projectPublicProjection(declaration(), v, d)!;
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
    assert.ok(r.decisions.find((d) => d.projectId === 'demo-public')!.reasonCodes.includes('REGISTRATION_CANONICAL_NAME_MISMATCH'));
    const text = releaseFiles(out)['catalog.json']!;
    assert.ok(!text.includes('kaiwu-renamed-fixture') && !text.includes('demo-public'));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('产物原子性：失败构建不留下部分更新或临时文件', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    build({ ...t, outDir: out });
    const before = releaseFiles(out);
    const beforeBuildId = readCurrentRelease(out)!.pointer.buildId;
    const bad = { ...t, verifications: [...t.verifications, { ...t.verifications[0]!, verificationRevision: 'v9' }] };
    assert.throws(() => build({ ...bad, outDir: out }));
    assert.equal(readCurrentRelease(out)!.pointer.buildId, beforeBuildId);
    for (const [f, content] of Object.entries(before)) assert.equal(releaseFiles(out)[f]!, content);
    const rejectedInput = { ...t, verifications: t.verifications.map((v) => v.repositoryId === 1001 ? { ...v, licenseSpdx: 'AGPL-3.0-only' } : v) };
    const rejected = build({ ...rejectedInput, outDir: out });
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
    const d = r.decisions.find((x) => x.projectId === 'demo-public')!;
    assert.equal(d.eligible, false);
    assert.equal(d.status, 'suspended');
    assert.ok(d.reasonCodes.includes('OWNER_ID_MISMATCH'));
    assert.equal(r.publicProjects, 0);
    assert.ok(!releaseFiles(out)['catalog.json']!.includes('demo-public'));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('1.1.2-2. Registration 与 Verification repositoryId/ownerId 一致：Public opt-in 继续 eligible', () => {
  const { tmp, out } = tmpOut();
  try {
    const r = build({ ...trust(), outDir: out });
    const d = r.decisions.find((x) => x.projectId === 'demo-public')!;
    assert.equal(d.eligible, true);
    assert.equal(d.status, 'eligible');
    assert.deepEqual(d.reasonCodes, []);
    assert.equal(r.publicProjects, 1);
    assert.equal(r.catalog.projects[0]!.projectId, 'demo-public');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('1.1.2-3. Verification 不存在对应 repositoryId：pending 且 VERIFICATION_MISSING', () => {
  const { tmp, out } = tmpOut();
  try {
    const t = trust();
    t.verifications = t.verifications.filter((v) => v.repositoryId !== 1001);
    const r = build({ ...t, outDir: out });
    const d = r.decisions.find((x) => x.projectId === 'demo-public')!;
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
    const before = releaseFiles(out);
    const beforeBuildId = readCurrentRelease(out)!.pointer.buildId;
    const cases = [
      [...t.verifications, { ...t.verifications[0]!, verificationRevision: 'v2' }],
      [...t.verifications, { ...t.verifications[0]!, ownerId: 3003, verificationRevision: 'v2' }],
    ];
    for (const verifications of cases) {
      assert.throws(() => build({ ...t, verifications, outDir: out }), /重复 RepositoryVerification identity/);
      assert.equal(readCurrentRelease(out)!.pointer.buildId, beforeBuildId);
      for (const [f, content] of Object.entries(before)) assert.equal(releaseFiles(out)[f]!, content);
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
    assert.equal(r1.decisions.find((d) => d.projectId === 'demo-public')!.status, 'suspended');
    assert.equal(r1.publicProjects, 0);
    // 未重新授权/核验（Verification ownerId 恢复前）不得仅因时间推移继承旧资格
    const r2 = build({ ...t, now: '2026-12-26T12:00:00Z', outDir: out });
    assert.equal(r2.decisions.find((d) => d.projectId === 'demo-public')!.status, 'eligible');
    assert.equal(JSON.stringify(t.registrations), before);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

/* ---------- 阶段 1.1.3：许可证语义与多文件整体原子发布 ---------- */

test('1.1.3-A. 项目许可证缺失/未知/冲突/第三方不清均 fail closed', () => {
  const base = {
    projectId: 'demo-public', repositoryId: 1001, ownerId: 2001,
    repositoryVisibility: 'public', explicitOptIn: true, identityVerified: true,
    projectLicenseSpdx: 'AGPL-3.0', licenseEvidenceStatus: 'verified',
    thirdPartyLicenseStatus: 'clear', policyVersion: 'catalog-admission/1',
    sourceCommitSha: sha40, verifiedAt: '2026-12-25T00:00:00Z', verificationExpiresAt: '2027-01-24T00:00:00Z', now: NOW,
  };
  const cases = [
    { ...base, projectLicenseSpdx: null, licenseEvidenceStatus: 'missing' },
    { ...base, licenseEvidenceStatus: 'unknown' },
    { ...base, licenseEvidenceStatus: 'conflict' },
    { ...base, thirdPartyLicenseStatus: 'unclear' },
    { ...base, projectLicenseSpdx: 'Proprietary' },
    { ...base, repositoryVisibility: 'private' },
    { ...base, explicitOptIn: false },
    { ...base, policyVersion: 'catalog-admission/old' },
    { ...base, verifiedAt: '2026-12-26T00:00:00Z' },
    { ...base, verificationExpiresAt: '2027-01-25T00:00:00Z' },
    { ...base, now: '2027-02-01T00:00:00Z' },
  ];
  for (const input of cases) {
    const d = evaluateCatalogPublication(input);
    assert.equal(d.eligible, false, JSON.stringify(input));
    assert.ok(d.reasonCodes.length > 0);
    assert.equal(d.policyVersion, 'catalog-admission/1');
    assert.match(d.evidenceDigest, /^[0-9a-f]{64}$/);
  }
  assert.equal(evaluateCatalogPublication(base).eligible, true);
});

test('1.1.3-B. 项目公开条目显示自身 SPDX 与证据状态，不继承 Kaiwu 平台许可', () => {
  const { tmp, out } = tmpOut();
  try {
    const policy = loadCatalogAdmissionPolicy();
    const custom = { ...policy, catalogAdmission: { ...policy.catalogAdmission, allowedProjectLicenses: ['MPL-2.0'] } };
    const t = trust();
    t.verifications = t.verifications.map((v) => v.repositoryId === 1001 ? { ...v, licenseSpdx: 'MPL-2.0' } : v);
    const r = build({ ...t, outDir: out, catalogPolicy: custom });
    assert.equal(r.platformLicense, 'Apache-2.0');
    assert.equal(r.publicProjects, 1);
    assert.equal(r.catalog.projects[0]!.license, 'MPL-2.0');
    assert.equal(r.catalog.projects[0]!.licenseEvidenceStatus, 'verified');
    assert.equal(JSON.stringify(r.catalog).includes('"license": "Apache-2.0"'), false);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('1.1.3-C. evidenceDigest 随证据输入变化且确定性输出', () => {
  const base = {
    projectId: 'demo-public', repositoryId: 1001, ownerId: 2001,
    repositoryVisibility: 'public', explicitOptIn: true, identityVerified: true,
    projectLicenseSpdx: 'AGPL-3.0', licenseEvidenceStatus: 'verified',
    thirdPartyLicenseStatus: 'clear', policyVersion: 'catalog-admission/1',
    sourceCommitSha: sha40, verifiedAt: '2026-12-25T00:00:00Z', verificationExpiresAt: '2027-01-24T00:00:00Z', now: NOW,
  };
  const d1 = evaluateCatalogPublication(base);
  const d2 = evaluateCatalogPublication({ ...base });
  const d3 = evaluateCatalogPublication({ ...base, sourceCommitSha: 'b'.repeat(40) });
  assert.equal(d1.evidenceDigest, d2.evidenceDigest);
  assert.notEqual(d1.evidenceDigest, d3.evidenceDigest);
});

test('1.1.3-D. 版本化目录 + 单一 current.json 指针与 manifest 完整性', () => {
  const { tmp, out } = tmpOut();
  try {
    const r = build({ ...trust(), outDir: out });
    const cur = readCurrentRelease(out)!;
    assert.equal(cur.pointer.buildId, r.buildId);
    assert.equal(cur.manifest.buildId, r.buildId);
    assert.deepEqual(cur.manifest.files.map((f) => f.name), ['catalog.json', 'index.html', 'search-index.json']);
    assert.equal(cur.catalog.schemaVersion, 'kaiwu.public-catalog/1');
    assert.equal(cur.catalog.policyVersion, 'catalog-admission/1');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('1.1.3-E. 第二/第三替换点故障注入不产生混合产物', () => {
  for (const failAt of ['write', 'verify', 'rename', 'previous', 'pointer']) {
    const { tmp, out } = tmpOut();
    try {
      build({ ...trust(), outDir: out });
      const before = readCurrentRelease(out)!;
      const beforeFiles = releaseFiles(out);
      const bad = trust();
      bad.verifications = bad.verifications.map((v) => v.repositoryId === 1001 ? { ...v, licenseSpdx: 'MIT' } : v);
      const custom = { ...loadCatalogAdmissionPolicy(), catalogAdmission: { ...loadCatalogAdmissionPolicy().catalogAdmission, allowedProjectLicenses: ['MIT'] } };
      assert.throws(() => build({ ...bad, outDir: out, catalogPolicy: custom, failAt }), /FAULT_INJECTION/);
      const after = readCurrentRelease(out)!;
      assert.equal(after.pointer.buildId, before.pointer.buildId, failAt);
      assert.deepEqual(releaseFiles(out), beforeFiles, failAt);
      assert.equal(fs.readdirSync(path.join(out, 'releases')).some((n) => n.startsWith('.tmp-')), false, failAt);
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
});

test('1.1.3-F. 相同输入重复构建 buildId 确定，旧版本保留可回滚', () => {
  const { tmp, out } = tmpOut();
  try {
    const a = build({ ...trust(), outDir: out });
    const b = build({ ...trust(), outDir: out });
    assert.equal(a.buildId, b.buildId);
    assert.deepEqual(b.changed, []);
    const custom = { ...loadCatalogAdmissionPolicy(), policyVersion: 'catalog-admission/2' };
    const c = build({ ...trust(), outDir: out, catalogPolicy: custom });
    assert.notEqual(c.buildId, a.buildId);
    const prev = JSON.parse(fs.readFileSync(path.join(out, 'previous.json'), 'utf8'));
    assert.equal(prev.buildId, a.buildId);
    assert.equal(fs.existsSync(path.join(out, 'releases', a.buildId!, 'catalog.json')), true);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});


/* ---------- 阶段 1.1.4：核验新鲜度、安装身份与许可证证据绑定 ---------- */

test('1.1.4-A. 缺失许可证证据状态/摘要或第三方清晰状态：fail closed', () => {
  const missingStatus = verification();
  delete missingStatus.licenseEvidenceStatus;
  assert.equal(decide({ verification: missingStatus }).eligible, false);
  const missingDigest = verification();
  delete missingDigest.licenseEvidenceDigest;
  assert.equal(decide({ verification: missingDigest }).eligible, false);
  const unclear = decide({ verification: verification({ thirdPartyLicenseStatus: 'unknown' }) });
  assert.equal(unclear.eligible, false);
  assert.ok(unclear.reasonCodes.includes('THIRD_PARTY_LICENSE_UNCLEAR'));
});

test('1.1.4-B. Registration revision、GitHub installation 与声明 owner 必须交叉绑定', () => {
  const staleRevision = decide({ verification: verification({ registrationRevision: 'r0' }) });
  assert.equal(staleRevision.eligible, false);
  assert.ok(staleRevision.reasonCodes.includes('REGISTRATION_REVISION_MISMATCH'));

  const wrongInstallation = decide({ verification: verification({ installationId: 9999 }) });
  assert.equal(wrongInstallation.eligible, false);
  assert.ok(wrongInstallation.reasonCodes.includes('INSTALLATION_ID_MISMATCH'));

  const wrongOwner = decide({
    declaration: declaration({ repository: { provider: 'github', owner: 'other-owner', name: 'kaiwu-fixture-public' } }),
  });
  assert.equal(wrongOwner.eligible, false);
  assert.ok(wrongOwner.reasonCodes.includes('DECLARED_OWNER_MISMATCH'));
});

test('1.1.4-C. 未来核验、登记变更后旧核验、超长有效期均不得发布', () => {
  const future = decide({ verification: verification({ verifiedAt: '2026-12-26T13:00:00Z' }) });
  assert.equal(future.eligible, false);
  assert.ok(future.reasonCodes.includes('INVALID_VERIFICATION_DATA'));

  const stale = decide({
    registration: registration({ updatedAt: '2026-12-26T00:00:00Z' }),
    verification: verification({ verifiedAt: '2026-12-25T23:00:00Z' }),
    now: '2026-12-26T12:00:00Z',
  });
  assert.equal(stale.eligible, false);
  assert.ok(stale.reasonCodes.includes('REGISTRATION_CHANGED_AFTER_VERIFICATION'));

  const tooLong = decide({ verification: verification({ expiresAt: '2027-01-25T00:00:00Z' }) });
  assert.equal(tooLong.eligible, false);
  assert.ok(tooLong.reasonCodes.includes('VERIFICATION_TTL_EXCEEDED'));
});


test('1.1.3-G. 已存在 release 必须重新校验；符号链接不得逃逸 release 目录', () => {
  const { tmp, out } = tmpOut();
  try {
    build({ ...trust(), outDir: out });
    const current = readCurrentRelease(out)!;
    const outside = path.join(tmp, 'outside.json');
    fs.writeFileSync(outside, '{"outside":true}', 'utf8');
    const catalogPath = path.join(current.releaseDir, 'catalog.json');
    fs.rmSync(catalogPath);
    fs.symlinkSync(outside, catalogPath);
    assert.throws(() => readCurrentRelease(out), /unsafe release file/);
    assert.throws(() => build({ ...trust(), outDir: out }), /unsafe release file/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
