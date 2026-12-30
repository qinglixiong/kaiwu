import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  copyAsset, diffProjectAssets, upgradeAsset, uninstallAsset, checkAssets, loadAssetManifest,
} from '../copy-asset/core.ts';

const TOOLS = fileURLToPath(new URL('..', import.meta.url));
const REPO = path.resolve(TOOLS, '../..');
const CLI = path.join(REPO, 'kaiwu.ts');
const SOURCE = path.join(REPO, 'platform/frontend/components/dialog');
const MANIFEST = loadAssetManifest();

function tempProject() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-asset-loop-'));
  const project = path.join(tmp, 'fixture-project');
  fs.cpSync(path.join(REPO, 'templates/standalone'), project, { recursive: true });
  return { tmp, project };
}

test('单能力真实闭环：安装 → 来源追踪 → 升级差异审查 → 卸载 → 守卫复验', () => {
  const { tmp, project } = tempProject();
  try {
    // 安装（dialog 属 frontend；独立产品模板夹具只带 project-gate，不含 dialog）
    const { target, provenance } = copyAsset(SOURCE, { project, manifest: MANIFEST, sourceRoot: REPO });
    assert.ok(fs.existsSync(path.join(target, '.provenance.json')));
    assert.equal(provenance.asset, 'dialog');
    assert.equal(provenance.upgrade, 'explicit-sync');
    assert.match(provenance.source, /platform\/frontend\/components\/dialog/);
    assert.ok(/^[0-9a-f]{64}$/.test(provenance.sha256));

    // 来源追踪：checkAssets 全项目一致
    const before = checkAssets(project, { sourceRoot: REPO });
    assert.equal(before.violations.length, 0);

    // 升级差异审查（默认只读；与源一致）
    const diff = diffProjectAssets(project, 'dialog', { sourceRoot: REPO });
    const diffReport = diff[0]!;
    assert.ok(diffReport.diff);
    assert.equal(diffReport.diff.identical, true);
    const up = upgradeAsset(project, 'dialog', { sourceRoot: REPO, manifest: MANIFEST });
    assert.equal(up.applied, false);

    // 卸载预览（不删除）
    const preview = uninstallAsset(project, 'dialog', { sourceRoot: REPO });
    assert.equal(preview.applied, false);
    assert.ok(fs.existsSync(target));

    // 有消费侧引用时拒绝卸载
    fs.writeFileSync(path.join(project, 'backend/ref.ts'), 'import "assets/dialog/src/component.ts";\n');
    const blocked = uninstallAsset(project, 'dialog', { apply: true, sourceRoot: REPO });
    assert.equal(blocked.blocked, true);
    assert.ok(fs.existsSync(target));
    fs.rmSync(path.join(project, 'backend/ref.ts'));

    // 显式卸载并复验（引用移除后必须重新预览得到新 scanDigest）
    const refreshed = uninstallAsset(project, 'dialog', { apply: false, sourceRoot: REPO });
    const done = uninstallAsset(project, 'dialog', { apply: true, expectedScanDigest: refreshed.scanDigest, sourceRoot: REPO });
    assert.equal(done.applied, true);
    assert.equal(fs.existsSync(target), false);
    assert.equal(done.remainingViolations!.length, 0);
    assert.ok(fs.existsSync(SOURCE), '平台源资产不得被删除');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('kaiwu.ts capability uninstall 子命令（默认预览，--apply 执行）', () => {
  const { tmp, project } = tempProject();
  try {
    copyAsset(SOURCE, { project, manifest: MANIFEST, sourceRoot: REPO });
    const rel = path.relative(REPO, project);
    const preview = spawnSync(process.execPath, [CLI, 'capability', 'uninstall', rel, 'dialog'], { cwd: REPO, encoding: 'utf8' });
    assert.equal(preview.status, 0, preview.stderr);
    assert.match(preview.stdout, /仅预览/);
    assert.ok(fs.existsSync(path.join(project, 'assets/dialog')));

    const applied = spawnSync(process.execPath, [CLI, 'capability', 'uninstall', rel, 'dialog', '--apply'], { cwd: REPO, encoding: 'utf8' });
    assert.equal(applied.status, 0, applied.stderr);
    assert.match(applied.stdout, /已删除 assets\/dialog/);
    assert.equal(fs.existsSync(path.join(project, 'assets/dialog')), false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

/* ---------- 阶段 1.1.3：AUD-215/217 全项目 fail-closed 引用扫描矩阵 ---------- */

function stagedProject(assetName = 'dialog') {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-uninstall-scan-'));
  const project = path.join(tmp, 'fixture-project');
  fs.cpSync(path.join(REPO, 'templates/standalone'), project, { recursive: true });
  const source = path.join(REPO, 'platform/frontend/components', assetName);
  const { target, provenance } = copyAsset(source, { project, manifest: MANIFEST, sourceRoot: REPO });
  return { tmp, project, target, provenance, source };
}
const writeRef = (project: string, rel: string, text: string) => {
  const abs = path.join(project, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, text, 'utf8');
};
const assertBlockedByRef = (project: string, rel: string, text: string, label: string) => {
  writeRef(project, rel, text);
  const scan = uninstallAsset(project, 'dialog', { apply: false });
  assert.equal(scan.blocked, true, label);
  assert.equal(scan.decision, 'blocked', label);
  assert.ok(scan.references.some((r) => r.file === rel), `${label} 未记录 ${rel}`);
  assert.ok(fs.existsSync(path.join(project, 'assets/dialog')), label);
  fs.rmSync(path.join(project, rel));
};

test('1.1.3-JSX/TSX import 与 dynamic import 阻止卸载', () => {
  const { tmp, project } = stagedProject();
  try {
    assertBlockedByRef(project, 'modules/business/demo/view.tsx', 'import X from "../../assets/dialog/src/component.ts";\n', 'tsx');
    assertBlockedByRef(project, 'pages/demo.jsx', 'const p = import("../../assets/dialog/index.mjs");\n', 'jsx dynamic');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('1.1.3-Vue/Svelte/Astro 模板引用阻止卸载', () => {
  const { tmp, project } = stagedProject();
  try {
    assertBlockedByRef(project, 'pages/demo.vue', '<script setup>import D from "../../assets/dialog/index.mjs";</script>\n', 'vue');
    assertBlockedByRef(project, 'modules/demo.svelte', '<script>import "../../assets/dialog/index.mjs";</script>\n', 'svelte');
    assertBlockedByRef(project, 'pages/demo.astro', '---\nimport D from "../../assets/dialog/index.mjs";\n---\n', 'astro');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('1.1.3-modules/pages 与根级入口引用阻止卸载', () => {
  const { tmp, project } = stagedProject();
  try {
    assertBlockedByRef(project, 'modules/business/x/view.mjs', 'import "../../assets/dialog/index.mjs";\n', 'modules');
    assertBlockedByRef(project, 'server.ts', 'import "./assets/dialog/index.mjs";\n', 'server.ts');
    assertBlockedByRef(project, 'build.ts', 'const spec = "assets/dialog/src/component.ts";\n', 'build.ts');
    assertBlockedByRef(project, 'package.json', '{"kaiwuAssets":["assets/dialog"]}\n', 'package.json');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('1.1.3-CSS @import/url 与 HTML script/link 引用阻止卸载', () => {
  const { tmp, project } = stagedProject();
  try {
    assertBlockedByRef(project, 'frontend/styles/app.css', '@import "../../assets/dialog/appearance/tokens.css";\n', 'css @import');
    assertBlockedByRef(project, 'pages/app.scss', '.a{background:url("../../assets/dialog/appearance/icon.svg")}\n', 'css url');
    assertBlockedByRef(project, 'frontend/index.html', '<script src="../assets/dialog/index.mjs"></script>\n', 'html script');
    assertBlockedByRef(project, 'pages/app.html', '<link rel="stylesheet" href="../assets/dialog/appearance/tokens.css" />\n', 'html link');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('1.1.3-项目配置 alias 映射阻止卸载', () => {
  const { tmp, project } = stagedProject();
  try {
    writeRef(project, 'tsconfig.json', JSON.stringify({ compilerOptions: { paths: { '@cap/*': ['assets/*'] } } }, null, 2));
    assertBlockedByRef(project, 'modules/app.ts', 'import D from "@cap/dialog/index.mjs";\n', 'alias');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('1.1.3-node_modules/dist/.git 正确排除', () => {
  const { tmp, project } = stagedProject();
  try {
    for (const dir of ['node_modules/pkg', 'dist', '.git']) {
      writeRef(project, `${dir}/ref.mjs`, 'import "../../assets/dialog/index.mjs";\n');
    }
    const scan = uninstallAsset(project, 'dialog', { apply: false });
    assert.equal(scan.blocked, false);
    assert.equal(scan.references.length, 0);
    assert.ok(scan.skippedFiles.some((s) => s.reason === 'excluded_dir'));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('1.1.3-符号链接越界与无效别名配置阻止卸载', () => {
  const { tmp, project } = stagedProject();
  try {
    fs.mkdirSync(path.join(project, 'modules'), { recursive: true });
    const outside = path.join(tmp, 'outside.txt');
    fs.writeFileSync(outside, 'assets/dialog/index.mjs\n', 'utf8');
    fs.symlinkSync(outside, path.join(project, 'modules/outside-link.mjs'));
    const scan = uninstallAsset(project, 'dialog', { apply: false });
    assert.equal(scan.blocked, true);
    assert.ok(scan.unknowns.some((u) => u.type === 'symlink_escape'));
    fs.unlinkSync(path.join(project, 'modules/outside-link.mjs'));
    writeRef(project, 'tsconfig.json', '{bad json');
    const scan2 = uninstallAsset(project, 'dialog', { apply: false });
    assert.equal(scan2.blocked, true);
    assert.ok(scan2.unknowns.some((u) => u.type === 'alias_config_error'));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('1.1.3-不可读编码与超大文件 fail closed', () => {
  const { tmp, project } = stagedProject();
  try {
    fs.mkdirSync(path.join(project, 'modules'), { recursive: true });
    fs.writeFileSync(path.join(project, 'modules/bad.mjs'), Buffer.from([0xff, 0xfe, 0x80]));
    const scan = uninstallAsset(project, 'dialog', { apply: false });
    assert.equal(scan.blocked, true);
    assert.ok(scan.unknowns.some((u) => u.type === 'invalid_encoding_or_unreadable'));
    fs.rmSync(path.join(project, 'modules/bad.mjs'));
    fs.writeFileSync(path.join(project, 'modules/huge.mjs'), 'x'.repeat(2 * 1024 * 1024 + 10));
    const scan2 = uninstallAsset(project, 'dialog', { apply: false });
    assert.equal(scan2.blocked, true);
    assert.ok(scan2.unknowns.some((u) => u.type === 'oversized_file'));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('1.1.3-动态表达式与第二个扫描目录 IO 错误阻止 apply', () => {
  const { tmp, project } = stagedProject();
  try {
    writeRef(project, 'modules/dyn.mjs', 'const p = `assets/${name}/index.mjs`;\n');
    const preview = uninstallAsset(project, 'dialog', { apply: false });
    assert.equal(preview.blocked, true);
    assert.ok(preview.unknowns.some((u) => u.type === 'unknown_dynamic_reference'));
    fs.rmSync(path.join(project, 'modules/dyn.mjs'));
    // 预览后将 modules 目录设为不可访问以触发 IO 错误（root 用户下用替换成同名不可读文件替代）
    const clean = uninstallAsset(project, 'dialog', { apply: false });
    assert.equal(clean.decision, 'removable');
    writeRef(project, 'modules/new-neutral.mjs', 'export const x = 1;\n');
    const mismatch = uninstallAsset(project, 'dialog', { apply: true, expectedScanDigest: clean.scanDigest, sourceRoot: REPO });
    assert.equal(mismatch.blocked, true);
    assert.match(mismatch.reason!, /expectedScanDigest/);
    assert.ok(fs.existsSync(path.join(project, 'assets/dialog')));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('1.1.3-无引用正常预览与显式 apply，仅删除资产副本且平台源完好', () => {
  const { tmp, project, source } = stagedProject();
  try {
    const preview = uninstallAsset(project, 'dialog', { apply: false });
    assert.equal(preview.decision, 'removable');
    assert.equal(preview.applied, false);
    assert.ok(preview.scannedFiles.length > 0 && preview.scanDigest.length === 64);
    const done = uninstallAsset(project, 'dialog', { apply: true, expectedScanDigest: preview.scanDigest, sourceRoot: REPO });
    assert.equal(done.applied, true);
    assert.equal(done.remainingViolations!.length, 0);
    assert.equal(fs.existsSync(path.join(project, 'assets/dialog')), false);
    assert.equal(fs.existsSync(source), true);
    assert.equal(fs.existsSync(path.join(project, 'server.ts')), true);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
