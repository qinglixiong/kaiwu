#!/usr/bin/env node
/**
 * branch-guard：PR 前置门禁（独立于 L0–L3 验证深度）——分支基线与认领冲突检查。
 *
 * 校验一条 PR 分支（head）相对主线（base，默认 origin/main）是否满足：
 * 1. 基线对齐：分支已包含最新 base（behind ≤ --max-behind，默认 0，即必须基于最新 main）；
 * 2. 不覆盖主线新改动：自共同祖先以来分支与 base 改动同一批文件 → 失败（合并会覆盖或删除 base 的新改动）；
 * 3. 合并试算：git merge-tree 试算合并存在冲突 → 失败；
 * 4. 认领冲突（--check-prs，需 GITHUB_TOKEN + GITHUB_REPOSITORY）：与其他开放 PR 改动同一文件 → 默认警告，
 *    --strict-claims 升级为失败。
 *
 * 用法：
 *   node platform/tools/branch-guard.ts [--base <ref>] [--head <ref>] [--max-behind <n>]
 *     [--check-prs] [--pr <number>] [--strict-claims] [--cwd <dir>] [--json]
 *
 * 退出码：0 通过（允许有警告）/ 1 存在阻断项 / 2 参数或环境错误。纯只读，不写仓库文件。
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const GUARD_SCHEMA = 'kaiwu.branch-guard/1';
export const GUARD_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export interface GitResult {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

export interface BaselineSummary {
  readonly base: string;
  readonly head: string;
  readonly mergeBase: string | null;
  readonly ahead: number;
  readonly behind: number;
  readonly relation: 'same' | 'ahead' | 'behind' | 'diverged' | 'unknown';
}

export interface ClaimConflict {
  readonly pr: number;
  readonly files: readonly string[];
}

export interface GuardFinding {
  readonly code: 'BRANCH_BEHIND' | 'OVERLAP_WITH_MAIN' | 'MERGE_CONFLICT' | 'CLAIM_CONFLICT' | 'SKIPPED';
  readonly severity: 'error' | 'warn';
  readonly message: string;
  readonly details?: readonly string[];
}

export interface GuardReport {
  readonly schema: typeof GUARD_SCHEMA;
  readonly baseline: BaselineSummary;
  readonly ownFiles: readonly string[];
  readonly findings: readonly GuardFinding[];
  readonly ok: boolean;
}

export interface GuardOptions {
  readonly cwd?: string | undefined;
  readonly base?: string | undefined;
  readonly head?: string | undefined;
  readonly maxBehind?: number | undefined;
  readonly checkPrs?: boolean | undefined;
  readonly prNumber?: number | null | undefined;
  readonly strictClaims?: boolean | undefined;
  readonly env?: Record<string, string | undefined> | undefined;
  readonly fetchImpl?: typeof fetch | undefined;
}

function git(cwd: string, args: readonly string[]): GitResult {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

function resolveCommit(cwd: string, ref: string): string | null {
  const result = git(cwd, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
  return result.status === 0 ? result.stdout.trim() || null : null;
}

function splitLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/** 自 from 到 to 改动的文件（含删除；不使用重命名检测，保证两边路径可比） */
export function changedFiles(cwd: string, from: string, to: string): string[] {
  const result = git(cwd, ['diff', '--name-only', '--no-renames', '-z', `${from}..${to}`]);
  if (result.status !== 0 && result.status !== 1) return [];
  return result.stdout.split('\0').map((entry) => entry.trim()).filter((entry) => entry.length > 0).sort();
}

/**
 * 合并试算：git merge-tree --write-tree 检测 base 与 head 合并是否冲突。
 * supported=false 表示本机 git 不支持该用法（过旧），调用方应降级跳过而不是误报。
 */
export function detectMergeConflicts(cwd: string, base: string, head: string): { supported: boolean; conflicts: string[] } {
  const result = spawnSync('git', ['-C', cwd, 'merge-tree', '--write-tree', '--name-only', '--no-messages', base, head], { encoding: 'utf8' });
  const stdout = result.stdout ?? '';
  const stderr = result.stderr ?? '';
  if (result.status === 0) return { supported: true, conflicts: [] };
  if (result.status === 1) {
    const lines = splitLines(stdout);
    // 第一行是合并结果的 tree oid，其余为冲突文件路径
    return { supported: true, conflicts: lines.slice(1).sort() };
  }
  if (/unknown option|usage:|not a git/i.test(stderr)) return { supported: false, conflicts: [] };
  return { supported: false, conflicts: [] };
}

