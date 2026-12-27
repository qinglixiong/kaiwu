#!/usr/bin/env node
/**
 * Kaiwu 本地工作区残留清理：只读盘点当前用户的 Kaiwu 缓存目录与系统临时目录；
 * 只有显式 `--apply` / `--apply-all` 才删除，允许根目录固定，不接受任意路径。
 *
 * 用法：
 *   node platform/tools/cleanup-workspaces.ts                    只读盘点
 *   node platform/tools/cleanup-workspaces.ts --older-than=24    只显示超过 24 小时的条目
 *   node platform/tools/cleanup-workspaces.ts --apply <名称|绝对路径> [...]
 *   node platform/tools/cleanup-workspaces.ts --apply-all [--older-than=24]
 *
 * 规则：
 * - 缓存根：macOS `~/Library/Caches/kaiwu-run`，Linux `${XDG_CACHE_HOME:-~/.cache}/kaiwu-run`，
 *   Windows `%LOCALAPPDATA%/kaiwu-run`；
 * - 临时目录只处理名称符合 Kaiwu 会话残留模式的直接子项（`kaiwu` / `kaiwu-*` / `kaiwu_*` / `kaiwu.*` / `t6-kaiwu*`）；
 * - 不扫描桌面与仓库目录；不跟随符号链接；`--apply-all` 默认只清理超过 24 小时的条目。
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface CleanupRoots {
  cacheRoot: string;
  tmpRoots: string[];
}

export interface WorkspaceEntry {
  path: string;
  name: string;
  root: string;
  kind: 'cache' | 'tmp';
  isGit: boolean;
  branch?: string;
  dirty?: boolean;
  mtimeMs: number;
}

const TMP_RESIDUE_RE = /^(?:kaiwu(?:$|[-_.])|t6-kaiwu(?:$|[-_.]))/i;

export function isTmpResidueName(name: string): boolean {
  return TMP_RESIDUE_RE.test(name);
}

export function defaultRoots(): CleanupRoots {
  const home = os.homedir();
  let cacheBase: string;
  if (process.platform === 'darwin') cacheBase = path.join(home, 'Library', 'Caches');
  else if (process.platform === 'win32') cacheBase = process.env.LOCALAPPDATA ?? path.join(home, 'AppData', 'Local');
  else cacheBase = process.env.XDG_CACHE_HOME ?? path.join(home, '.cache');
  const cacheRoot = path.join(cacheBase, 'kaiwu-run');
  const tmpCandidates = [os.tmpdir(), '/tmp', '/private/tmp'];
  const tmpRoots: string[] = [];
  for (const candidate of tmpCandidates) {
    if (!fs.existsSync(candidate)) continue;
    try {
      const real = fs.realpathSync(candidate);
      if (!tmpRoots.includes(real)) tmpRoots.push(real);
    } catch {
      // 不可读的临时目录不影响其它根
    }
  }
  return { cacheRoot, tmpRoots };
}

function safeLstat(target: string): fs.Stats | null {
  try {
    return fs.lstatSync(target);
  } catch {
    return null;
  }
}

function gitState(dir: string): { isGit: boolean; branch?: string; dirty?: boolean } {
  if (!fs.existsSync(path.join(dir, '.git'))) return { isGit: false };
  const branchResult = spawnSync('git', ['-C', dir, 'rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8' });
  const statusResult = spawnSync('git', ['-C', dir, 'status', '--porcelain'], { encoding: 'utf8' });
  if (branchResult.status !== 0 || statusResult.status !== 0) return { isGit: false };
  return {
    isGit: true,
    branch: (branchResult.stdout || '').trim(),
    dirty: (statusResult.stdout || '').trim().length > 0,
  };
}

function realOrResolve(target: string): string {
  try {
    return fs.realpathSync(target);
  } catch {
    return path.resolve(target);
  }
}

function makeEntry(abs: string, root: string, kind: 'cache' | 'tmp', stat: fs.Stats): WorkspaceEntry {
  // 临时目录可能包含上千个测试夹具，只做存在性判断；缓存工作区才读取完整 git 状态。
  const git = kind === 'cache' ? gitState(abs) : { isGit: fs.existsSync(path.join(abs, '.git')) };
  return {
    path: abs,
    name: path.basename(abs),
    root,
    kind,
    ...git,
    mtimeMs: stat.mtimeMs,
  };
}

export function scanWorkspaces(roots: CleanupRoots): WorkspaceEntry[] {
  const entries: WorkspaceEntry[] = [];

  const cacheAbs = realOrResolve(roots.cacheRoot);
  const cacheStat = safeLstat(cacheAbs);
  if (cacheStat && cacheStat.isDirectory() && !cacheStat.isSymbolicLink()) {
    for (const dirent of fs.readdirSync(cacheAbs, { withFileTypes: true })) {
      if (dirent.name === '.DS_Store' || dirent.isSymbolicLink()) continue;
      const abs = path.join(cacheAbs, dirent.name);
      const stat = safeLstat(abs);
      if (!stat || stat.isSymbolicLink()) continue;
      entries.push(makeEntry(abs, cacheAbs, 'cache', stat));
    }
  }

  for (const root of roots.tmpRoots) {
    const tmpAbs = realOrResolve(root);
    const tmpStat = safeLstat(tmpAbs);
    if (!tmpStat || !tmpStat.isDirectory() || tmpStat.isSymbolicLink()) continue;
    for (const dirent of fs.readdirSync(tmpAbs, { withFileTypes: true })) {
      if (!isTmpResidueName(dirent.name) || dirent.isSymbolicLink()) continue;
      const abs = path.join(tmpAbs, dirent.name);
      const stat = safeLstat(abs);
      if (!stat || stat.isSymbolicLink()) continue;
      entries.push(makeEntry(abs, tmpAbs, 'tmp', stat));
    }
  }

  return entries.sort((a, b) => a.path.localeCompare(b.path));
}

/** 当前进程所在的工作区（缓存或临时根的直接子项）；--apply-all 不批量删除当前会话工作区。 */
export function activeWorkspacePath(cwd: string, roots: CleanupRoots): string | null {
  let realCwd: string;
  try {
    realCwd = fs.realpathSync(cwd);
  } catch {
    return null;
  }
  const candidates: Array<{ root: string; cache: boolean }> = [{ root: roots.cacheRoot, cache: true }, ...roots.tmpRoots.map((root) => ({ root, cache: false }))];
  for (const candidate of candidates) {
    let realRoot: string;
    try {
      realRoot = fs.realpathSync(candidate.root);
    } catch {
      continue;
    }
    const rel = path.relative(realRoot, realCwd);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) continue;
    const first = rel.split(path.sep)[0];
    if (!first) continue;
    if (!candidate.cache && !isTmpResidueName(first)) continue;
    return path.join(realRoot, first);
  }
  return null;
}

