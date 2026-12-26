import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { failure } from './errors.ts';

export interface GitCommandResult {
  readonly available: boolean;
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

function runGit(args: readonly string[], cwd: string): GitCommandResult {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
  const unavailable = typeof result.error === 'object' && result.error !== null
    && 'code' in result.error && (result.error as { code?: unknown }).code === 'ENOENT';
  return {
    available: !unavailable,
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

/** Real path of the worktree that owns `dir`, or null when `dir` is not inside a Git worktree. */
export function gitTopLevel(dir: string): string | null {
  if (!fs.existsSync(dir)) return null;
  const result = runGit(['rev-parse', '--show-toplevel'], dir);
  if (!result.available || result.status !== 0) return null;
  const top = result.stdout.trim();
  if (!top) return null;
  try {
    return fs.realpathSync(top);
  } catch {
    return path.resolve(top);
  }
}

export function gitAvailable(): boolean {
  const result = spawnSync('git', ['--version'], { encoding: 'utf8' });
  return result.status === 0;
}

export function gitInit(dir: string): void {
  const result = spawnSync('git', ['init', '-b', 'main'], { cwd: dir, encoding: 'utf8' });
  const unavailable = typeof result.error === 'object' && result.error !== null
    && 'code' in result.error && (result.error as { code?: unknown }).code === 'ENOENT';
  if (unavailable) throw failure('GIT_UNAVAILABLE', '找不到 git 可执行文件，无法初始化独立仓库');
  if (result.status !== 0) {
    throw failure('GIT_INIT_FAILED', 'git init 失败：' + (result.stderr || result.stdout || 'unknown error').trim());
  }
}

/** Verify that an existing `.git` entry makes `dir` the worktree root, not a nested path in a parent repo. */
export function verifyGitRoot(dir: string): void {
  const top = gitTopLevel(dir);
  let realDir: string;
  try {
    realDir = fs.realpathSync(dir);
  } catch {
    realDir = path.resolve(dir);
  }
  if (top !== realDir) {
    throw failure('GIT_REPOSITORY_INVALID', `目录中已有 .git，但它不是独立的 Git 仓库根：${dir}`, { gitTopLevel: top });
  }
}
