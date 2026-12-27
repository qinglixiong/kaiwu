import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  activeWorkspacePath,
  filterByAge,
  isAllowedTarget,
  isTmpResidueName,
  removeEntries,
  scanWorkspaces,
  type CleanupRoots,
} from '../cleanup-workspaces.ts';

const script = fileURLToPath(new URL('../cleanup-workspaces.ts', import.meta.url));

function fixture(): { base: string; roots: CleanupRoots } {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-cleanup-test-'));
  const cacheRoot = path.join(base, 'cache');
  const tmpRoot = path.join(base, 'tmp');
  fs.mkdirSync(cacheRoot, { recursive: true });
  fs.mkdirSync(tmpRoot, { recursive: true });
  return { base, roots: { cacheRoot, tmpRoots: [tmpRoot] } };
}

test('临时目录条目只匹配 Kaiwu 会话残留名称', () => {
  for (const name of ['kaiwu', 'kaiwu-run', 'kaiwu_old', 'kaiwu.log', 't6-kaiwu-check.log']) {
    assert.equal(isTmpResidueName(name), true, name);
  }
  for (const name of ['kaiwuX', 'not-kaiwu', 't6-check.log', 'tmpdir', 'my-kaiwu']) {
    assert.equal(isTmpResidueName(name), false, name);
  }
});

test('只读盘点缓存根与临时根的直接子项，跳过符号链接和无关文件', () => {
  const f = fixture();
  try {
    fs.mkdirSync(path.join(f.roots.cacheRoot, 'task-a'));
    fs.writeFileSync(path.join(f.roots.cacheRoot, '.DS_Store'), 'x');
    fs.mkdirSync(path.join(f.roots.tmpRoots[0]!, 'kaiwu-task'));
    fs.writeFileSync(path.join(f.roots.tmpRoots[0]!, 'kaiwu-task', 'a.txt'), 'x');
    fs.mkdirSync(path.join(f.roots.tmpRoots[0]!, 'other-tool'));
    fs.writeFileSync(path.join(f.roots.tmpRoots[0]!, 'kaiwu.log'), 'x');
    const outside = path.join(f.base, 'outside');
    fs.mkdirSync(outside);
    fs.symlinkSync(outside, path.join(f.roots.tmpRoots[0]!, 'kaiwu-link'), 'dir');

    const entries = scanWorkspaces(f.roots);
    const cacheRoot = fs.realpathSync(f.roots.cacheRoot);
    const tmpRoot = fs.realpathSync(f.roots.tmpRoots[0]!);
    assert.deepEqual(entries.map((entry) => entry.path).sort(), [
      path.join(cacheRoot, 'task-a'),
      path.join(tmpRoot, 'kaiwu-task'),
      path.join(tmpRoot, 'kaiwu.log'),
    ].sort());
  } finally {
    fs.rmSync(f.base, { recursive: true, force: true });
  }
});

test('当前会话工作区可识别，供 --apply-all 跳过自身', () => {
  const f = fixture();
  try {
    const nested = path.join(f.roots.cacheRoot, 'task-a', 'platform');
    fs.mkdirSync(nested, { recursive: true });
    assert.equal(activeWorkspacePath(nested, f.roots), fs.realpathSync(path.join(f.roots.cacheRoot, 'task-a')));
    assert.equal(activeWorkspacePath(f.base, f.roots), null);
  } finally {
    fs.rmSync(f.base, { recursive: true, force: true });
  }
});

test('按修改时间过滤候选', () => {
  const f = fixture();
  try {
    fs.mkdirSync(path.join(f.roots.cacheRoot, 'old-task'));
    fs.mkdirSync(path.join(f.roots.cacheRoot, 'new-task'));
    const oldTime = new Date(Date.now() - 48 * 3600 * 1000);
    fs.utimesSync(path.join(f.roots.cacheRoot, 'old-task'), oldTime, oldTime);
    const entries = scanWorkspaces(f.roots);
    const old = filterByAge(entries, 24);
    assert.deepEqual(old.map((entry) => entry.name), ['old-task']);
    assert.equal(filterByAge(entries, 0).length, 2);
  } finally {
    fs.rmSync(f.base, { recursive: true, force: true });
  }
});

test('删除只允许直接子项，拒绝越界、嵌套路径和符号链接', () => {
  const f = fixture();
  try {
    const cacheTarget = path.join(f.roots.cacheRoot, 'task-a');
    const cacheSibling = path.join(f.roots.cacheRoot, 'task-b');
    const tmpTarget = path.join(f.roots.tmpRoots[0]!, 'kaiwu-tmp');
    const tmpNormal = path.join(f.roots.tmpRoots[0]!, 'other');
    fs.mkdirSync(path.join(cacheTarget, 'nested'), { recursive: true });
    fs.mkdirSync(cacheSibling);
    fs.mkdirSync(tmpTarget);
    fs.mkdirSync(tmpNormal);
    const outside = path.join(f.base, 'outside');
    fs.mkdirSync(outside);
    fs.symlinkSync(outside, path.join(f.roots.cacheRoot, 'link'));

    assert.equal(isAllowedTarget(cacheTarget, f.roots), true);
    assert.equal(isAllowedTarget(tmpTarget, f.roots), true);
    assert.equal(isAllowedTarget(outside, f.roots), false);
    assert.equal(isAllowedTarget(path.join(cacheTarget, 'nested'), f.roots), false);
    assert.equal(isAllowedTarget(tmpNormal, f.roots), false);
    assert.equal(isAllowedTarget(path.join(f.roots.cacheRoot, 'link'), f.roots), false);

    const result = removeEntries([
      cacheTarget,
      tmpTarget,
      outside,
      path.join(cacheTarget, 'nested'),
      tmpNormal,
    ], f.roots);
    assert.deepEqual(result.removed, [cacheTarget, tmpTarget]);
    assert.equal(result.errors.length, 3);
    assert.equal(fs.existsSync(cacheTarget), false);
    assert.equal(fs.existsSync(cacheSibling), true);
    assert.equal(fs.existsSync(tmpTarget), false);
    assert.equal(fs.existsSync(tmpNormal), true);
    assert.equal(fs.existsSync(outside), true);
  } finally {
    fs.rmSync(f.base, { recursive: true, force: true });
  }
});

test('CLI 无参数只读盘点且非法参数以非零退出', () => {
  const list = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.equal(list.status, 0, list.stderr);
  assert.match(list.stdout, /共 \d+ 项|未发现 Kaiwu 工作区残留/);
  const bad = spawnSync(process.execPath, [script, '--apply'], { encoding: 'utf8' });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /--apply 需要至少一个/);
  const badOpt = spawnSync(process.execPath, [script, '--unknown'], { encoding: 'utf8' });
  assert.equal(badOpt.status, 2);
  assert.match(badOpt.stderr, /未知参数/);
});