export function filterByAge(entries: WorkspaceEntry[], olderHours: number, now: number = Date.now()): WorkspaceEntry[] {
  if (!(olderHours > 0)) return entries;
  const cutoff = now - olderHours * 3600 * 1000;
  return entries.filter((entry) => entry.mtimeMs <= cutoff);
}

export function isAllowedTarget(target: string, roots: CleanupRoots): boolean {
  const abs = path.resolve(target);
  const stat = safeLstat(abs);
  if (!stat || stat.isSymbolicLink()) return false;
  const parent = path.dirname(abs);
  let realParent: string;
  try {
    realParent = fs.realpathSync(parent);
  } catch {
    return false;
  }
  let realCache: string | null = null;
  try {
    realCache = fs.realpathSync(roots.cacheRoot);
  } catch {
    realCache = null;
  }
  if (realCache && realParent === realCache) {
    return path.basename(abs) !== '.DS_Store';
  }
  for (const root of roots.tmpRoots) {
    let realRoot: string;
    try {
      realRoot = fs.realpathSync(root);
    } catch {
      continue;
    }
    if (realParent === realRoot) return isTmpResidueName(path.basename(abs));
  }
  return false;
}

export function removeEntries(targets: string[], roots: CleanupRoots): { removed: string[]; errors: string[] } {
  const removed: string[] = [];
  const errors: string[] = [];
  for (const target of targets) {
    const abs = path.resolve(target);
    if (!isAllowedTarget(abs, roots)) {
      errors.push(`拒绝删除允许目录之外的路径：${abs}`);
      continue;
    }
    try {
      fs.rmSync(abs, { recursive: true, force: true });
      removed.push(abs);
    } catch (error) {
      errors.push(`删除失败：${abs}（${error instanceof Error ? error.message : String(error)}）`);
    }
  }
  return { removed, errors };
}

