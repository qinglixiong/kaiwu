import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  copyAsset, diffProjectAssets, upgradeAsset, uninstallAsset, checkAssets, loadAssetManifest,
} from '../copy-asset.mjs';

const TOOLS = fileURLToPath(new URL('..', import.meta.url));
const REPO = path.resolve(TOOLS, '../..');
const CLI = path.join(REPO, 'kaiwu.mjs');
const SOURCE = path.join(REPO, 'platform/frontend/components/dialog');
const MANIFEST = loadAssetManifest();

function tempProject() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-asset-loop-'));
  const project = path.join(tmp, 'admin-demo');
  fs.cpSync(path.join(REPO, 'projects/admin-demo'), project, { recursive: true });
  return { tmp, project };
}

test('单能力真实闭环：安装 → 来源追踪 → 升级差异审查 → 卸载 → 守卫复验', () => {
  const { tmp, project } = tempProject();
  try {
    // 安装（dialog 属 frontend，admin-demo 既有 2 个资产，不含 dialog）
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
    assert.equal(diff[0].diff.identical, true);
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

    // 显式卸载并复验
    const done = uninstallAsset(project, 'dialog', { apply: true, sourceRoot: REPO });
    assert.equal(done.applied, true);
    assert.equal(fs.existsSync(target), false);
    assert.equal(done.remainingViolations.length, 0);
    assert.ok(fs.existsSync(SOURCE), '平台源资产不得被删除');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('kaiwu.mjs capability uninstall 子命令（默认预览，--apply 执行）', () => {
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
