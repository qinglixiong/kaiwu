#!/usr/bin/env node
/**
 * status：会话开场状态体检的唯一机读入口。
 *
 * 一次输出当前仓库的现场事实，解决「每次新对话都要重新摸现状」的问题：
 * - 分支与 main 的关系（领先 / 落后 / 分叉）
 * - 脏工作区（已跟踪改动与未跟踪文件）
 * - 未合并到 main 的本地分支
 * - 主题登记表基线是否落后
 * - 最近提交
 * - 直接可执行的处置提示
 *
 * 用法：
 *   node kaiwu.ts status [--json] [--repo <路径>]
 *   node platform/tools/status.ts [--json] [--repo <路径>]
 *
 * 退出码：0 成功 / 2 参数错误。纯只读、不联网、不写文件。
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { classifyBaseline, loadRegistry, REPO_ROOT, type BaselineRelation } from './control-plane.ts';

export { REPO_ROOT };

export const STATUS_SCHEMA = 'kaiwu.status/1';
export const MAIN_BRANCH = 'main';
const MAX_LISTED_FILES = 10;
const MAX_CHECKED_BRANCHES = 20;

/** 当前 HEAD 相对主线的位置；no-main 表示本地没有主线引用 */
export type MainRelation = BaselineRelation | 'no-main';

export interface DirtyState {
  readonly tracked: number;
  readonly untracked: number;
  readonly files: readonly string[];
}

export interface UnmergedBranch {
  readonly branch: string;
  readonly ahead: number;
}

export interface RecentCommit {
  readonly sha: string;
  readonly subject: string;
}

export interface RepoStatusView {
  readonly schema: typeof STATUS_SCHEMA;
  readonly repoRoot: string;
  readonly branch: string | null;
  readonly detachedHead: string | null;
  readonly head: string | null;
  readonly mainBranch: string;
  readonly mainHead: string | null;
  readonly relationToMain: MainRelation;
  readonly ahead: number | null;
  readonly behind: number | null;
  readonly dirty: DirtyState;
  readonly unmergedBranches: readonly UnmergedBranch[];
  readonly registryBaseline: string | null;
  readonly baselineRelation: BaselineRelation;
  readonly recentCommits: readonly RecentCommit[];
  readonly warnings: readonly string[];
  readonly notes: readonly string[];
}

