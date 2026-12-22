#!/usr/bin/env node
// R-GOV-25 合并就绪（只读）：分支不落后 main、与 main 无合并冲突、不与其它分支 claim 范围重叠
//   - 在 main 分支 / 非 git 目录 / 无 main 引用时跳过，不误报。
//   - 用法：node governance/J03_rules/门禁/检查合并就绪.mjs [--self-test]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { listJsonFiles, readJsonSafe, patternsOverlap } from './lib/parallel.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../..');
const repoRoot = path.resolve(platformRoot, '..');

const git = (cwd, args) => spawnSync('git', args, { cwd, encoding: 'utf8' });

export function checkRepo(cwd, claimsDir) {
  const errs = [];
  const wt = git(cwd, ['rev-parse', '--is-inside-work-tree']);
  if (wt.status !== 0 || wt.stdout.trim() !== 'true') return { errs, skipped: '非 git 工作树' };
  const br = git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const branch = br.status === 0 ? br.stdout.trim() : '';
  if (!branch || branch === 'main' || branch === 'HEAD') return { errs, skipped: `当前分支 ${branch || '?'}（无需合并就绪检查）` };
  const hasMain = git(cwd, ['rev-parse', '--verify', '--quiet', 'main']);
  if (hasMain.status !== 0) return { errs, skipped: '无 main 引用' };

  const behind = Number(git(cwd, ['rev-list', '--count', 'HEAD..main']).stdout.trim() || 0);
  if (behind > 0) errs.push(`STALE_BASE：当前分支落后 main ${behind} 个提交，先 rebase/merge main 并复跑受影响测试`);

  const mt = git(cwd, ['merge-tree', '--write-tree', '--name-only', 'main', 'HEAD']);
  if (mt.status === 1) {
    const lines = (mt.stdout || '').split('\n').slice(1).filter((l) => l && !/^[0-9a-f]{40}$/.test(l)).slice(0, 12);
    errs.push(`MERGE_CONFLICT：与 main 存在合并冲突${lines.length ? '（' + lines.join(', ') + '）' : ''}`);
  }

  // 与其它分支 claim 的范围重叠（仅提示/报红于有 claim 的并行场景）
  try {
    const claims = listJsonFiles(claimsDir).map((f) => readJsonSafe(f)).filter((r) => r.ok).map((r) => r.value);
    const mine = claims.filter((c) => c.branch === branch || path.resolve(String(c.worktree || '')) === cwd);
    const others = claims.filter((c) => !mine.includes(c));
    for (const o of others) {
      for (const ma of mine) {
        for (const a of ma.allowed_paths || []) {
          for (const b of o.allowed_paths || []) {
            if (patternsOverlap(a, b)) errs.push(`OVERLAP_CLAIM：${ma.claim_id} 与 ${o.claim_id}（分支 ${o.branch}）范围重叠（${a} ↔ ${b}），合并前需治理裁决`);
          }
        }
      }
    }
  } catch { /* claim 读取失败由 检查并行范围 报红 */ }
  return { errs, skipped: null, branch, behind };
}

export function selfTest() {
  const errs = [];
  const ok = (cond, msg) => { if (!cond) errs.push(msg); };
  ok(patternsOverlap('platform/design-system/**', 'platform/design-system/A10/x.mjs'), '前缀/通配应判重叠');
  ok(!patternsOverlap('platform/design-system/**', 'platform/host/**'), '无关目录不应判重叠');
  ok(patternsOverlap('AGENTS.md', 'AGENTS.md'), '同文件应判重叠');

  // 临时 git 仓：制造 main 与分支同文件冲突
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kw-merge-'));
  try {
    const run = (args) => execFileSync('git', args, { cwd: tmp, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    run(['init', '-q', '-b', 'main']); run(['config', 'user.email', 't@t']); run(['config', 'user.name', 't']);
    fs.writeFileSync(path.join(tmp, 'a.txt'), 'base\n'); run(['add', '.']); run(['commit', '-qm', 'base']);
    run(['checkout', '-qb', 'wave1/x']);
    fs.writeFileSync(path.join(tmp, 'a.txt'), 'branch\n'); run(['commit', '-qam', 'branch']);
    run(['checkout', '-q', 'main']);
    fs.writeFileSync(path.join(tmp, 'a.txt'), 'main\n'); run(['commit', '-qam', 'main']);
    run(['checkout', '-q', 'wave1/x']);
    const r = checkRepo(tmp, path.join(tmp, '.local/parallel/claims'));
    ok(r.errs.some((e) => e.startsWith('MERGE_CONFLICT')), `应检出合并冲突，实际：${JSON.stringify(r.errs)}`);
    ok(r.errs.some((e) => e.startsWith('STALE_BASE')), '应检出落后 main');
  } catch (e) {
    errs.push('临时 git 仓测试异常：' + e.message);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  if (errs.length) { console.error('✗ 检查合并就绪 --self-test 失败：'); for (const e of errs) console.error(' - ' + e); process.exit(1); }
  console.log('✓ 检查合并就绪 --self-test 通过（重叠判定/冲突检出/落后检出 5 例）');
}


if (process.argv.includes('--self-test')) { selfTest(); process.exit(0); }

const claimsDir = path.join(repoRoot, '.local/parallel/claims');
const r = checkRepo(repoRoot, claimsDir);
if (r.skipped) {
  console.log(`✓ R-GOV-25 合并就绪：跳过（${r.skipped}）`);
  process.exit(0);
}
if (r.errs.length) {
  console.error('✗ R-GOV-25 合并就绪未通过：');
  for (const e of r.errs) console.error(' - ' + e);
  process.exit(1);
}
console.log(`✓ R-GOV-25 合并就绪：分支 ${r.branch} 不落后 main、与 main 无合并冲突、无 claim 范围重叠`);
