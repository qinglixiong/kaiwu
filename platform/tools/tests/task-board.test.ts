import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildBoard,
  claimTask,
  claimsFromRefs,
  collectClaims,
  formatBoard,
  loadTasks,
  parseRefList,
  parseTaskTable,
  readTaskDag,
  taskIdFromBranch,
  validateTaskDependencies,
  TASK_DAG_REL,
} from '../task-board.ts';
import type { TaskEntry } from '../task-board.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLATFORM_ROOT = path.resolve(HERE, '../../..');

/** 自造任务行：任务板测试只验证排版/状态派生规则，不绑定真实 DAG 的当前进度。 */
function mkTask(over: Partial<TaskEntry> & { id: string }): TaskEntry {
  return {
    system: 'S00',
    goal: '目标',
    scope: 'platform/x/**',
    dependency: '',
    ownerNote: 'open',
    status: 'ready',
    acceptance: '验收',
    ...over,
  };
}

function cleanEnv(): NodeJS.ProcessEnv {
  const pathValue = `${path.dirname(process.execPath)}:${process.env.PATH ?? ''}`;
  return { PATH: pathValue, HOME: process.env.HOME ?? '', GIT_TERMINAL_PROMPT: '0' };
}

function git(cwd: string, args: string[]): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync('git', args, { cwd, env: cleanEnv(), encoding: 'utf8' });
  return { status: r.status, stdout: (r.stdout ?? '').trim(), stderr: (r.stderr ?? '').trim() };
}

const DECLARED = { client: 'workbuddy', clientVersion: '5.13.2', model: 'deepseek-v4.1-flash', session: 'agent-board-01' };