export function summarizeBaseline(base: string, head: string, mergeBase: string | null, ahead: number, behind: number): BaselineSummary {
  let relation: BaselineSummary['relation'] = 'unknown';
  if (mergeBase) {
    if (ahead === 0 && behind === 0) relation = 'same';
    else if (ahead > 0 && behind === 0) relation = 'ahead';
    else if (ahead === 0 && behind > 0) relation = 'behind';
    else if (ahead > 0 && behind > 0) relation = 'diverged';
  }
  return { base, head, mergeBase, ahead, behind, relation };
}

function readBaseline(cwd: string, baseRef: string, headRef: string): { summary: BaselineSummary | null; error?: string } {
  const base = resolveCommit(cwd, baseRef);
  if (!base) return { summary: null, error: `无法解析基线引用：${baseRef}` };
  const head = resolveCommit(cwd, headRef);
  if (!head) return { summary: null, error: `无法解析待检引用：${headRef}` };
  const mb = git(cwd, ['merge-base', base, head]);
  const mergeBase = mb.status === 0 ? mb.stdout.trim() || null : null;
  const count = (range: string): number => {
    const result = git(cwd, ['rev-list', '--count', range]);
    const n = Number.parseInt(result.stdout.trim(), 10);
    return Number.isFinite(n) ? n : 0;
  };
  const ahead = mergeBase ? count(`${base}..${head}`) : 0;
  const behind = mergeBase ? count(`${head}..${base}`) : 0;
  return { summary: summarizeBaseline(base, head, mergeBase, ahead, behind) };
}

/** 纯函数：在已知各 PR 改动文件的前提下找出与本分支重叠的认领冲突 */
export function intersectClaims(ownFiles: readonly string[], others: ReadonlyArray<{ pr: number; files: readonly string[] }>): ClaimConflict[] {
  const own = new Set(ownFiles);
  if (own.size === 0) return [];
  const conflicts: ClaimConflict[] = [];
  for (const other of others) {
    const shared = [...new Set(other.files)].filter((file) => own.has(file)).sort();
    if (shared.length > 0) conflicts.push({ pr: other.pr, files: shared });
  }
  return conflicts.sort((a, b) => a.pr - b.pr);
}

export interface OpenPrInput {
  readonly token: string;
  readonly repository: string;
  readonly ownPr?: number | null;
  readonly ownHeadSha?: string | null;
  readonly apiBase?: string | undefined;
  readonly fetchImpl?: typeof fetch | undefined;
}

/** 通过 GitHub REST 读取其他开放 PR 的改动文件；失败返回 errors 而不是抛出（认领检查不是硬依赖） */
export async function listOpenPrChanges(input: OpenPrInput): Promise<{
  others: Array<{ pr: number; files: string[] }>;
  errors: string[];
}> {
  const apiBase = (input.apiBase ?? 'https://api.github.com').replace(/\/$/, '');
  const doFetch = input.fetchImpl ?? globalThis.fetch;
  const headers: Record<string, string> = {
    authorization: `Bearer ${input.token}`,
    accept: 'application/vnd.github+json',
    'user-agent': 'kaiwu-branch-guard',
  };
  const errors: string[] = [];
  const others: Array<{ pr: number; files: string[] }> = [];
  try {
    const listRes = await doFetch(`${apiBase}/repos/${input.repository}/pulls?state=open&per_page=100`, { headers });
    if (!listRes.ok) {
      errors.push(`读取开放 PR 列表失败：HTTP ${listRes.status}`);
      return { others, errors };
    }
    const pulls = (await listRes.json()) as Array<{ number: number; head?: { sha?: string } }>;
    for (const pull of pulls) {
      if (input.ownPr != null && pull.number === input.ownPr) continue;
      if (input.ownHeadSha && pull.head?.sha && pull.head.sha === input.ownHeadSha) continue;
      const filesRes = await doFetch(`${apiBase}/repos/${input.repository}/pulls/${pull.number}/files?per_page=100`, { headers });
      if (!filesRes.ok) {
        errors.push(`读取 PR #${pull.number} 改动文件失败：HTTP ${filesRes.status}`);
        continue;
      }
      const files = (await filesRes.json()) as Array<{ filename?: string }>;
      others.push({
        pr: pull.number,
        files: files.map((entry) => entry.filename ?? '').filter((name) => name.length > 0),
      });
    }
  } catch (error) {
    errors.push(`认领冲突检查网络失败：${error instanceof Error ? error.message : String(error)}`);
  }
  return { others, errors };
}

