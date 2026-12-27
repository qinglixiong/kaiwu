import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  GUARD_SCHEMA,
  GUARD_REPO_ROOT,
  detectMergeConflicts,
  intersectClaims,
  listOpenPrChanges,
  parseCli,
  runGuard,
} from '../branch-guard.ts';

function sh(cwd: string, args: string[]): string {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });
  assert.equal(result.status, 0, `git ${args.join(' ')} 失败：${result.stderr}`);
  return result.stdout.trim();
}

function makeRepo(): { dir: string; commit: (file: string, content: string, message: string) => string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-branch-guard-'));
  sh(dir, ['init', '-b', 'main']);
  sh(dir, ['config', 'user.email', 'guard@example.com']);
  sh(dir, ['config', 'user.name', 'Guard Test']);
  const commit = (file: string, content: string, message: string): string => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), content);
    sh(dir, ['add', file]);
    sh(dir, ['commit', '-m', message]);
    return sh(dir, ['rev-parse', 'HEAD']);
  };
  return { dir, commit };
}

test('branch-guard：分支基于最新 main 且领先时通过', async () => {
  const { dir, commit } = makeRepo();
  commit('a.txt', 'base\n', 'base');
  sh(dir, ['checkout', '-b', 'feature']);
  commit('b.txt', 'feature\n', 'feature work');
  const { report, errors } = await runGuard({ cwd: dir, base: 'main', head: 'feature' });
  assert.deepEqual(errors, []);
  assert.ok(report);
  assert.equal(report!.schema, GUARD_SCHEMA);
  assert.equal(report!.baseline.relation, 'ahead');
  assert.equal(report!.baseline.behind, 0);
  assert.equal(report!.findings.length, 0);
  assert.equal(report!.ok, true);
});

test('branch-guard：分支落后 main 时阻断，并列出落后阈值', async () => {
  const { dir, commit } = makeRepo();
  commit('a.txt', 'base\n', 'base');
  sh(dir, ['checkout', '-b', 'feature']);
  commit('b.txt', 'feature\n', 'feature work');
  sh(dir, ['checkout', 'main']);
  commit('c.txt', 'main only\n', 'main advances');
  const { report } = await runGuard({ cwd: dir, base: 'main', head: 'feature' });
  assert.ok(report);
  assert.equal(report!.baseline.relation, 'diverged');
  assert.equal(report!.baseline.behind, 1);
  const behind = report!.findings.find((f) => f.code === 'BRANCH_BEHIND');
  assert.ok(behind, '应报分支落后');
  assert.equal(behind!.severity, 'error');
  assert.ok(behind!.details?.some((line) => line.includes('main advances')));
  assert.equal(report!.ok, false);

  // 放宽阈值后落后项不再阻断（但重叠/冲突仍按实际判定）
  const relaxed = await runGuard({ cwd: dir, base: 'main', head: 'feature', maxBehind: 5 });
  assert.equal(relaxed.report!.findings.some((f) => f.code === 'BRANCH_BEHIND'), false);
  assert.equal(relaxed.report!.ok, true);
});

test('branch-guard：双方改动同一文件时报告重叠与合并冲突', async () => {
  const { dir, commit } = makeRepo();
  commit('shared.txt', 'line1\n', 'base');
  sh(dir, ['checkout', '-b', 'feature']);
  fs.writeFileSync(path.join(dir, 'shared.txt'), 'branch line\n');
  sh(dir, ['add', 'shared.txt']);
  sh(dir, ['commit', '-m', 'branch edits shared']);
  sh(dir, ['checkout', 'main']);
  fs.writeFileSync(path.join(dir, 'shared.txt'), 'main line\n');
  sh(dir, ['add', 'shared.txt']);
  sh(dir, ['commit', '-m', 'main edits shared']);

  const { report } = await runGuard({ cwd: dir, base: 'main', head: 'feature' });
  assert.ok(report);
  const overlap = report!.findings.find((f) => f.code === 'OVERLAP_WITH_MAIN');
  assert.ok(overlap, '应报与主线重叠');
  assert.equal(overlap!.severity, 'error');
  assert.deepEqual(overlap!.details, ['shared.txt']);
  const conflict = report!.findings.find((f) => f.code === 'MERGE_CONFLICT');
  assert.ok(conflict, '应报合并试算冲突');
  assert.deepEqual(conflict!.details, ['shared.txt']);
  assert.equal(report!.ok, false);
});

