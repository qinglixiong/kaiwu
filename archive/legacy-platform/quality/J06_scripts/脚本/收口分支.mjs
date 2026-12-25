#!/usr/bin/env node
// R-GOV-26 收口分支：合并后的收口只用一条命令
//   确认已进 main → 移除该分支的 worktree → 删本地分支 → 删远端分支（若存在）→ 清登记
// 用法：node quality/J06_scripts/脚本/收口分支.mjs <分支名> [--discard]
//   --discard 工区有未提交改动时强制移除（仅在确认改动不要了/已归因后使用）
// 约束：本命令不做合并；未合入 main 的分支直接拒绝（先合入 main、跑门禁与产物提交、push，再收口）。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../../..');
const REGISTRY = path.join(repoRoot, '.local/parallel/worktrees.json');

const args = process.argv.slice(2);
const branch = args.find((a) => !a.startsWith('-'));
const discard = args.includes('--discard');
if (!branch) {
  console.error('用法：node platform/quality/J06_scripts/脚本/收口分支.mjs <分支名> [--discard]');
  process.exit(2);
}

const git = (cwd, a) => spawnSync('git', a, { cwd, encoding: 'utf8' });
const fail = (msg) => { console.error('✗ ' + msg); process.exit(1); };

function parseWorktrees() {
  const r = git(repoRoot, ['worktree', 'list', '--porcelain']);
  if (r.status !== 0) return [];
  const list = [];
  let cur = null;
  for (const line of String(r.stdout || '').split('\n')) {
    if (line.startsWith('worktree ')) { cur = { path: line.slice('worktree '.length).trim(), branch: '' }; list.push(cur); }
    else if (cur && line.startsWith('branch refs/heads/')) cur.branch = line.slice('branch refs/heads/'.length).trim();
  }
  return list;
}

const worktrees = parseWorktrees();
const mainPath = worktrees[0] ? worktrees[0].path : repoRoot;
const curBranch = (git(mainPath, ['rev-parse', '--abbrev-ref', 'HEAD']).stdout || '').trim();
if (branch === 'main' || branch === curBranch) fail(`不能收口主仓当前分支 ${branch}`);

if (git(mainPath, ['show-ref', '--verify', '--quiet', `refs/heads/${branch}`]).status !== 0) {
  fail(`本地不存在分支 ${branch}`);
}
if (git(mainPath, ['merge-base', '--is-ancestor', branch, 'main']).status !== 0) {
  fail(`${branch} 还没合入 main：先合入 main、跑门禁与产物提交并 push，再执行本命令收口`);
}

const steps = [];

/* 1) 移除 worktree */
const wt = worktrees.find((w) => w.branch === branch);
if (wt) {
  const st = git(wt.path, ['status', '--porcelain']);
  const dirty = String(st.stdout || '').split('\n').filter(Boolean);
  if (dirty.length && !discard) {
    const preview = dirty.slice(0, 5).join('；');
    fail(`工区 ${wt.path} 有 ${dirty.length} 项未提交改动（${preview}${dirty.length > 5 ? ' 等' : ''}）——先归因：要留的改动提交并合入 main，确认丢弃的加 --discard`);
  }
  const rm = git(mainPath, ['worktree', 'remove', ...(discard ? ['--force'] : []), wt.path]);
  if (rm.status !== 0) fail(`worktree remove 失败：${(rm.stderr || '').trim()}`);
  steps.push(`工区已移除：${wt.path}${discard && dirty.length ? `（丢弃未提交改动 ${dirty.length} 项）` : ''}`);
}

/* 2) 删本地分支（-d：只有已合并才删得掉，防误删） */
const del = git(mainPath, ['branch', '-d', branch]);
if (del.status !== 0) fail(`删除本地分支失败：${(del.stderr || del.stdout || '').trim()}`);
steps.push('本地分支已删');

/* 3) 删远端分支（存在才删） */
const remote = git(mainPath, ['ls-remote', '--heads', 'origin', `refs/heads/${branch}`]);
if (/refs\/heads\//.test(String(remote.stdout || ''))) {
  const push = git(mainPath, ['push', 'origin', '--delete', branch]);
  if (push.status !== 0) fail(`删除远端分支失败：${(push.stderr || '').trim()}`);
  steps.push('远端分支已删');
} else steps.push('远端无此分支');

/* 4) 清登记 */
if (fs.existsSync(REGISTRY)) {
  try {
    const raw = JSON.parse(fs.readFileSync(REGISTRY, 'utf8'));
    const items = Array.isArray(raw?.items) ? raw.items : [];
    const kept = items.filter((it) => String(it?.branch || '').trim() !== branch);
    if (kept.length !== items.length) {
      fs.writeFileSync(REGISTRY, JSON.stringify({ ...raw, items: kept }, null, 2) + '\n');
      steps.push('登记已清');
    }
  } catch { steps.push('登记表无法解析，未清（请手动检查）'); }
}

console.log(`✓ 已收口：${branch}`);
for (const s of steps) console.log(`  - ${s}`);