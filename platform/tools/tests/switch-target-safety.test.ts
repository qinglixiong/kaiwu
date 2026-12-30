import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { applyTargetSwitch } from '../switch-target.ts';
import { TargetSwitchError } from '../../model/registry/switch.ts';
import type { TargetConfig } from '../../public/contracts/model-system/src/index.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const CFG_A: TargetConfig = { schema: 'kaiwu.target-config/1', framework: 'react', renderMode: 'ssr', storage: 'file-store', host: 'node-http' };
const CFG_B: TargetConfig = { schema: 'kaiwu.target-config/1', framework: 'vue', renderMode: 'static', storage: 'sqlite-store', host: 'static-export', deployTarget: 'cloudflare' };

function tmpProject(prefix: string): string {
  return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
}

function snapshotDir(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string): void => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      const rel = path.relative(dir, p);
      if (e.isSymbolicLink()) out[rel] = `symlink:${fs.readlinkSync(p)}`;
      else if (e.isDirectory()) walk(p);
      else if (e.isFile()) out[rel] = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
    }
  };
  walk(dir);
  return out;
}

test('事务回滚：提交第 2 个受控文件替换后模拟崩溃抛错，所有受控文件、manifest 与目录快照字节级还原，无临时文件残留', () => {
  const dir = tmpProject('kaiwu-rollback-test-');
  try {
    fs.mkdirSync(path.join(dir, 'src/business'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src/business/order.ts'), 'export const order = 1;\n');
    applyTargetSwitch({ projectDir: dir, repoRoot: REPO_ROOT, targetConfig: CFG_A });
    const before = snapshotDir(dir);

    assert.throws(
      () => applyTargetSwitch({ projectDir: dir, repoRoot: REPO_ROOT, targetConfig: CFG_B, testOnlyFailAfterCommitStep: 2 }),
      /Simulated target switch commit failure after step 2/,
    );
    assert.deepEqual(snapshotDir(dir), before, '中途失败后整目录（含 manifest 与业务文件）逐字节回到切换前');
    assert.equal(Object.keys(snapshotDir(dir)).some((k) => k.includes('.tmp')), false, '无残留 staging/rollback 临时文件');

    // 回滚后不带注入正常切换仍可成功（锁已释放）
    applyTargetSwitch({ projectDir: dir, repoRoot: REPO_ROOT, targetConfig: CFG_B });
    assert.ok(fs.readFileSync(path.join(dir, '.kaiwu/generated/target.ts'), 'utf8').includes('vue'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('并发锁：活进程持锁时拒绝并发切换（CONCURRENT_SWITCH_IN_PROGRESS 且零写入）；死进程残留锁可安全接管并清理', () => {
  const dir = tmpProject('kaiwu-lock-test-');
  try {
    applyTargetSwitch({ projectDir: dir, repoRoot: REPO_ROOT, targetConfig: CFG_A });
    fs.mkdirSync(path.join(dir, '.kaiwu'), { recursive: true });
    const lockAbs = path.join(dir, '.kaiwu/switch.lock');
    fs.writeFileSync(lockAbs, JSON.stringify({ pid: process.pid, token: 'other-live-process', startedAt: new Date().toISOString() }));
    const withLiveLock = snapshotDir(dir);
    assert.throws(
      () => applyTargetSwitch({ projectDir: dir, repoRoot: REPO_ROOT, targetConfig: CFG_B }),
      (err: unknown) => err instanceof TargetSwitchError && err.code === 'CONCURRENT_SWITCH_IN_PROGRESS',
    );
    assert.deepEqual(snapshotDir(dir), withLiveLock, '并发拒绝零写入且不删除他人锁');
    fs.unlinkSync(lockAbs);

    // 起一个立即退出的真实子进程拿一个确定已死亡的 PID 构造残留锁
    const deadChild = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' });
    const deadPid = Number(deadChild.stdout.trim());
    assert.ok(Number.isInteger(deadPid) && deadPid > 0);
    fs.writeFileSync(lockAbs, JSON.stringify({ pid: deadPid, token: 'dead-holder', startedAt: new Date().toISOString() }));
    const res = applyTargetSwitch({ projectDir: dir, repoRoot: REPO_ROOT, targetConfig: CFG_B });
    assert.equal(res.ok, true);
    assert.equal(fs.existsSync(lockAbs), false, '完成后锁文件已释放删除');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('manifest 格式严格校验：sha256 非 64 位十六进制或 targetConfig 不合法时抛 MANIFEST_INVALID 且零写入', () => {
  const dir = tmpProject('kaiwu-manifest-fmt-');
  try {
    applyTargetSwitch({ projectDir: dir, repoRoot: REPO_ROOT, targetConfig: CFG_A });
    const manifestAbs = path.join(dir, '.kaiwu/model-controlled-manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestAbs, 'utf8')) as { files: { sha256: string }[] };
    manifest.files[0]!.sha256 = 'not-a-sha256';
    fs.writeFileSync(manifestAbs, JSON.stringify(manifest));
    const before = snapshotDir(dir);
    assert.throws(
      () => applyTargetSwitch({ projectDir: dir, repoRoot: REPO_ROOT, targetConfig: CFG_B }),
      (err: unknown) => err instanceof TargetSwitchError && err.code === 'MANIFEST_INVALID',
    );
    assert.deepEqual(snapshotDir(dir), before);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