test('branch-guard：非重叠落后分支不报重叠，但落后项阻断', async () => {
  const { dir, commit } = makeRepo();
  commit('a.txt', 'base\n', 'base');
  sh(dir, ['checkout', '-b', 'feature']);
  commit('b.txt', 'feature\n', 'feature work');
  sh(dir, ['checkout', 'main']);
  commit('c.txt', 'main only\n', 'main advances');
  const { report } = await runGuard({ cwd: dir, base: 'main', head: 'feature' });
  const codes = report!.findings.map((f) => f.code);
  assert.ok(codes.includes('BRANCH_BEHIND'));
  assert.equal(codes.includes('OVERLAP_WITH_MAIN'), false);
  assert.equal(codes.includes('MERGE_CONFLICT'), false);
});

test('branch-guard：detectMergeConflicts 对无冲突分支返回空列表', () => {
  const { dir, commit } = makeRepo();
  commit('a.txt', 'base\n', 'base');
  sh(dir, ['checkout', '-b', 'feature']);
  commit('b.txt', 'feature\n', 'feature work');
  const result = detectMergeConflicts(dir, 'main', 'feature');
  assert.equal(result.supported, true);
  assert.deepEqual(result.conflicts, []);
});

test('branch-guard：intersectClaims 返回共享文件并按 PR 编号排序', () => {
  const conflicts = intersectClaims(
    ['a.ts', 'b.ts', 'c.ts'],
    [
      { pr: 9, files: ['x.ts', 'b.ts'] },
      { pr: 3, files: ['a.ts', 'c.ts', 'b.ts'] },
      { pr: 5, files: ['z.ts'] },
    ],
  );
  assert.deepEqual(conflicts, [
    { pr: 3, files: ['a.ts', 'b.ts', 'c.ts'] },
    { pr: 9, files: ['b.ts'] },
  ]);
  assert.deepEqual(intersectClaims([], [{ pr: 1, files: ['a.ts'] }]), []);
});

test('branch-guard：listOpenPrChanges 排除自身并读取其他 PR 改动文件', async () => {
  const requests: string[] = [];
  const fakeFetch = (async (url: string) => {
    requests.push(url);
    if (url.includes('/pulls?state=open')) {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { number: 7, head: { sha: 'ownsha' } },
          { number: 8, head: { sha: 'othersha' } },
        ],
      } as Response;
    }
    if (url.includes('/pulls/8/files')) {
      return {
        ok: true,
        status: 200,
        json: async () => [{ filename: 'platform/tools/x.ts' }, { filename: 'README.md' }],
      } as Response;
    }
    return { ok: false, status: 404, json: async () => [] } as Response;
  }) as unknown as typeof fetch;
  const { others, errors } = await listOpenPrChanges({
    token: 't',
    repository: 'qinglixiong/kaiwu',
    ownPr: 7,
    ownHeadSha: 'ownsha',
    fetchImpl: fakeFetch,
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(others, [{ pr: 8, files: ['platform/tools/x.ts', 'README.md'] }]);
  assert.equal(requests.some((url) => url.includes('/pulls/7/files')), false);
});

test('branch-guard：checkPrs 无凭据时只给出跳过警告，不阻断', async () => {
  const { dir, commit } = makeRepo();
  commit('a.txt', 'base\n', 'base');
  const { report } = await runGuard({ cwd: dir, base: 'main', head: 'main', checkPrs: true, env: {} });
  assert.ok(report);
  const skipped = report!.findings.find((f) => f.code === 'SKIPPED');
  assert.ok(skipped);
  assert.equal(skipped!.severity, 'warn');
  assert.equal(report!.ok, true);
});

test('branch-guard：无法解析基线引用时返回环境错误', async () => {
  const { dir, commit } = makeRepo();
  commit('a.txt', 'base\n', 'base');
  const { report, errors } = await runGuard({ cwd: dir, base: 'no-such-ref', head: 'main' });
  assert.equal(report, null);
  assert.ok(errors[0]?.includes('no-such-ref'));
});

test('branch-guard：parseCli 校验 --max-behind 与 --pr 数值', () => {
  assert.equal(parseCli(['--max-behind', 'abc']).error?.includes('--max-behind'), true);
  assert.equal(parseCli(['--pr', '0']).error?.includes('--pr'), true);
  assert.equal(parseCli(['--unknown']).error?.includes('未知参数'), true);
  assert.deepEqual(parseCli(['--base', 'origin/main', '--max-behind', '2', '--check-prs', '--pr', '12', '--json']), {
    base: 'origin/main',
    maxBehind: 2,
    checkPrs: true,
    prNumber: 12,
    json: true,
  });
});

test('branch-guard：真实仓库以 HEAD 为基线可通过', async () => {
  const { report } = await runGuard({ cwd: GUARD_REPO_ROOT, base: 'HEAD', head: 'HEAD' });
  assert.ok(report);
  assert.equal(report!.baseline.relation, 'same');
  assert.equal(report!.ok, true);
});