test('readTaskDag 以 origin/main 的 DAG 为事实源，缺失时回退工作区文件', () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-dag-'));
  try {
    git(repo, ['init', '-q', '-b', 'main']);
    git(repo, ['config', 'user.email', 'test@kaiwu.local']);
    git(repo, ['config', 'user.name', 'kaiwu-test']);
    const dagFile = path.join(repo, TASK_DAG_REL);
    fs.mkdirSync(path.dirname(dagFile), { recursive: true });
    const row = (status: string) => `| **T1** | S00 | 目标 | \`platform/x/**\` | — | open | ${status} | 验收 |`;
    fs.writeFileSync(dagFile, `${row('merged')}\n`);
    git(repo, ['add', '.']);
    git(repo, ['commit', '-q', '-m', 'dag merged']);
    const mainSha = git(repo, ['rev-parse', 'HEAD']).stdout;
    git(repo, ['update-ref', 'refs/remotes/origin/main', mainSha]);

    // 工作区被改成未完成状态：事实源仍是 main，不能因此把已合并任务显示成可认领
    fs.writeFileSync(dagFile, `${row('proposed')}\n`);
    assert.equal(readTaskDag(repo).source, 'origin/main');
    assert.equal(loadTasks(repo)[0]?.status, 'merged');

    // 拿不到 origin/main 时才回退工作区
    git(repo, ['update-ref', '-d', 'refs/remotes/origin/main']);
    assert.equal(readTaskDag(repo).source, 'worktree');
    assert.equal(loadTasks(repo)[0]?.status, 'proposed');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('从真实任务 DAG 解析 T1–T8 表格行', () => {
  const markdown = fs.readFileSync(path.join(PLATFORM_ROOT, TASK_DAG_REL), 'utf8');
  const tasks = parseTaskTable(markdown);
  const ids = tasks.map((t) => t.id);
  for (const id of ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8']) assert.equal(ids.includes(id), true, `missing ${id}`);
  const t3 = tasks.find((t) => t.id === 'T3');
  assert.ok(t3);
  assert.match(t3.goal, /存储 Port/);
  assert.equal(t3.dependency, '—');
  assert.equal(t3.scope.includes('storage-port'), true);
  assert.equal(t8Dependency(tasks), 'T3');
});

function t8Dependency(tasks: ReturnType<typeof parseTaskTable>): string {
  return tasks.find((t) => t.id === 'T8')?.dependency ?? '';
}

test('任务分支主题必须以 t<N> 开头才认作认领，并可区分本地与 origin 引用', () => {
  assert.equal(taskIdFromBranch('feat/t3-storage-port--workbuddy_deepseek-v4.1-flash--20261227-abc123'), 'T3');
  assert.equal(taskIdFromBranch('feat/t12--workbuddy_deepseek-v4.1-flash--20261227-abc123'), 'T12');
  assert.equal(taskIdFromBranch('feat/agent-session-identity--workbuddy_deepseek-v4.1-flash--20261227-abc123'), null);
  assert.equal(taskIdFromBranch('docs/old-plan-2026-12-27'), null);

  const refs = parseRefList([
    'feat/t3-storage-port--workbuddy_deepseek-v4.1-flash--20261227-abc123\x1f1111111\x1f2026-12-27T02:10:00+08:00',
    'origin/feat/t3-storage-port--workbuddy_deepseek-v4.1-flash--20261227-abc123\x1f1111111\x1f2026-12-27T02:10:00+08:00',
    'origin/feat/t5-evidence--workbuddy_deepseek-v4.1-flash--20261227-def456\x1f2222222\x1f2026-12-27T02:11:00+08:00',
    'origin/main\x1f3333333\x1f2026-12-27T02:00:00+08:00',
  ].join('\n'));
  const claims = claimsFromRefs(refs);
  assert.equal(claims.length, 2);
  const t3 = claims.find((c) => c.taskId === 'T3');
  assert.equal(t3?.local, true);
  assert.equal(t3?.sessionShort, 'abc123');
  assert.equal(t3?.client, 'workbuddy');
  assert.equal(claims.find((c) => c.taskId === 'T5')?.local, false);
});

test('认领板合并 DAG 空位与 Git 认领：已认领显示分支/身份，未认领显示命令', () => {
  const tasks = [
    mkTask({ id: 'T1', status: 'merged' }),
    mkTask({ id: 'T2' }),
    mkTask({ id: 'T3' }),
    mkTask({ id: 'T4' }),
    mkTask({ id: 'T5', status: 'merged' }),
  ];
  const claims = claimsFromRefs(parseRefList(
    'origin/feat/t3-storage-port--workbuddy_deepseek-v4.1-flash--20261227-abc123\x1f1111111\x1f2026-12-27T02:10:00+08:00',
  ));
  const board = buildBoard(tasks, claims);
  assert.equal(board.tasks.find((e) => e.task.id === 'T3')?.claimed, true);
  assert.equal(board.free.includes('T3'), false);
  const claimedBoard = buildBoard(tasks, [{ taskId: 'T2', branch: 'feat/t2-test--client_model--20261227-abc123', client: 'client', model: 'model', sessionShort: 'abc123', sha: 'abc1234', lastCommitAt: '', local: false }]);
  assert.equal(claimedBoard.tasks.find((entry) => entry.task.id === 'T2')?.state, 'claimed');
  assert.equal(board.tasks.find((entry) => entry.task.id === 'T1')?.state, 'done');
  assert.equal(board.tasks.find((entry) => entry.task.id === 'T2')?.state, 'free');
  assert.equal(board.tasks.find((entry) => entry.task.id === 'T3')?.state, 'claimed');
  assert.equal(board.free.includes('T4'), true);
  assert.equal(board.free.includes('T5'), false);
  const text = formatBoard(board, 'df3d5b18');
  assert.match(text, /T3 .*已认领 → feat\/t3-storage-port--workbuddy_deepseek-v4\.1-flash--20261227-abc123/);
  assert.match(text, /T4 .*未认领/);
  assert.match(text, /task claim T4/);
  assert.match(text, /✓ T5 \[merged\].*已完成并并入 main/);
  const json = JSON.parse(JSON.stringify(board));
  assert.equal(json.schema, 'kaiwu.task-board/1');
});

test('claimTask：校验未认领 → 生成 t<N> 规范分支与 worktree → board 立即可见；重复认领/未知任务被拒', () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-board-repo-'));
  const dir = path.join(parent, 'repo');
  const wtDir = path.join(parent, 'wt');
  fs.mkdirSync(dir);
  try {
    assert.equal(git(dir, ['init', '-q', '-b', 'main']).status, 0);
    git(dir, ['config', 'user.name', 'Kaiwu Test']);
    git(dir, ['config', 'user.email', 'test@example.com']);
    const dagDir = path.join(dir, path.dirname(TASK_DAG_REL));
    fs.mkdirSync(dagDir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, TASK_DAG_REL),
      [
        '| 包 | 体系 | 目标 | 写范围 | 依赖 | 负责人 | 状态 | 验收 |',
        '|---|---|---|---|---|---|---|---|',
        '| **T3** | S08/S10 | 存储 Port 契约 | `platform/...` | — | open | ready | 套件通过 |',
        '| **T5** | S12 | 执行证据校验 | `platform/...` | — | open | ready | 校验器通过 |',
      ].join('\n') + '\n',
      'utf8',
    );
    git(dir, ['add', '.']);
    assert.equal(git(dir, ['commit', '-q', '-m', 'chore: fixture']).status, 0);

    assert.equal(collectClaims(dir).length, 0);
    const other = claimTask({ cwd: dir, taskId: 'T5', overrides: DECLARED, env: {}, push: false, base: 'main', now: new Date(2026, 11, 27) });
    assert.match(other.branch, /^feat\/t5--workbuddy_deepseek-v4\.1-flash--20261227-[a-z0-9]{6}$/);

    const claimed = claimTask({
      cwd: dir,
      taskId: 'T3',
      topic: 'storage-port',
      overrides: DECLARED,
      env: {},
      push: false,
      base: 'main',
      dir: wtDir,
      now: new Date(2026, 11, 27),
    });
    assert.match(claimed.branch, /^feat\/t3-storage-port--workbuddy_deepseek-v4\.1-flash--20261227-[a-z0-9]{6}$/);
    assert.equal(claimed.pushed, false);
    assert.equal(fs.existsSync(wtDir), true);

    const claims = collectClaims(dir);
    assert.equal(claims.some((c) => c.taskId === 'T3'), true);
    const board = buildBoard(parseTaskTable(fs.readFileSync(path.join(dir, TASK_DAG_REL), 'utf8')), claims);
    assert.equal(board.tasks.find((e) => e.task.id === 'T3')?.claimed, true);
    assert.equal(board.tasks.find((e) => e.task.id === 'T5')?.claimed, true);

    assert.throws(() => claimTask({ cwd: dir, taskId: 'T3', overrides: DECLARED, env: {}, push: false }), /已被认领/);
    assert.throws(() => claimTask({ cwd: dir, taskId: 'T99', overrides: DECLARED, env: {}, push: false }), /DAG 中没有任务 T99/);
  } finally {
    spawnSync('git', ['worktree', 'remove', '--force', wtDir], { cwd: dir, env: cleanEnv() });
    spawnSync('git', ['worktree', 'remove', '--force', path.join(parent, 'kaiwu-wt')], { cwd: dir, env: cleanEnv() });
    for (const entry of fs.existsSync(parent) ? fs.readdirSync(parent) : []) {
      if (entry.startsWith('kaiwu-wt-')) {
        spawnSync('git', ['worktree', 'remove', '--force', path.join(parent, entry)], { cwd: dir, env: cleanEnv() });
      }
    }
    fs.rmSync(parent, { recursive: true, force: true });
  }
});


test('DAG dependencies gate free tasks, support multiple dependencies, and reject missing/cyclic references', () => {
  const tasks = [
    { id: 'T1', system: '', goal: '', scope: '', dependency: '—', ownerNote: '', status: 'merged', acceptance: '' },
    { id: 'T2', system: '', goal: '', scope: '', dependency: 'T1', ownerNote: '', status: 'ready', acceptance: '' },
    { id: 'T3', system: '', goal: '', scope: '', dependency: 'T1, T2', ownerNote: '', status: 'ready', acceptance: '' },
    { id: 'T4', system: '', goal: '', scope: '', dependency: 'T1 / T2', ownerNote: '', status: 'ready', acceptance: '' },
  ];
  const board = buildBoard(tasks, []);
  assert.deepEqual(board.tasks.find((entry) => entry.task.id === 'T2')?.blockedBy, []);
  assert.deepEqual(board.tasks.find((entry) => entry.task.id === 'T3')?.blockedBy, ['T2']);
  assert.deepEqual(board.tasks.find((entry) => entry.task.id === 'T4')?.blockedBy, ['T2']);
  assert.equal(board.free.includes('T2'), true);
  assert.equal(board.free.includes('T3'), false);
  assert.ok(formatBoard(board, 'abcdef12').includes('⊘ T3 [blocked] 被依赖阻塞：T2'));

  assert.throws(() => buildBoard([
    { ...tasks[0]!, id: 'T1', dependency: 'T99' },
  ], []), /依赖不存在的任务.*T99/);
  assert.throws(() => buildBoard([
    { ...tasks[0]!, id: 'T1', dependency: 'T2' },
    { ...tasks[0]!, id: 'T2', dependency: 'T1' },
  ], []), /依赖存在循环/);
});

test('claimTask refuses a blocked task before creating any worktree or branch', () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-board-blocked-'));
  const dir = path.join(parent, 'repo');
  const wtDir = path.join(parent, 'must-not-exist');
  fs.mkdirSync(dir);
  try {
    assert.equal(git(dir, ['init', '-q', '-b', 'main']).status, 0);
    git(dir, ['config', 'user.name', 'Kaiwu Test']);
    git(dir, ['config', 'user.email', 'test@example.com']);
    fs.mkdirSync(path.join(dir, path.dirname(TASK_DAG_REL)), { recursive: true });
    fs.writeFileSync(path.join(dir, TASK_DAG_REL), [
      '| 包 | 体系 | 目标 | 写范围 | 依赖 | 负责人 | 状态 | 验收 |',
      '|---|---|---|---|---|---|---|---|',
      '| **T1** | S | dependency | scope | — | open | ready | done |',
      '| **T2** | S | blocked target | scope | T1 | open | ready | done |',
    ].join('\n') + '\n', 'utf8');
    git(dir, ['add', '.']);
    assert.equal(git(dir, ['commit', '-q', '-m', 'chore: dependency fixture']).status, 0);

    assert.throws(() => claimTask({
      cwd: dir, taskId: 'T2', overrides: DECLARED, env: {}, push: false,
      base: 'main', dir: wtDir, now: new Date(2026, 11, 27),
    }), /T2 依赖尚未全部 merged：T1/);
    assert.equal(fs.existsSync(wtDir), false);
    assert.equal(git(dir, ['branch', '--list', 'feat/t2*']).stdout, '');
  } finally {
    fs.rmSync(parent, { recursive: true, force: true });
  }
});


