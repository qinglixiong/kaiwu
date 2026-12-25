#!/usr/bin/env node
// 门禁 R-GOV-26：工区与分支收口卫生（本地闸；判据只读 git 结构与登记表，不维护白黑名单/词表）
// 失败模式（2026-12-24 实证）：并行施工按「一域一分支一 worktree」建了 21 个桌面工区，分支早已合入 main
//   却没人收口，工区与分支长期堆在桌面；原收口硬闸退役后仅剩文档口头约定，等于没守。
// 判据（结构）：
//   1) STALE_WORKTREE：worktree 挂在的分支已合入 main（merge-base --is-ancestor）→ 必须收口；
//   2) STALE_BRANCH：本地分支已合入 main 但分支还在 → 必须收口；
//   3) 未合入 main 的 worktree/分支：必须在 .local/parallel/worktrees.json 登记 owner/card/due（未过期），否则 UNREGISTERED/EXPIRED；
//   4) detached HEAD 的游离工区不属并行工区体系，只提示不阻断。
// 收口动作统一走：node platform/quality/J06_scripts/脚本/收口分支.mjs <分支>
// 出处：规则清单.md R-GOV-26；门禁元数据.json rules.R-GOV-26（2026-12-24 桌面 21 个工区残留实证）
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../../../..');
const repoRoot = path.resolve(platformRoot, '..');
const REGISTRY_REL = '.local/parallel/worktrees.json';
const CLOSE_CMD = 'node platform/quality/J06_scripts/脚本/收口分支.mjs <分支>';

const git = (cwd, args) => spawnSync('git', args, { cwd, encoding: 'utf8' });
const today = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

function parseWorktrees() {
  const r = git(repoRoot, ['worktree', 'list', '--porcelain']);
  if (r.status !== 0) return [];
  const list = [];
  let cur = null;
  for (const line of String(r.stdout || '').split('\n')) {
    if (line.startsWith('worktree ')) {
      cur = { path: line.slice('worktree '.length).trim(), branch: '', detached: false };
      list.push(cur);
    } else if (cur && line.startsWith('branch refs/heads/')) cur.branch = line.slice('branch refs/heads/'.length).trim();
    else if (cur && line === 'detached') cur.detached = true;
  }
  return list;
}

function loadRegistry(errors, notes) {
  const file = path.join(repoRoot, REGISTRY_REL);
  if (!fs.existsSync(file)) return new Map();
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
    errors.push(`登记表不是合法 JSON：${REGISTRY_REL}（${e.message}）`);
    return new Map();
  }
  const items = Array.isArray(raw?.items) ? raw.items : [];
  const map = new Map();
  for (const it of items) {
    const branch = String(it?.branch || '').trim();
    if (!branch) { errors.push(`登记表有缺 branch 的条目：${JSON.stringify(it)}`); continue; }
    map.set(branch, it);
    const missing = ['owner', 'card', 'due'].filter((k) => !String(it?.[k] || '').trim());
    if (missing.length) errors.push(`登记无效（${branch}）：缺 ${missing.join('/')}`);
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(it.due)) errors.push(`登记无效（${branch}）：due 须为 YYYY-MM-DD，实际 ${it.due}`);
    else if (it.due < today()) errors.push(`登记过期（${branch}）：due ${it.due} 已过，处理后收口或改期并写明原因`);
  }
  return map;
}

const errors = [];
const notes = [];
const inside = git(repoRoot, ['rev-parse', '--is-inside-work-tree']);
if (inside.status !== 0 || inside.stdout.trim() !== 'true') {
  console.log('工区卫生：非 git 工作区，跳过');
  process.exit(0);
}

const worktrees = parseWorktrees();
const mainEntry = worktrees[0];
const mainPath = mainEntry ? mainEntry.path : repoRoot;
const registry = loadRegistry(errors, notes);
const dirtyCount = (p) => {
  const r = git(p, ['status', '--porcelain']);
  return r.status === 0 ? String(r.stdout || '').split('\n').filter(Boolean).length : -1;
};
const isMerged = (branch) => git(mainPath, ['merge-base', '--is-ancestor', branch, 'main']).status === 0;

/* 1) worktree 收口状态 */
const liveBranches = new Set();
for (const wt of worktrees.slice(1)) {
  if (wt.detached || !wt.branch) { notes.push(`游离工区（detached HEAD）不在并行工区体系：${wt.path}`); continue; }
  liveBranches.add(wt.branch);
  if (isMerged(wt.branch)) {
    const n = dirtyCount(wt.path);
    const dirtyHint = n > 0 ? `，且工作区有 ${n} 项未提交改动（先归因：要留的提交合入 main，确认丢弃加 --discard）` : '';
    errors.push(`STALE_WORKTREE：分支 ${wt.branch} 已合入 main 但工区还在 ${wt.path}${dirtyHint} → 跑 ${CLOSE_CMD}`);
  } else if (!registry.has(wt.branch)) {
    errors.push(`UNREGISTERED：未合并工区 ${wt.branch}（${wt.path}）未登记主人/卡号/到期 → 在 ${REGISTRY_REL} 的 items 补 {branch, owner, card, due}，或合并后收口`);
  }
}

/* 2) 本地分支收口状态（跳过 main 与主树当前分支） */
const cur = git(mainPath, ['rev-parse', '--abbrev-ref', 'HEAD']);
const mainBranch = cur.status === 0 ? cur.stdout.trim() : 'main';
const brs = git(mainPath, ['for-each-ref', '--format=%(refname:short)', 'refs/heads/']);
for (const b of String(brs.stdout || '').split('\n').map((s) => s.trim()).filter(Boolean)) {
  if (b === 'main' || b === mainBranch) continue;
  if (isMerged(b)) {
    if (!liveBranches.has(b)) errors.push(`STALE_BRANCH：本地分支 ${b} 已合入 main 但仍存在 → 跑 ${CLOSE_CMD}`);
  } else if (!liveBranches.has(b) && !registry.has(b)) {
    errors.push(`UNREGISTERED：未合并分支 ${b} 未登记主人/卡号/到期 → 在 ${REGISTRY_REL} 的 items 补 {branch, owner, card, due}`);
  }
}

if (errors.length) {
  console.error('✗ 工区与分支收口卫生 未通过（R-GOV-26）：');
  for (const e of errors) console.error(' - ' + e);
  for (const n of notes) console.error(' · ' + n);
  process.exit(1);
}
const live = worktrees.length - 1;
console.log(`工区卫生：${live} 个 worktree / 未合并已登记 ${registry.size} 条 / 已合并残留 0`);
for (const n of notes) console.log(' · ' + n);