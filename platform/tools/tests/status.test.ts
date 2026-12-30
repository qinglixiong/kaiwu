import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { STATUS_SCHEMA, buildStatus, renderText, REPO_ROOT } from '../status.ts';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

/** 在临时目录建一个最小 Git 仓库，避免依赖用户全局 git 配置 */
function initRepo(dir: string): void {
  const run = (args: string[]): void => {
    const result = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
    assert.equal(result.status, 0, `git ${args.join(' ')} 失败：${result.stderr}`);
  };
  run(['init', '-q', '-b', 'master']);
  run(['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'init']);
}

test('status：非 Git 目录给出明确警告，不抛错', () => {
  const dir = makeTempDir('kaiwu-status-nogit-');
  const view = buildStatus(dir);
  assert.equal(view.schema, STATUS_SCHEMA);
  assert.equal(view.head, null);
  assert.ok(view.warnings.some((warning) => warning.includes('不是 Git 仓库')));
  assert.ok(renderText(view).includes('Kaiwu 现场状态'));
});

test('status：真实仓库可读出 HEAD、最近提交与登记表基线', () => {
  const view = buildStatus(REPO_ROOT);
  assert.equal(view.schema, STATUS_SCHEMA);
  assert.ok(view.head, '应能读到 HEAD');
  assert.ok(view.recentCommits.length >= 1, '应能读到最近提交');
  assert.ok(view.recentCommits[0]!.sha.length > 0);
  assert.ok(view.registryBaseline, '应能读到登记表基线');
  assert.ok(Array.isArray(view.notes) && view.notes.length >= 1);
});

test('status：脏工作区与未跟踪文件分别计数，未合并分支被识别', () => {
  const dir = makeTempDir('kaiwu-status-dirty-');
  initRepo(dir);
  // 已跟踪文件改动
  fs.writeFileSync(path.join(dir, 'tracked.txt'), 'a');
  const addResult = spawnSync('git', ['-C', dir, 'add', 'tracked.txt'], { encoding: 'utf8' });
  assert.equal(addResult.status, 0);
  const commitResult = spawnSync(
    'git',
    ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'add tracked'],
    { encoding: 'utf8' },
  );
  assert.equal(commitResult.status, 0);
  fs.writeFileSync(path.join(dir, 'tracked.txt'), 'b');
  fs.writeFileSync(path.join(dir, 'untracked.txt'), 'x');

  const view = buildStatus(dir);
  assert.equal(view.dirty.tracked, 1, `已跟踪改动应为 1，实际 ${view.dirty.tracked}`);
  assert.equal(view.dirty.untracked, 1, `未跟踪文件应为 1，实际 ${view.dirty.untracked}`);
  assert.ok(view.dirty.files.includes('tracked.txt'));
  assert.ok(view.dirty.files.includes('untracked.txt'));
  assert.ok(view.warnings.some((warning) => warning.includes('工作区不干净')));
  // 没有 main 分支时应明确提示
  assert.equal(view.relationToMain, 'no-main');
  assert.ok(view.warnings.some((warning) => warning.includes('没有 main 分支')));
});