export async function runGuard(options: GuardOptions = {}): Promise<{ report: GuardReport | null; errors: string[] }> {
  const cwd = options.cwd ?? process.cwd();
  const baseRef = options.base ?? 'origin/main';
  const headRef = options.head ?? 'HEAD';
  const maxBehind = options.maxBehind ?? 0;
  const env = options.env ?? process.env;

  const { summary, error } = readBaseline(cwd, baseRef, headRef);
  if (!summary) return { report: null, errors: [error ?? '基线解析失败'] };

  const findings: GuardFinding[] = [];
  const mergeBase = summary.mergeBase;
  const ownFiles = mergeBase ? changedFiles(cwd, mergeBase, summary.head) : [];

  if (maxBehind >= 0 && summary.behind > maxBehind) {
    const recent = git(cwd, ['log', '--oneline', '-5', `${summary.head}..${summary.base}`]).stdout;
    findings.push({
      code: 'BRANCH_BEHIND',
      severity: 'error',
      message: `分支落后基线 ${summary.behind} 个提交（阈值 ${maxBehind}）：先合并或变基最新 main，再继续`,
      details: splitLines(recent),
    });
  }

  if (mergeBase) {
    const mainFiles = new Set(changedFiles(cwd, mergeBase, summary.base));
    const overlap = ownFiles.filter((file) => mainFiles.has(file));
    if (overlap.length > 0) {
      findings.push({
        code: 'OVERLAP_WITH_MAIN',
        severity: 'error',
        message: `分支与主线同时改动了 ${overlap.length} 个文件：合并前先同步 main 并人工核对，避免覆盖或删除主线的新改动`,
        details: overlap,
      });
    }

    const mergeTry = detectMergeConflicts(cwd, summary.base, summary.head);
    if (!mergeTry.supported) {
      findings.push({
        code: 'SKIPPED',
        severity: 'warn',
        message: '本机 git 不支持 merge-tree --write-tree，已跳过合并冲突试算（请升级 git）',
      });
    } else if (mergeTry.conflicts.length > 0) {
      findings.push({
        code: 'MERGE_CONFLICT',
        severity: 'error',
        message: `合并试算存在 ${mergeTry.conflicts.length} 个冲突文件：先在本地合并最新 main 并解决`,
        details: mergeTry.conflicts,
      });
    }
  }

  if (options.checkPrs) {
    const token = env.GITHUB_TOKEN ?? env.GH_TOKEN;
    const repository = env.GITHUB_REPOSITORY;
    if (!token || !repository) {
      findings.push({ code: 'SKIPPED', severity: 'warn', message: '未设置 GITHUB_TOKEN / GITHUB_REPOSITORY，已跳过认领冲突检查' });
    } else {
      const { others, errors } = await listOpenPrChanges({
        token,
        repository,
        ownPr: options.prNumber ?? null,
        ownHeadSha: summary.head,
        fetchImpl: options.fetchImpl,
      });
      for (const message of errors) findings.push({ code: 'SKIPPED', severity: 'warn', message });
      for (const conflict of intersectClaims(ownFiles, others)) {
        findings.push({
          code: 'CLAIM_CONFLICT',
          severity: options.strictClaims ? 'error' : 'warn',
          message: `与其他开放 PR #${conflict.pr} 改动同一批文件（认领冲突）：合并前由主线维护者裁决写入顺序`,
          details: conflict.files,
        });
      }
    }
  }

  const report: GuardReport = {
    schema: GUARD_SCHEMA,
    baseline: summary,
    ownFiles,
    findings,
    ok: !findings.some((finding) => finding.severity === 'error'),
  };
  return { report, errors: [] };
}