interface CliOptions {
  apply: boolean;
  applyAll: boolean;
  olderHours?: number;
  targets: string[];
}

function parseCli(argv: string[]): CliOptions {
  const options: CliOptions = { apply: false, applyAll: false, targets: [] };
  for (const arg of argv) {
    if (arg === '--apply') options.apply = true;
    else if (arg === '--apply-all') options.applyAll = true;
    else if (arg.startsWith('--older-than=')) {
      const value = Number(arg.slice('--older-than='.length));
      if (!Number.isFinite(value) || value < 0) throw new Error('--older-than 需要非负数（小时）');
      options.olderHours = value;
    } else if (arg.startsWith('--')) {
      throw new Error(`未知参数：${arg}`);
    } else {
      options.targets.push(arg);
    }
  }
  if (options.apply && options.applyAll) throw new Error('--apply 与 --apply-all 不能同时使用');
  if (options.apply && options.targets.length === 0) throw new Error('--apply 需要至少一个条目名称或绝对路径');
  if (!options.apply && !options.applyAll && options.targets.length > 0) throw new Error('删除条目必须显式传 --apply 或 --apply-all');
  if (options.applyAll && options.targets.length > 0) throw new Error('--apply-all 不接受位置参数');
  return options;
}

function resolveNamedTargets(entries: WorkspaceEntry[], names: string[]): string[] {
  const resolved: string[] = [];
  for (const token of names) {
    if (path.isAbsolute(token)) {
      resolved.push(token);
      continue;
    }
    const matches = entries.filter((entry) => entry.name === token);
    if (matches.length === 0) throw new Error(`未在允许目录找到条目：${token}`);
    if (matches.length > 1) throw new Error(`同名条目不止一个，请传绝对路径：${matches.map((m) => m.path).join('、')}`);
    const match = matches[0];
    if (!match) throw new Error(`未在允许目录找到条目：${token}`);
    resolved.push(match.path);
  }
  return resolved;
}

function formatTime(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function printEntries(entries: WorkspaceEntry[], active: string | null): void {
  if (entries.length === 0) {
    console.log('未发现 Kaiwu 工作区残留。');
    return;
  }
  for (const entry of entries) {
    const git = entry.isGit ? `git:${entry.branch ?? '?'} ${entry.dirty ? 'dirty' : 'clean'}` : 'dir';
    const activeTag = active && path.resolve(entry.path) === active ? ' [当前会话]' : '';
    console.log(`[${entry.kind}] ${entry.path}  (${git}, ${formatTime(entry.mtimeMs)})${activeTag}`);
  }
  console.log(`共 ${entries.length} 项（只读盘点；删除请用 --apply <名称|绝对路径> 或 --apply-all --older-than=24）`);
}

function main(argv: string[]): number {
  const options = parseCli(argv);
  const roots = defaultRoots();
  const all = scanWorkspaces(roots);
  const active = activeWorkspacePath(process.cwd(), roots);

  if (!options.apply && !options.applyAll) {
    const shown = filterByAge(all, options.olderHours ?? 0);
    console.log(`允许根：缓存 ${roots.cacheRoot}；临时 ${roots.tmpRoots.join('、') || '（无）'}`);
    printEntries(shown, active);
    return 0;
  }

  let targets: string[];
  if (options.apply) {
    targets = resolveNamedTargets(all, options.targets);
  } else {
    const olderHours = options.olderHours ?? 24;
    targets = filterByAge(all, olderHours).filter((entry) => entry.path !== active).map((entry) => entry.path);
  }
  if (targets.length === 0) {
    console.log('没有符合条件的待清理条目。');
    return 0;
  }
  const { removed, errors } = removeEntries(targets, roots);
  for (const item of removed) console.log(`已删除 ${item}`);
  for (const error of errors) console.error(error);
  return errors.length ? 1 : 0;
}

const isEntry = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`[cleanup-workspaces] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  }
}