function git(repoRoot: string, args: readonly string[]): { ok: boolean; out: string } {
  const result = spawnSync('git', ['-C', repoRoot, ...args], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (result.status !== 0) return { ok: false, out: '' };
  return { ok: true, out: (result.stdout ?? '').trim() };
}

/** 保留原始空白：porcelain 状态码前导空格有语义，不能 trim */
function gitRaw(repoRoot: string, args: readonly string[]): { ok: boolean; out: string } {
  const result = spawnSync('git', ['-C', repoRoot, ...args], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (result.status !== 0) return { ok: false, out: '' };
  return { ok: true, out: result.stdout ?? '' };
}

function countCommits(repoRoot: string, range: string): number | null {
  const result = git(repoRoot, ['rev-list', '--count', range]);
  if (!result.ok) return null;
  const value = Number(result.out);
  return Number.isFinite(value) ? value : null;
}

/** 读取现场状态；纯只读，不修改仓库 */
export function buildStatus(repoRoot: string = REPO_ROOT): RepoStatusView {
  const notes: string[] = [
    '只读、不联网：与 main 的关系基于本地 main 引用，不核对远端是否已前进。',
    '脏工作区与未合并分支只提示，不自动改动；先确认归属再动。',
  ];
  const warnings: string[] = [];

  const inside = git(repoRoot, ['rev-parse', '--is-inside-work-tree']);
  if (!inside.ok || inside.out !== 'true') {
    return {
      schema: STATUS_SCHEMA,
      repoRoot,
      branch: null,
      detachedHead: null,
      head: null,
      mainBranch: MAIN_BRANCH,
      mainHead: null,
      relationToMain: 'unknown',
      ahead: null,
      behind: null,
      dirty: { tracked: 0, untracked: 0, files: [] },
      unmergedBranches: [],
      registryBaseline: null,
      baselineRelation: 'unknown',
      recentCommits: [],
      warnings: ['当前目录不是 Git 仓库，无法体检现场状态'],
      notes,
    };
  }

  const head = git(repoRoot, ['rev-parse', 'HEAD']).out || null;
  const branchRaw = git(repoRoot, ['rev-parse', '--abbrev-ref', 'HEAD']).out;
  const branch = branchRaw && branchRaw !== 'HEAD' ? branchRaw : null;
  const detachedHead = branch ? null : head;
  const mainHead = git(repoRoot, ['rev-parse', '--verify', `${MAIN_BRANCH}^{commit}`]).out || null;

  let relationToMain: MainRelation = 'unknown';
  let ahead: number | null = null;
  let behind: number | null = null;
  if (!mainHead) {
    relationToMain = 'no-main';
  } else if (head) {
    relationToMain = classifyBaseline(repoRoot, mainHead, head) as MainRelation;
    if (relationToMain === 'same') {
      ahead = 0;
      behind = 0;
    } else {
      ahead = countCommits(repoRoot, `${MAIN_BRANCH}..HEAD`);
      behind = countCommits(repoRoot, `HEAD..${MAIN_BRANCH}`);
    }
  }

  const porcelain = gitRaw(repoRoot, ['status', '--porcelain=v1', '--untracked-files=all']);
  const changeLines = porcelain.ok ? porcelain.out.split(/\r?\n/).filter((line) => line.trim().length > 0) : [];
  const tracked = changeLines.filter((line) => !line.startsWith('??')).length;
  const untracked = changeLines.filter((line) => line.startsWith('??')).length;
  const files = changeLines.map((line) => line.slice(3).trim()).filter(Boolean).slice(0, MAX_LISTED_FILES);

  const unmergedBranches: UnmergedBranch[] = [];
  const branchesRaw = git(repoRoot, ['for-each-ref', '--format=%(refname:short)', 'refs/heads']);
  const branches = branchesRaw.ok
    ? branchesRaw.out.split('\n').filter((name) => name.length > 0 && name !== MAIN_BRANCH)
    : [];
  for (const name of branches.slice(0, MAX_CHECKED_BRANCHES)) {
    const count = countCommits(repoRoot, `${MAIN_BRANCH}..${name}`);
    if (count !== null && count > 0) unmergedBranches.push({ branch: name, ahead: count });
  }

  const { registry } = loadRegistry(repoRoot);
  const registryBaseline = registry?.baseline ?? null;
  const baselineRelation: BaselineRelation = registryBaseline
    ? classifyBaseline(repoRoot, registryBaseline, head)
    : 'unknown';

  const logRaw = git(repoRoot, ['log', '-n', '3', '--format=%h%x09%s']);
  const recentCommits: RecentCommit[] = logRaw.ok
    ? logRaw.out
        .split('\n')
        .filter((line) => line.length > 0)
        .map((line) => {
          const [sha, ...rest] = line.split('\t');
          return { sha: sha ?? '', subject: rest.join('\t') };
        })
    : [];

  if (relationToMain === 'no-main') {
    warnings.push(`本地没有 ${MAIN_BRANCH} 分支，无法判断与主线的关系；先确认是否浅克隆或主线命名不同`);
  }
  if (relationToMain === 'behind') {
    warnings.push(`当前 HEAD 落后本地 ${MAIN_BRANCH} ${behind ?? '?'} 个提交：先同步主线再施工，不从旧基线开分支`);
  }
  if (relationToMain === 'diverged') {
    warnings.push(`当前分支与 ${MAIN_BRANCH} 分叉（领先 ${ahead ?? '?'} / 落后 ${behind ?? '?'} 个提交）：施工前先 rebase 或确认基线`);
  }
  if (relationToMain === 'ahead') {
    warnings.push(`当前在 ${branch ?? '分离头指针'} 上，比 ${MAIN_BRANCH} 多 ${ahead ?? '?'} 个提交：完成后走 PR 合并并切回主线`);
  }
  if (tracked + untracked > 0) {
    warnings.push(`工作区不干净：${tracked} 个已跟踪改动 + ${untracked} 个未跟踪文件；接续前先确认归属，不在别人的改动上叠加`);
  }
  if (unmergedBranches.length > 0) {
    warnings.push(`本地有 ${unmergedBranches.length} 个未合并到 ${MAIN_BRANCH} 的分支：确认哪个属于当前任务，其余清理`);
  }
  if (baselineRelation === 'behind') {
    warnings.push('本地 HEAD 早于主题登记表基线：先同步 main，再引用权威文档');
  }
  if (baselineRelation === 'diverged') {
    warnings.push('与主题登记表基线分叉：核对是否落后主线，再引用权威文档');
  }

  return {
    schema: STATUS_SCHEMA,
    repoRoot,
    branch,
    detachedHead,
    head,
    mainBranch: MAIN_BRANCH,
    mainHead,
    relationToMain,
    ahead,
    behind,
    dirty: { tracked, untracked, files },
    unmergedBranches,
    registryBaseline,
    baselineRelation,
    recentCommits,
    warnings,
    notes,
  };
}

const RELATION_LABEL: Record<MainRelation, string> = {
  same: '与主线一致',
  ahead: '领先主线',
  behind: '落后主线',
  diverged: '与主线分叉',
  'no-main': '无本地主线',
  unknown: '无法判断',
};

const BASELINE_LABEL: Record<BaselineRelation, string> = {
  same: '与基线一致',
  ahead: '已包含基线',
  behind: '落后基线',
  diverged: '与基线分叉',
  unknown: '无法判断',
};

function shortSha(sha: string | null): string {
  return sha ? sha.slice(0, 8) : '未知';
}

export function renderText(view: RepoStatusView): string {
  const lines: string[] = [];
  lines.push('Kaiwu 现场状态');
  lines.push(`仓库：${view.repoRoot}`);
  const branchLabel = view.branch ?? (view.detachedHead ? `分离头指针 @ ${shortSha(view.detachedHead)}` : '未知');
  const relationParts: string[] = [];
  if (view.relationToMain === 'ahead' || view.relationToMain === 'diverged') relationParts.push(`领先 ${view.ahead ?? '?'}`);
  if (view.relationToMain === 'behind' || view.relationToMain === 'diverged') relationParts.push(`落后 ${view.behind ?? '?'}`);
  const relationSuffix = relationParts.length ? `（${relationParts.join(' / ')} 个提交）` : '';
  lines.push(`分支：${branchLabel} · ${RELATION_LABEL[view.relationToMain]}${relationSuffix}`);
  lines.push(`HEAD：${shortSha(view.head)} · ${view.mainBranch}：${shortSha(view.mainHead)}`);
  lines.push('');

  if (view.dirty.tracked + view.dirty.untracked === 0) {
    lines.push('工作区：干净');
  } else {
    lines.push(`工作区：${view.dirty.tracked} 个已跟踪改动 + ${view.dirty.untracked} 个未跟踪文件`);
    for (const file of view.dirty.files) lines.push(`  - ${file}`);
    const total = view.dirty.tracked + view.dirty.untracked;
    if (total > view.dirty.files.length) lines.push(`  …另有 ${total - view.dirty.files.length} 个未列出`);
  }

  if (view.unmergedBranches.length > 0) {
    lines.push('');
    lines.push(`未合并到 ${view.mainBranch} 的本地分支（${view.unmergedBranches.length}）：`);
    for (const item of view.unmergedBranches) lines.push(`  - ${item.branch}（+${item.ahead}）`);
  }

  lines.push('');
  lines.push(`主题登记表基线：${shortSha(view.registryBaseline)} · ${BASELINE_LABEL[view.baselineRelation]}`);

  if (view.recentCommits.length > 0) {
    lines.push('');
    lines.push('最近提交：');
    for (const commit of view.recentCommits) lines.push(`  ${commit.sha}  ${commit.subject}`);
  }

  if (view.warnings.length > 0) {
    lines.push('');
    lines.push(`处置提示（${view.warnings.length}）：`);
    view.warnings.forEach((warning, index) => lines.push(`  ${index + 1}. ${warning}`));
  } else {
    lines.push('');
    lines.push('处置提示：无。可以开始。');
  }

  lines.push('');
  lines.push('备注：');
  for (const note of view.notes) lines.push(`  - ${note}`);
  return lines.join('\n');
}

function usage(): string {
  return [
    'status：Kaiwu 会话开场状态体检（只读、不联网）',
    '',
    '用法：node kaiwu.ts status [--json] [--repo <路径>]',
    '',
    '  --json          输出机器可读 JSON',
    '  --repo <路径>   指定仓库根；省略时使用 Kaiwu 仓库根',
    '  --help, -h      显示本帮助',
    '',
    '输出：分支与主线关系、脏工作区、未合并分支、登记表基线、最近提交、处置提示。',
    '退出码：0 成功 / 2 参数错误。',
  ].join('\n');
}

function parseCli(argv: readonly string[]): { json: boolean; help: boolean; repo: string | null; error?: string } {
  let json = false;
  let help = false;
  let repo: string | null = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--json') json = true;
    else if (arg === '--help' || arg === '-h') help = true;
    else if (arg === '--repo') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) return { json, help, repo, error: '--repo 需要仓库路径' };
      repo = value;
      i++;
    } else if (arg.startsWith('--repo=')) {
      repo = arg.slice('--repo='.length);
      if (!repo.trim()) return { json, help, repo, error: '--repo 需要仓库路径' };
    } else {
      return { json, help, repo, error: `未知参数：${arg}` };
    }
  }
  return { json, help, repo };
}

export function main(argv: readonly string[] = process.argv.slice(2), repoRoot: string = REPO_ROOT): number {
  const options = parseCli(argv);
  if (options.help) {
    console.log(usage());
    return 0;
  }
  if (options.error) {
    console.error(`[status] ${options.error}`);
    return 2;
  }
  const target = options.repo ? path.resolve(options.repo) : repoRoot;
  const view = buildStatus(target);
  if (options.json) console.log(JSON.stringify(view, null, 2));
  else console.log(renderText(view));
  return 0;
}

const isEntry = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) {
  process.exitCode = main();
}