export function renderText(report: GuardReport): string {
  const { baseline } = report;
  const lines: string[] = [];
  lines.push(`[branch-guard] 基线 ${baseline.base.slice(0, 8)} · 分支 ${baseline.head.slice(0, 8)} · 关系 ${baseline.relation}（领先 ${baseline.ahead} / 落后 ${baseline.behind}）`);
  if (report.findings.length === 0) {
    lines.push('通过：分支基于最新基线、无重叠改动、无合并冲突。');
    return lines.join('\n');
  }
  for (const finding of report.findings) {
    lines.push(`${finding.severity === 'error' ? '✗' : '⚠'} [${finding.code}] ${finding.message}`);
    for (const detail of finding.details ?? []) lines.push(`    - ${detail}`);
  }
  lines.push(report.ok ? '通过（有警告）。' : '未通过：按上面阻断项处理后重跑。');
  return lines.join('\n');
}

function usage(): string {
  return [
    '用法：node platform/tools/branch-guard.ts [选项]',
    '',
    '  --base <ref>       基线引用（默认 origin/main）',
    '  --head <ref>       待检分支引用（默认 HEAD；PR CI 传 PR head SHA）',
    '  --max-behind <n>   允许落后基线的提交数（默认 0，即必须基于最新 main）',
    '  --check-prs        检查与其他开放 PR 的认领冲突（需 GITHUB_TOKEN + GITHUB_REPOSITORY）',
    '  --pr <n>           当前 PR 编号（认领检查时排除自身）',
    '  --strict-claims    认领冲突升级为阻断（默认仅警告）',
    '  --cwd <dir>        在指定仓库目录执行（默认当前目录）',
    '  --json             输出机读 JSON',
    '  --help             显示帮助',
  ].join('\n');
}

export interface ParsedArgs {
  base?: string | undefined;
  head?: string | undefined;
  maxBehind?: number | undefined;
  checkPrs?: boolean | undefined;
  prNumber?: number | null | undefined;
  strictClaims?: boolean | undefined;
  cwd?: string | undefined;
  json?: boolean | undefined;
  help?: boolean | undefined;
  error?: string | undefined;
}

export function parseCli(argv: readonly string[]): ParsedArgs {
  const parsed: ParsedArgs = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    const value = (): string | undefined => argv[i + 1];
    if (arg === '--help' || arg === '-h') parsed.help = true;
    else if (arg === '--json') parsed.json = true;
    else if (arg === '--check-prs') parsed.checkPrs = true;
    else if (arg === '--strict-claims') parsed.strictClaims = true;
    else if (arg === '--base') {
      parsed.base = value();
      i += 1;
    } else if (arg === '--head') {
      parsed.head = value();
      i += 1;
    } else if (arg === '--cwd') {
      parsed.cwd = value();
      i += 1;
    } else if (arg === '--max-behind') {
      const raw = value();
      i += 1;
      const n = Number.parseInt(raw ?? '', 10);
      if (!Number.isInteger(n) || n < 0) return { ...parsed, error: `--max-behind 需要非负整数：${raw ?? ''}` };
      parsed.maxBehind = n;
    } else if (arg === '--pr') {
      const raw = value();
      i += 1;
      const n = Number.parseInt(raw ?? '', 10);
      if (!Number.isInteger(n) || n <= 0) return { ...parsed, error: `--pr 需要正整数：${raw ?? ''}` };
      parsed.prNumber = n;
    } else {
      return { ...parsed, error: `未知参数：${arg}` };
    }
  }
  return parsed;
}

export async function main(argv: readonly string[] = process.argv.slice(2)): Promise<number> {
  const parsed = parseCli(argv);
  if (parsed.help) {
    console.log(usage());
    return 0;
  }
  if (parsed.error) {
    console.error(`[branch-guard] ${parsed.error}\n\n${usage()}`);
    return 2;
  }
  const { report, errors } = await runGuard({
    cwd: parsed.cwd,
    base: parsed.base,
    head: parsed.head,
    maxBehind: parsed.maxBehind,
    checkPrs: parsed.checkPrs,
    prNumber: parsed.prNumber,
    strictClaims: parsed.strictClaims,
  });
  if (!report) {
    for (const message of errors) console.error(`[branch-guard] ${message}`);
    return 2;
  }
  if (parsed.json) console.log(JSON.stringify(report, null, 2));
  else console.log(renderText(report));
  return report.ok ? 0 : 1;
}

const isEntry = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) {
  main().then((code) => {
    process.exitCode = code;
  });
}