test('依赖任务未 merged 前被阻塞，merged 后释放', () => {
  const tasks = [mkTask({ id: 'T3' }), mkTask({ id: 'T8', dependency: 'T3' })];
  const before = buildBoard(tasks, []);
  assert.deepEqual(before.tasks.find((entry) => entry.task.id === 'T8')?.blockedBy, ['T3']);
  assert.equal(before.tasks.find((entry) => entry.task.id === 'T8')?.state, 'blocked');
  assert.equal(before.free.includes('T8'), false);

  const after = buildBoard(tasks.map((task) => task.id === 'T3' ? { ...task, status: 'merged' } : task), []);
  assert.deepEqual(after.tasks.find((entry) => entry.task.id === 'T8')?.blockedBy, []);
  assert.equal(after.tasks.find((entry) => entry.task.id === 'T8')?.state, 'free');
  assert.equal(after.free.includes('T8'), true);
});

test('real DAG: 依赖引用合法、无环、指向已登记任务', () => {
  const tasks = parseTaskTable(fs.readFileSync(path.join(PLATFORM_ROOT, TASK_DAG_REL), 'utf8'));
  assert.ok(tasks.length > 0, 'DAG 应登记任务');
  const deps = validateTaskDependencies(tasks);
  assert.equal(deps.size, tasks.length);
});
