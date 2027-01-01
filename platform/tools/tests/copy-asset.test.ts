/**
 * platform/tools/copy-asset.ts 单测（零第三方依赖，node:test）
 * 覆盖：拷贝、凭证字段、sha256 校验、--check 差异、拒绝无凭证资产、拒绝跨消费侧误装、显式同步、可退出、
 *       资产版本清单命中/未命中的 unknown 补齐与准入①提示。
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PROVENANCE_FILE,
  UNKNOWN_VERSION,
  assertProvenance,
  assertSafeAssetName,
  buildProvenance,
  checkAssets,
  copyAsset,
  diffAsset,
  diffProjectAssets,
  digestDirectory,
  findProvenanceViolations,
  formatCheckReport,
  formatDiffReport,
  getProjectSide,
  inferSide,
  loadAssetManifest,
  parseVersion,
  readVersion,
  resolveSourcePath,
  resolveVersionFromManifest,
  toSourceRelative,
  upgradeAsset,
} from '../copy-asset/core.ts';
import { runSelfTest } from '../copy-asset/cli.ts';

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../copy-asset.ts');
const runCli = (...args: string[]) => {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
};

function makeFixture() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-copy-asset-test-'));
  const makePkg = (rel: string, version: string | null, extra: Record<string, unknown> = {}) => {
    const dir = path.join(tmp, rel);
    fs.mkdirSync(dir, { recursive: true });
    if (version !== null) {
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: path.basename(dir), version, ...extra }, null, 2) + '\n');
    }
    fs.writeFileSync(path.join(dir, 'index.mjs'), 'export const label = "v1";\n');
    fs.writeFileSync(path.join(dir, 'index.test.ts'), 'export const contractTest = true;\n');
    fs.mkdirSync(path.join(dir, 'contract'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'contract', 'manifest.json'), '{"public":["index.mjs"]}\n');
    return dir;
  };
  const makeProject = (rel: string, side: string) => {
    const dir = path.join(tmp, rel);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ id: path.basename(dir), assetSide: side }, null, 2) + '\n');
    return dir;
  };
  return {
    tmp,
    frontendPkg: makePkg('platform/frontend/themes/standard', '1.4.0'),
    backendPkg: makePkg('platform/backend/auth/jwt', '2.1.0'),
    publicPkg: makePkg('platform/common/utils/date', '0.3.0'),
    frontendProject: makeProject('project-frontend', 'frontend'),
    backendProject: makeProject('project-backend', 'backend'),
    cleanup: () => fs.rmSync(tmp, { recursive: true, force: true }),
  };
}

test('拷贝前端能力包并生成完整出处凭证', () => {
  const f = makeFixture();
  try {
    const { target, provenance, admissionHints } = copyAsset(f.frontendPkg, { project: f.frontendProject });
    assert.equal(path.basename(target), 'standard');
    assert.equal(provenance.asset, 'standard');
    assert.equal(provenance.version, '1.4.0');
    assert.match(provenance.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(provenance.source, 'platform/frontend/themes/standard');
    assert.equal(provenance.side, 'frontend');
    assert.equal(provenance.bucket, 'frontend');
    assert.equal(provenance.kind, 'themes');
    assert.match(provenance.sha256, /^[0-9a-f]{64}$/);
    assert.equal(provenance.files, 4);
    assert.ok(provenance.contractTests.includes('index.test.ts'));
    assert.deepEqual(provenance.admission, { versioned: true, contractSurface: true, removable: true });
    assert.ok(admissionHints.some((h) => h.includes('可退出')));
    assert.equal(fs.readFileSync(path.join(target, 'index.mjs'), 'utf8'), 'export const label = "v1";\n');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(target, PROVENANCE_FILE), 'utf8')), provenance);
    assert.equal(assertProvenance(f.frontendProject), true);
  } finally {
    f.cleanup();
  }
});

test('sha256 校验：确定性摘要，篡改拷贝内容可检出', () => {
  const f = makeFixture();
  try {
    const { target, provenance } = copyAsset(f.frontendPkg, { project: f.frontendProject });
    assert.equal(digestDirectory(f.frontendPkg).sha256, provenance.sha256);
    assert.equal(digestDirectory(target).sha256, provenance.sha256);
    assert.equal(digestDirectory(f.frontendPkg).sha256, digestDirectory(f.frontendPkg).sha256);
    fs.appendFileSync(path.join(target, 'index.mjs'), '// tampered\n');
    const report = checkAssets(f.frontendProject);
    assert.equal(report.summary['一致'], 0);
    assert.equal(report.summary['本地修改'], 1);
    assert.equal(report.entries[0]!.localModified, true);
    assert.match(report.violations[0]!.reason, /sha256 不符/);
    assert.match(formatCheckReport(report), /本地拷贝已改动/);
  } finally {
    f.cleanup();
  }
});

test('--check 差异检测：一致 / 有更新可同步 / 源已不存在，且不自动覆盖', () => {
  const f = makeFixture();
  try {
    copyAsset(f.frontendPkg, { project: f.frontendProject, as: 'theme-a' });
    copyAsset(f.publicPkg, { project: f.frontendProject, as: 'util-b' });
    assert.equal(checkAssets(f.frontendProject).summary['一致'], 2);

    // 源更新 → 有更新可同步，且目标文件不被覆盖
    fs.appendFileSync(path.join(f.frontendPkg, 'index.mjs'), 'export const next = true;\n');
    const before = fs.readFileSync(path.join(f.frontendProject, 'assets', 'theme-a', 'index.mjs'), 'utf8');
    const updateReport = checkAssets(f.frontendProject);
    assert.equal(updateReport.summary['有更新可同步'], 1);
    assert.equal(updateReport.summary['一致'], 1);
    assert.equal(fs.readFileSync(path.join(f.frontendProject, 'assets', 'theme-a', 'index.mjs'), 'utf8'), before);
    assert.match(formatCheckReport(updateReport), /\[有更新可同步\] theme-a/);

    // 源删除 → 源已不存在
    fs.rmSync(f.publicPkg, { recursive: true, force: true });
    const missingReport = checkAssets(f.frontendProject);
    assert.equal(missingReport.summary['源已不存在'], 1);
    assert.match(formatCheckReport(missingReport), /\[源已不存在\] util-b/);

    // 显式同步（--force）后恢复一致
    copyAsset(f.frontendPkg, { project: f.frontendProject, as: 'theme-a', overwrite: true });
    assert.equal(checkAssets(f.frontendProject).entries.find((e) => e.asset === 'theme-a')!.status, '一致');
  } finally {
    f.cleanup();
  }
});

test('拒绝目标项目 assets/ 下无 .provenance.json 的资产包', () => {
  const f = makeFixture();
  try {
    copyAsset(f.frontendPkg, { project: f.frontendProject });
    fs.mkdirSync(path.join(f.frontendProject, 'assets', 'rogue'), { recursive: true });
    fs.writeFileSync(path.join(f.frontendProject, 'assets', 'rogue', 'index.mjs'), 'export {};\n');
    const violations = findProvenanceViolations(f.frontendProject);
    assert.equal(violations.length, 1);
    assert.equal(violations[0]!.path, 'assets/rogue');
    assert.match(violations[0]!.reason, /缺少 \.provenance\.json/);
    assert.throws(() => assertProvenance(f.frontendProject), /缺少 \.provenance\.json/);
    const cli = runCli('--verify', f.frontendProject);
    assert.equal(cli.status, 1);
    assert.match(cli.stdout + cli.stderr, /缺少 \.provenance\.json/);
    fs.rmSync(path.join(f.frontendProject, 'assets', 'rogue'), { recursive: true, force: true });
    assert.equal(runCli('--verify', f.frontendProject).status, 0);
  } finally {
    f.cleanup();
  }
});

test('拒绝跨消费侧误装：前端禁装后端、后端禁装前端，公共两侧可用', () => {
  const f = makeFixture();
  try {
    assert.throws(() => copyAsset(f.backendPkg, { project: f.frontendProject }), /跨消费侧误装：frontend 项目禁止安装 backend 资产/);
    assert.throws(() => copyAsset(f.frontendPkg, { project: f.backendProject }), /跨消费侧误装：backend 项目禁止安装 frontend 资产/);
    const cli = runCli(f.backendPkg, '--project', f.frontendProject);
    assert.equal(cli.status, 1);
    assert.match(cli.stderr, /跨消费侧误装/);
    assert.equal(fs.existsSync(path.join(f.frontendProject, 'assets', 'jwt')), false);

    const pubFront = copyAsset(f.publicPkg, { project: f.frontendProject });
    const pubBack = copyAsset(f.publicPkg, { project: f.backendProject });
    assert.equal(pubFront.provenance.side, 'public');
    assert.equal(pubBack.provenance.side, 'public');
    assert.equal(checkAssets(f.backendProject).violations.length, 0);
  } finally {
    f.cleanup();
  }
});

test('版本解析与安全命名：VERSION / version.json / package.json / unknown', () => {
  const f = makeFixture();
  try {
    assert.equal(parseVersion('v3.2.1\n', 'VERSION'), '3.2.1');
    assert.equal(parseVersion('{"version":"4.0.0"}', 'version.json'), '4.0.0');
    assert.equal(parseVersion('{"version":"5.1.0"}', 'package.json'), '5.1.0');
    assert.equal(parseVersion('', 'VERSION'), 'unknown');
    const dir = path.join(f.tmp, 'ver');
    fs.mkdirSync(dir, { recursive: true });
    assert.equal(readVersion(dir), 'unknown');
    fs.writeFileSync(path.join(dir, 'VERSION'), '7.0.0\n');
    assert.equal(readVersion(dir), '7.0.0');

    const noVer = path.join(f.tmp, 'platform', 'frontend', 'tokens', 'noversion');
    fs.mkdirSync(noVer, { recursive: true });
    fs.writeFileSync(path.join(noVer, 'index.mjs'), 'export const a = 1;\n');
    const r = copyAsset(noVer, { project: f.frontendProject, side: 'frontend', as: 'custom-name' });
    assert.equal(r.provenance.version, 'unknown');
    assert.equal(r.provenance.asset, 'custom-name');
    assert.equal(r.provenance.admission.versioned, false);
    assert.ok(r.admissionHints.some((h) => h.includes('版本化存在')));
    assert.throws(() => assertSafeAssetName('../escape'), /非法资产名/);
    assert.throws(() => assertSafeAssetName('a/b'), /非法资产名/);
  } finally {
    f.cleanup();
  }
});

test('侧判定与可退出：删除拷贝后门禁恢复干净', () => {
  const f = makeFixture();
  try {
    assert.equal(inferSide('platform/frontend/themes/standard'), 'frontend');
    assert.equal(inferSide('platform/backend/auth/jwt'), 'backend');
    assert.equal(inferSide('platform/common/utils/date'), 'public');
    assert.equal(inferSide('/tmp/anything', 'public'), 'public');
    assert.throws(() => inferSide('/tmp/anything'), /无法从源路径判定消费侧/);

    const { target } = copyAsset(f.frontendPkg, { project: f.frontendProject });
    assert.equal(checkAssets(f.frontendProject).entries[0]!.status, '一致');
    fs.rmSync(target, { recursive: true, force: true });
    assert.equal(findProvenanceViolations(f.frontendProject).length, 0);
    assert.equal(checkAssets(f.frontendProject).entries.length, 0);
    assert.equal(runCli('--check', f.frontendProject).status, 0);
  } finally {
    f.cleanup();
  }
});

test('CLI --self-test 与 CLI 拷贝/--check 端到端', () => {
  const f = makeFixture();
  try {
    const st = runCli('--self-test');
    assert.equal(st.status, 0, st.stderr);
    assert.match(st.stdout, /11\/11 通过/);

    const cp = runCli(f.frontendPkg, '--project', f.frontendProject, '--as', 'standard-cli');
    assert.equal(cp.status, 0, cp.stderr);
    assert.match(cp.stdout, /"asset":\s*"standard-cli"/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(f.frontendProject, 'assets', 'standard-cli', PROVENANCE_FILE), 'utf8')).version, '1.4.0');
    const chk = runCli('--check', f.frontendProject);
    assert.equal(chk.status, 0, chk.stderr);
    assert.match(chk.stdout, /\[一致\] standard-cli/);
    assert.match(chk.stdout, /一致 1 \/ 有更新可同步 0 \/ 本地修改 0 \/ 本地修改且上游有更新 0 \/ 源已不存在 0/);
  } finally {
    f.cleanup();
  }
});

test('--source-root 支持跨工作树保留规范来源路径并校验', () => {
  const f = makeFixture();
  try {
    const { provenance } = copyAsset(f.frontendPkg, { project: f.frontendProject, sourceRoot: f.tmp });
    assert.equal(provenance.source, 'platform/frontend/themes/standard');
    assert.equal(checkAssets(f.frontendProject, { sourceRoot: f.tmp }).summary['一致'], 1);
    assert.equal(checkAssets(f.frontendProject, { sourceRoot: path.join(f.tmp, 'other-root') }).summary['源已不存在'], 1);
  } finally {
    f.cleanup();
  }
});

test('资产版本清单命中：unknown 按 asset+source 唯一解析 SemVer 写入凭证，--check 体现清单命中', () => {
  const f = makeFixture();
  try {
    const manifest = loadAssetManifest();
    const src = path.join(f.tmp, 'platform', 'frontend', 'shells', 'console');
    fs.mkdirSync(src, { recursive: true });
    fs.writeFileSync(path.join(src, 'index.mjs'), 'export const layout = "console";\n');
    fs.writeFileSync(path.join(src, 'index.test.ts'), 'export const tested = true;\n');

    const expectedConsoleVersion = manifest.entries.find((entry) => entry.asset === 'console')!.version!;
    const resolved = resolveVersionFromManifest('console', 'platform/frontend/shells/implementations/console', manifest);
    assert.equal(resolved.version, expectedConsoleVersion);
    assert.equal(resolved.admissionPass, true);
    assert.match(resolved.note, new RegExp(`按清单补齐 ${expectedConsoleVersion.replace(/\./g, '\\.')}`));

    const { provenance, manifestResolution } = copyAsset(src, {
      project: f.frontendProject,
      sourceRoot: f.tmp,
      manifest,
    });
    assert.equal(provenance.version, expectedConsoleVersion);
    assert.equal(provenance.admission.versioned, true);
    assert.equal(manifestResolution!.admissionPass, true);
    assert.equal(JSON.parse(fs.readFileSync(path.join(f.frontendProject, 'assets', 'console', PROVENANCE_FILE), 'utf8')).version, expectedConsoleVersion);

    // buildProvenance 直接调用亦读取清单并写入解析结果
    const direct = buildProvenance({
      asset: 'console',
      version: UNKNOWN_VERSION,
      date: '2026-12-24',
      source: 'platform/frontend/shells/implementations/console',
      sha256: provenance.sha256,
      side: 'frontend',
      files: 2,
      admission: { versioned: false, contractSurface: true, removable: true, contractTests: ['index.test.ts'] },
      manifest,
    });
    assert.equal(direct.version, expectedConsoleVersion);
    assert.equal(direct.admission.versioned, true);

    // 模拟存量凭证仍记 unknown（如历史项目凭证）
    const provFile = path.join(f.frontendProject, 'assets', 'console', PROVENANCE_FILE);
    const legacy = { ...provenance, version: UNKNOWN_VERSION, admission: { ...provenance.admission, versioned: false } };
    fs.writeFileSync(provFile, JSON.stringify(legacy, null, 2) + '\n');

    const report = checkAssets(f.frontendProject, { sourceRoot: f.tmp, manifest });
    assert.equal(report.violations.length, 0);
    assert.equal(report.entries[0]!.version, expectedConsoleVersion);
    assert.equal(report.entries[0]!.manifestHit, true);
    assert.match(formatCheckReport(report), new RegExp(`version=${expectedConsoleVersion.replace(/\./g, '\\.')}（按清单补齐 ${expectedConsoleVersion.replace(/\./g, '\\.')}，清单命中）`));

    const cli = runCli('--check', f.frontendProject, '--source-root', f.tmp);
    assert.equal(cli.status, 0, cli.stderr);
    assert.match(cli.stdout, new RegExp(`按清单补齐 ${expectedConsoleVersion.replace(/\./g, '\\.')}，清单命中`));
  } finally {
    f.cleanup();
  }
});

test('资产版本清单未命中：保持 unknown 并明确提示准入①未过', () => {
  const f = makeFixture();
  try {
    const manifest = loadAssetManifest();
    const src = path.join(f.tmp, 'platform', 'frontend', 'tokens', 'unlisted');
    fs.mkdirSync(src, { recursive: true });
    fs.writeFileSync(path.join(src, 'index.mjs'), 'export const a = 1;\n');
    fs.writeFileSync(path.join(src, 'index.test.ts'), 'export const tested = true;\n');

    const resolved = resolveVersionFromManifest('unlisted', 'platform/frontend/tokens/unlisted', manifest);
    assert.equal(resolved.version, UNKNOWN_VERSION);
    assert.equal(resolved.admissionPass, false);
    assert.match(resolved.error!, /准入①版本化存在未通过/);

    const { provenance, admissionHints } = copyAsset(src, {
      project: f.frontendProject,
      sourceRoot: f.tmp,
      manifest,
    });
    assert.equal(provenance.version, UNKNOWN_VERSION);
    assert.equal(provenance.admission.versioned, false);
    assert.ok(admissionHints.some((h) => h.includes('版本化存在')));

    const report = checkAssets(f.frontendProject, { sourceRoot: f.tmp, manifest });
    assert.equal(report.entries[0]!.version, UNKNOWN_VERSION);
    assert.equal(report.entries[0]!.manifestHit, false);
    assert.equal(report.violations.length, 1);
    assert.match(report.violations[0]!.reason, /准入①版本化存在未通过/);
    assert.match(formatCheckReport(report), /准入①未过：清单未命中/);

    const cli = runCli('--check', f.frontendProject, '--source-root', f.tmp);
    assert.equal(cli.status, 1);
    assert.match(cli.stdout, /准入①版本化存在未通过/);
  } finally {
    f.cleanup();
  }
});

test('runSelfTest 纯函数接口全绿', () => {
  const r = runSelfTest();
  assert.equal(r.failed, 0);
  assert.equal(r.passed, r.total);
});

test('--diff / --upgrade：显式升级先差异审查、apply 后才刷新凭证', () => {
  const f = makeFixture();
  try {
    const { target } = copyAsset(f.frontendPkg, { project: f.frontendProject, as: 'standard' });
    assert.equal(diffAsset(f.frontendPkg, target).identical, true);

    fs.writeFileSync(path.join(f.frontendPkg, 'index.mjs'), 'export const version = 2;\n');
    fs.writeFileSync(path.join(f.frontendPkg, 'extra.mjs'), 'export const extra = true;\n');
    const reports = diffProjectAssets(f.frontendProject, 'standard');
    assert.equal(reports.length, 1);
    const report = reports[0]!;
    assert.ok(report.diff);
    assert.deepEqual(report.diff.changed, ['index.mjs']);
    assert.deepEqual(report.diff.added, ['extra.mjs']);
    assert.match(formatDiffReport(reports), /~ index\.mjs/);

    const preview = upgradeAsset(f.frontendProject, 'standard');
    assert.equal(preview.applied, false);
    assert.equal(fs.existsSync(path.join(target, 'extra.mjs')), false);
    assert.equal(checkAssets(f.frontendProject).summary['有更新可同步'], 1);

    const applied = upgradeAsset(f.frontendProject, 'standard', { apply: true });
    assert.equal(applied.applied, true);
    assert.equal(fs.existsSync(path.join(target, 'extra.mjs')), true);
    assert.equal(fs.readFileSync(path.join(target, 'index.mjs'), 'utf8'), 'export const version = 2;\n');
    assert.equal(checkAssets(f.frontendProject).entries[0]!.status, '一致');

    // 上游删除文件后显式升级必须清理旧副本残留，保证副本与源完全一致。
    fs.rmSync(path.join(f.frontendPkg, 'extra.mjs'));
    const removalPreview = upgradeAsset(f.frontendProject, 'standard');
    assert.deepEqual(removalPreview.diff?.removed, ['extra.mjs']);
    assert.equal(fs.existsSync(path.join(target, 'extra.mjs')), true);
    const removalApplied = upgradeAsset(f.frontendProject, 'standard', { apply: true });
    assert.equal(removalApplied.applied, true);
    assert.equal(fs.existsSync(path.join(target, 'extra.mjs')), false);
    assert.equal(diffAsset(f.frontendPkg, target).identical, true);
    assert.equal(checkAssets(f.frontendProject).entries[0]!.status, '一致');
  } finally {
    f.cleanup();
  }
});

test('project.config.json 的 consumerSide 参与消费侧判定与误装拦截', () => {
  const f = makeFixture();
  try {
    const project = path.join(f.tmp, 'new-shape-project');
    fs.mkdirSync(project, { recursive: true });
    fs.writeFileSync(path.join(project, 'project.config.json'), JSON.stringify({ schema: 'kaiwu.project-config/1', consumerSide: 'frontend' }));
    assert.equal(getProjectSide(project), 'frontend');
    assert.throws(
      () => copyAsset(f.backendPkg, { project, as: 'jwt' }),
      /跨消费侧误装/,
    );
    copyAsset(f.frontendPkg, { project, as: 'theme' });
    assert.equal(checkAssets(project).entries[0]!.status, '一致');
  } finally {
    f.cleanup();
  }
});


test('跨仓库出处归一化：source 相对源仓库根，不写成跨仓相对路径；历史前缀可安全解析', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-source-relative-'));
  try {
    const sourceRepo = path.join(tmp, 'source-repo');
    const pkg = path.join(sourceRepo, 'platform', 'public', 'demo');
    const project = path.join(tmp, 'products', 'demo-product');
    fs.mkdirSync(path.join(sourceRepo, '.git'), { recursive: true });
    fs.mkdirSync(pkg, { recursive: true });
    fs.mkdirSync(project, { recursive: true });
    assert.equal(toSourceRelative(pkg, project), 'platform/public/demo');
    // sourceRoot 显式给定时，仍兼容旧版带仓目录名前缀的出处。
    assert.equal(resolveSourcePath('source-repo/platform/public/demo', project, sourceRepo), pkg);
    assert.equal(resolveSourcePath('platform/public/demo', project, sourceRepo), pkg);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
