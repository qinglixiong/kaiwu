#!/usr/bin/env node
/**
 * Kaiwu 任务认领板（task board）：以任务 DAG（§8 表格）+ Git 分支为唯一事实，不另建台账。
 *
 * 机制：
 * - 任务空位来自 `platform/governance/workflows/全局建设任务DAG.md` 的 `| **T<数字>** |` 表格行。
 *   该文件由集成者在 `main` 回写，所以读取顺序固定为 `origin/main` → 工作区文件；
 *   否则任何人处在自己的分支/worktree 时会看到过期的任务状态（已完成仍显示占位、已合并仍显示可认领）。
 * - 认领 = 拥有一个主题以 `t<数字>` 开头的规范会话分支（`<type>/t3-<slug>--<client>_<model>--<date>-<sid6>`）。
 * - `task claim T3 ...` 先校验无人认领，再调用 agent-session 建立 worktree/分支并推送，
 *   让其他会话通过分支即可看到"谁在做什么、哪些还空着"。
 * - 合并/删分支与 DAG 状态回写由集成者完成；本工具不改 DAG，不写新台账。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildBranchName,
  createAgentWorktree,
  formatDate,
  formatSessionLine,
  parseBranchName,
  runGit,
  slugify,
  worktreeInfo,
  type IdentityOverrides,
} from './agent-session.ts';

export const TASK_BOARD_SCHEMA = 'kaiwu.task-board/1';
export const TASK_DAG_REL = 'platform/governance/workflows/全局建设任务DAG.md';

export interface TaskEntry {
  id: string;
  system: string;
  goal: string;
  scope: string;
  dependency: string;
  ownerNote: string;
  status: string;
  acceptance: string;
}

export interface TaskClaim {
  taskId: string;
  branch: string;
  client: string;
  model: string;
  sessionShort: string;
  sha: string;
  lastCommitAt: string;
  local: boolean;
}

const TASK_ROW_RE = /^\|\s*\*\*(T\d+)\*\*\s*\|/;
const TASK_TOPIC_RE = /^t(\d+)(?:-|$)/;

function stripCell(value: string): string {
  return value.replace(/\*\*/g, '').replace(/`/g, '').trim();
}

/** 解析 DAG 中的任务行：| **T1** | 体系 | 目标 | 写范围 | 依赖 | 负责人 | 状态 | 验收 | */
export function parseTaskTable(markdown: string): TaskEntry[] {
  const tasks: TaskEntry[] = [];
  for (const line of markdown.split(/\r?\n/)) {
    if (!TASK_ROW_RE.test(line)) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells.length < 8) continue;
    const id = stripCell(cells[0] ?? '');
    if (!/^T\d+$/.test(id)) continue;
    tasks.push({
      id,
      system: stripCell(cells[1] ?? ''),
      goal: stripCell(cells[2] ?? ''),
      scope: stripCell(cells[3] ?? ''),
      dependency: stripCell(cells[4] ?? ''),
      ownerNote: stripCell(cells[5] ?? ''),
      status: stripCell(cells[6] ?? ''),
      acceptance: stripCell(cells[7] ?? ''),
    });
  }
  return tasks;
}

export function taskIdFromBranch(branch: string): string | null {
  const parts = parseBranchName(branch);
  if (!parts) return null;
  const match = TASK_TOPIC_RE.exec(parts.topic);
  return match ? `T${Number(match[1])}` : null;
}

export interface RefRow {
  name: string;
  sha: string;
  dateIso: string;
}

export function parseRefList(output: string): RefRow[] {
  const rows: RefRow[] = [];
  for (const line of output.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [name, sha, dateIso] = line.split('\x1f');
    if (!name || !sha) continue;
    rows.push({ name: name.trim(), sha: sha.trim(), dateIso: (dateIso ?? '').trim() });
  }
  return rows;
}

/** 从本地与远端跟踪引用中解析任务认领（同一分支去重，保留本地标记）。 */
export function claimsFromRefs(rows: RefRow[]): TaskClaim[] {
  const byBranch = new Map<string, TaskClaim>();
  for (const row of rows) {
    const local = !row.name.startsWith('origin/');
    const branch = local ? row.name : row.name.replace(/^origin\//, '');
    const taskId = taskIdFromBranch(branch);
    if (!taskId) continue;
    const parts = parseBranchName(branch);
    if (!parts) continue;
    const existing = byBranch.get(branch);
    if (existing) {
      existing.local = existing.local || local;
      continue;
    }
    byBranch.set(branch, {
      taskId,
      branch,
      client: parts.client,
      model: parts.model,
      sessionShort: parts.sessionShort,
      sha: row.sha,
      lastCommitAt: row.dateIso,
      local,
    });
  }
  return [...byBranch.values()].sort((a, b) => a.taskId.localeCompare(b.taskId) || a.branch.localeCompare(b.branch));
}

export function collectClaims(cwd: string): TaskClaim[] {
  const args = ['for-each-ref', '--format=%(refname:short)%1f%(objectname:short)%1f%(committerdate:iso8601)', 'refs/heads', 'refs/remotes/origin'];
  const r = runGit(args, cwd);
  if (r.status !== 0) return [];
  return claimsFromRefs(parseRefList(r.stdout));
}

export interface BoardTask {
  task: TaskEntry;
  claims: TaskClaim[];
  claimed: boolean;
  done: boolean;
  blockedBy: string[];
  state: 'claimed' | 'blocked' | 'free' | 'done';
}

export interface Board {
  schema: typeof TASK_BOARD_SCHEMA;
  tasks: BoardTask[];
  free: string[];
}

/** Extract every explicit T# reference from the dependency cell. */
export function parseDependencyIds(value: string): string[] {
  return [...new Set((value.match(/\bT\d+\b/gi) ?? []).map((id) => id.toUpperCase()))];
}

/** Validate every dependency reference and reject cycles before board rendering or claim side effects. */
export function validateTaskDependencies(tasks: TaskEntry[]): Map<string, string[]> {
  const known = new Set(tasks.map((task) => task.id));
  const dependencies = new Map<string, string[]>();
  for (const task of tasks) {
    const ids = parseDependencyIds(task.dependency);
    const missing = ids.filter((id) => !known.has(id));
    if (missing.length) throw new Error(`${task.id} 依赖不存在的任务：${missing.join('、')}`);
    dependencies.set(task.id, ids);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string, trail: string[]): void => {
    if (visiting.has(id)) throw new Error(`任务依赖存在循环：${[...trail, id].join(' → ')}`);
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dependency of dependencies.get(id) ?? []) visit(dependency, [...trail, id]);
    visiting.delete(id);
    visited.add(id);
  };
  for (const id of dependencies.keys()) visit(id, []);
  return dependencies;
}

export function buildBoard(tasks: TaskEntry[], claims: TaskClaim[]): Board {
  const dependencies = validateTaskDependencies(tasks);
  const known = new Set(tasks.map((t) => t.id));
  const entries: BoardTask[] = tasks.map((task) => {
    const own = claims.filter((c) => c.taskId === task.id);
    const done = task.status === 'merged';
    const blockedBy = (dependencies.get(task.id) ?? []).filter((id) => tasks.find((candidate) => candidate.id === id)?.status !== 'merged');
    const claimed = done || own.length > 0;
    const state: BoardTask['state'] = done ? 'done' : blockedBy.length > 0 ? 'blocked' : claimed ? 'claimed' : 'free';
    return { task, claims: own, claimed, done, blockedBy, state };
  });
  const orphanClaims = claims.filter((c) => !known.has(c.taskId));
  for (const orphan of orphanClaims) {
    entries.push({
      task: { id: orphan.taskId, system: '（未在 DAG 登记）', goal: '', scope: '', dependency: '', ownerNote: '', status: 'orphan', acceptance: '' },
      claims: [orphan],
      claimed: true,
      done: false,
      blockedBy: [],
      state: 'claimed',
    });
  }
  return { schema: TASK_BOARD_SCHEMA, tasks: entries, free: entries.filter((e) => !e.claimed && e.blockedBy.length === 0).map((e) => e.task.id) };
}

export function formatBoard(board: Board, mainSha: string, dagSource: TaskDagSource = 'origin/main'): string {
  const lines: string[] = [];
  const dagLabel = dagSource === 'origin/main' ? `${TASK_DAG_REL}@main` : `${TASK_DAG_REL}（工作区回退：无 origin/main）`;
  lines.push(`任务认领板（分支即认领；DAG = ${dagLabel}；main @ ${mainSha.slice(0, 8)}）`);
  for (const entry of board.tasks) {
    const t = entry.task;
    const sys = t.system ? `（${t.system}）` : '';
    if (entry.done) {
      lines.push(`✓ ${t.id} [merged]${sys} 已完成并并入 main${t.goal ? `：${t.goal}` : ''}`);
    } else if (entry.blockedBy.length > 0) {
      lines.push(`⊘ ${t.id} [blocked]${sys} 被依赖阻塞：${entry.blockedBy.join('、')}`);
      if (t.goal) lines.push(`    ${t.goal}`);
    } else if (entry.claimed) {
      for (const c of entry.claims) {
        const when = c.lastCommitAt ? c.lastCommitAt.replace('T', ' ').slice(5, 16) : '';
        lines.push(`● ${t.id} [${t.status}]${sys} 已认领 → ${c.branch}（${c.client} / ${c.model} / ${c.sessionShort} · ${when}）`);
      }
      if (t.goal) lines.push(`    ${t.goal}`);
    } else {
      const dep = t.dependency && t.dependency !== '—' ? `；依赖 ${t.dependency}` : '';
      lines.push(`○ ${t.id} [${t.status}]${sys} 未认领${dep}`);
      if (t.goal) lines.push(`    ${t.goal}`);
      lines.push(`    认领：node kaiwu.ts task claim ${t.id} --type feat --topic <slug> --client <软件> --client-version <版本> --model <模型> --session <标签>`);
    }
  }
  lines.push(`未认领：${board.free.length ? board.free.join('、') : '无'}`);
  return lines.join('\n');
}

export type TaskDagSource = 'origin/main' | 'worktree';

/**
 * 读任务 DAG。事实源是 `main` 上的那份（由集成者回写），因此优先 `git show origin/main:<rel>`；
 * 只有拿不到该 ref 时（离线、无 origin、测试用的临时仓库）才回退到工作区文件。
 */
export function readTaskDag(repoRoot: string, cwd: string = repoRoot): { markdown: string; source: TaskDagSource } {
  const fromMain = runGit(['show', `origin/main:${TASK_DAG_REL}`], cwd);
  if (fromMain.status === 0 && fromMain.stdout.trim()) {
    return { markdown: fromMain.stdout, source: 'origin/main' };
  }
  const file = path.join(repoRoot, TASK_DAG_REL);
  if (!fs.existsSync(file)) throw new Error(`找不到任务 DAG：${TASK_DAG_REL}（origin/main 与工作区都没有）`);
  return { markdown: fs.readFileSync(file, 'utf8'), source: 'worktree' };
}

export function loadTasks(repoRoot: string, cwd: string = repoRoot): TaskEntry[] {
  return parseTaskTable(readTaskDag(repoRoot, cwd).markdown);
}

export interface ClaimOptions {
  cwd: string;
  taskId: string;
  type?: string;
  topic?: string;
  base?: string;
  dir?: string;
  overrides?: IdentityOverrides;
  env?: NodeJS.ProcessEnv;
  now?: Date;
  push?: boolean;
}

export interface ClaimResult {
  task: TaskEntry;
  branch: string;
  dir: string;
  line: string;
  pushed: boolean;
  pushNote?: string;
}

export function claimTask(options: ClaimOptions): ClaimResult {
  const info = worktreeInfo(options.cwd);
  if (!info) throw new Error('当前目录不在 git 仓库内');
  const tasks = loadTasks(info.repoRoot);
  const taskId = options.taskId.toUpperCase();
  const task = tasks.find((t) => t.id === taskId);
  if (!task) throw new Error(`DAG 中没有任务 ${taskId}（现有：${tasks.map((t) => t.id).join('、')}）`);
  const n = taskId.slice(1);
  const claims = collectClaims(options.cwd);
  const boardEntry = buildBoard(tasks, claims).tasks.find((entry) => entry.task.id === taskId);
  if (boardEntry?.blockedBy.length) {
    throw new Error(`${taskId} 依赖尚未全部 merged：${boardEntry.blockedBy.join('、')}；先完成并合入依赖任务`);
  }
  const existing = claims.filter((c) => c.taskId === taskId);
  if (existing.length) {
    throw new Error(`${taskId} 已被认领：${existing.map((c) => `${c.branch}（${c.client}/${c.model}/${c.sessionShort}）`).join('、')}；运行 node kaiwu.ts task board 查看`);
  }
  const rawTopic = (options.topic ?? '').trim();
  let topic = `t${n}`;
  if (rawTopic) {
    const normalized = slugify(rawTopic);
    topic = /^t\d+(?:-|$)/.test(normalized) ? normalized : `t${n}-${normalized}`;
    if (!/^t\d+(?:-|$)/.test(topic)) throw new Error(`topic 非法：${rawTopic}`);
  }
  const created = createAgentWorktree({
    cwd: options.cwd,
    type: options.type ?? 'feat',
    topic,
    overrides: options.overrides ?? {},
    env: options.env ?? process.env,
    ...(options.now !== undefined ? { now: options.now } : {}),
    ...(options.base !== undefined ? { base: options.base } : {}),
    ...(options.dir !== undefined ? { dir: options.dir } : {}),
  });
  let pushed = false;
  let pushNote: string | undefined;
  if (options.push !== false) {
    const push = runGit(['push', '-u', 'origin', created.branch], created.dir);
    if (push.status === 0) pushed = true;
    else pushNote = `已创建本地认领分支但推送失败（其他会话暂不可见）：${push.stderr.trim()}`;
  }
  return {
    task,
    branch: created.branch,
    dir: created.dir,
    line: created.line,
    pushed,
    ...(pushNote !== undefined ? { pushNote } : {}),
  };
}

function flag(argv: string[], name: string): string | undefined {
  const key = `--${name}`;
  const eq = argv.find((a) => a.startsWith(`${key}=`));
  if (eq) return eq.slice(key.length + 1);
  const i = argv.indexOf(key);
  const next = argv[i + 1];
  return i >= 0 && next !== undefined && !next.startsWith('--') ? next : undefined;
}

function hasFlag(argv: string[], name: string): boolean {
  const key = `--${name}`;
  return argv.includes(key) || argv.some((a) => a.startsWith(`${key}=`));
}

export function cliMain(argv: string[], cwd: string = process.cwd()): number {
  const [command, ...rest] = argv;
  try {
    if (!command || command === '--help' || command === '-h') {
      console.log([
        'Kaiwu 任务认领板（分支即认领）',
        '  node kaiwu.ts task board [--json] [--free]   查看已认领/未认领任务',
        '  node kaiwu.ts task claim <T#> [--type feat] [--topic <slug>] [--base origin/main] [--dir <路径>]',
        '      --client <软件> [--client-version <版本>] --model <模型> [--session <标签>]',
      ].join('\n'));
      return 0;
    }
    if (command === 'board') {
      const info = worktreeInfo(cwd);
      if (!info) throw new Error('当前目录不在 git 仓库内');
      const dag = readTaskDag(info.repoRoot, cwd);
      const tasks = parseTaskTable(dag.markdown);
      const claims = collectClaims(cwd);
      const board = buildBoard(tasks, claims);
      if (hasFlag(rest, 'json')) {
        console.log(JSON.stringify(board, null, 2));
        return 0;
      }
      const mainSha = runGit(['rev-parse', '--short', 'origin/main'], cwd).stdout.trim() || runGit(['rev-parse', '--short', 'HEAD'], cwd).stdout.trim();
      if (hasFlag(rest, 'free')) {
        console.log(board.free.join('\n'));
        return 0;
      }
      console.log(formatBoard(board, mainSha, dag.source));
      return 0;
    }
    if (command === 'claim') {
      const taskId = rest[0];
      if (!taskId || taskId.startsWith('--')) throw new Error('用法：node kaiwu.ts task claim <T#> [--topic <slug>] --client <软件> --model <模型> [--session <标签>]');
      const overrides: IdentityOverrides = {};
      const client = flag(rest, 'client');
      const clientVersion = flag(rest, 'client-version');
      const model = flag(rest, 'model');
      const session = flag(rest, 'session');
      if (client !== undefined) overrides.client = client;
      if (clientVersion !== undefined) overrides.clientVersion = clientVersion;
      if (model !== undefined) overrides.model = model;
      if (session !== undefined) overrides.session = session;
      const type = flag(rest, 'type');
      const topic = flag(rest, 'topic');
      const base = flag(rest, 'base');
      const dir = flag(rest, 'dir');
      const result = claimTask({
        cwd,
        taskId,
        overrides,
        ...(type !== undefined ? { type } : {}),
        ...(topic !== undefined ? { topic } : {}),
        ...(base !== undefined ? { base } : {}),
        ...(dir !== undefined ? { dir } : {}),
        ...(hasFlag(rest, 'no-push') ? { push: false } : {}),
      });
      console.log(`已认领 ${result.task.id}（${result.task.goal}）`);
      console.log(`worktree：${result.dir}`);
      console.log(result.line);
      console.log(result.pushed ? '认领分支已推送到 origin（其他会话可见）' : (result.pushNote ?? '未推送认领分支（仅本地可见）'));
      return 0;
    }
    throw new Error(`未知 task 子命令：${command}`);
  } catch (error) {
    console.error(`[kaiwu task] 错误：${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

const entryPath = process.argv[1];
if (entryPath !== undefined && path.resolve(entryPath) === fileURLToPath(import.meta.url)) {
  process.exitCode = cliMain(process.argv.slice(2));
}

export const _internal = { buildBranchName, formatDate, formatSessionLine };
