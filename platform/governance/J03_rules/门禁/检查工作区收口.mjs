#!/usr/bin/env node
// 门禁 R-GOV-26：工作区收口与在途工作不悬空（收口边界 L1 不变量）
// 失败模式（2026-12-23 实证）：多个会话在同一 main 工作区连积未提交改动，另一条并行线推进并推送
//   origin/main；本地对齐主线时整批改动只能挪进 WIP 备份分支，成果与主线分叉、可能遗漏或被误合并。
// 判据（只读、离线；不改变工作树）：
//   1) 静态：规则清单/R-GOV-26、交付流程「在途不悬空」、并行交付技能「WIP 备份不是合并源」在位；
//   2) STALE_DIRTY_MAIN（硬红）：当前在 main 且本地落后 origin/main，同时工作区有未提交/未跟踪改动
//      → 先提交到任务分支或建 WIP 备份并登记，再对齐主线；禁止在脏主干上直接 fast-forward/merge；
//   3) DIRTY_WORKTREE（--close 硬红）：收口（全量检查）边界工作区必须干净，先提交到任务分支再重跑；
//      过程调试用 --fast/--affected；KAIWU_ALLOW_DIRTY=1 仅允许过程调试且必须在汇报中注明；
//   4) 观察（L3，不阻断）：未提交数量、落后距离、未合并分支（backup/* wip/* 须登记主人/整合卡/到期）。
// 跳过：KAIWU_PRECOMMIT=1（pre-commit 工作树允许在途改动）；非 git 工作区。
// 用法：node governance/J03_rules/门禁/检查工作区收口.mjs [--close] [--self-test]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../..');
const repoRoot = path.resolve(platformRoot, '..');

const ANCHORS = [
  ['governance/J03_rules/规则清单.md', 'R-GOV-26'],
  ['governance/J04_skills/流程/交付与复盘流程.md', '在途不悬空'],
  ['governance/J04_skills/技能/多代理并行交付/SKILL.md', 'WIP 备份不是合并源'],
];

const git = (cwd, args) => spawnSync('git', args, { cwd, encoding: 'utf8' });
const lines = (s) => String(s || '').split('\n').map((l) => l.trim()).filter(Boolean);

export function checkRepo(cwd, { close = false } = {}) {
  const errors = [];
  const notes = [];
  const inside = git(cwd, ['rev-parse', '--is-inside-work-tree']);
  if (inside.status !== 0 || inside.stdout.trim() !== 'true') return { errors, notes, skipped: '非 git 工作区' };

  const br = git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const branch = br.status === 0 ? br.stdout.trim() : '';
  const st = git(cwd, ['status', '--porcelain']);
  const dirtyList = st.status === 0 ? lines(st.stdout) : [];
  const dirty = dirtyList.length;
  const preview = dirtyList.slice(0, 4).map((l) => l.replace(/\s+/g, ' ')).join('；');

  const hasOriginMain = git(cwd, ['rev-parse', '--verify', '--quiet', 'origin/main']).status === 0;
  let behind = 0;
  if (hasOriginMain) {
    const r = git(cwd, ['rev-list', '--count', 'HEAD..origin/main']);
    behind = r.status === 0 ? Number(r.stdout.trim() || 0) : 0;
  }

  if (branch === 'main' && behind > 0 && dirty > 0) {
    errors.push(`STALE_DIRTY_MAIN：本地 main 落后 origin/main ${behind} 个提交且有 ${dirty} 项未提交/未跟踪改动（${preview}）——先把改动提交到任务分支或建 WIP 备份并登记，再对齐主线；禁止在脏主干上直接 fast-forward/merge`);
  }
  if (close && dirty > 0) {
    errors.push(`DIRTY_WORKTREE：收口边界工作区必须干净，当前有 ${dirty} 项未提交/未跟踪改动（${preview}）——先提交到任务分支（提交带分级标签）再重跑全量；过程调试用 --fast/--affected`);
  }

  if (dirty > 0 && !errors.length) {
    notes.push(`工作区有 ${dirty} 项未提交改动（过程态可接受；收口/交付前必须提交到任务分支或 WIP 登记）`);
  }
  if (branch === 'main' && behind > 0 && dirty === 0) {
    notes.push(`本地 main 落后 origin/main ${behind} 个提交（工作区干净，可直接对齐）`);
  }

  const unb = git(cwd, ['branch', '--no-merged', 'main', '--format=%(refname:short)']);
  const unmerged = unb.status === 0
    ? lines(unb.stdout).filter((n) => n !== 'main' && n !== branch && !n.startsWith('('))
    : [];
  if (unmerged.length) {
    notes.push(`未合并分支 ${unmerged.length} 个：${unmerged.slice(0, 8).join('、')}${unmerged.length > 8 ? ' 等' : ''}——须登记主人/任务/整合到期；backup/*、wip/* 仅作现场取证，不是合并源`);
  }
  return { errors, notes, branch, dirty, behind, unmerged };
}

export function selfTest() {
  const errs = [];
  const ok = (cond, msg) => { if (!cond) errs.push(msg); };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kw-close-'));
  try {
    const run = (args) => execFileSync('git', args, { cwd: tmp, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    run(['init', '-q', '-b', 'main']);
    run(['config', 'user.email', 't@t']);
    run(['config', 'user.name', 't']);
    fs.writeFileSync(path.join(tmp, 'a.txt'), 'base\n');
    run(['add', '.']);
    run(['commit', '-qm', 'base']);
    const base = run(['rev-parse', 'HEAD']).trim();
    run(['update-ref', 'refs/remotes/origin/main', base]);

    // 干净 + --close：通过
    let r = checkRepo(tmp, { close: true });
    ok(r.errors.length === 0, `干净工作区应通过，实际：${JSON.stringify(r.errors)}`);

    // 脏工作区：过程态只提示，--close 必须红
    fs.writeFileSync(path.join(tmp, 'a.txt'), 'dirty\n');
    fs.writeFileSync(path.join(tmp, 'new.txt'), 'untracked\n');
    r = checkRepo(tmp, { close: false });
    ok(r.errors.length === 0 && r.notes.some((n) => n.includes('未提交')), '脏工作区过程态应只提示');
    r = checkRepo(tmp, { close: true });
    ok(r.errors.some((e) => e.startsWith('DIRTY_WORKTREE')), '--close 脏工作区应报 DIRTY_WORKTREE');

    // 远端主线前进 + 本地脏 main：必须报 STALE_DIRTY_MAIN
    run(['checkout', '-qb', 'remote-line']);
    fs.writeFileSync(path.join(tmp, 'b.txt'), 'remote\n');
    run(['add', '.']);
    run(['commit', '-qm', 'remote advances']);
    const ahead = run(['rev-parse', 'HEAD']).trim();
    run(['update-ref', 'refs/remotes/origin/main', ahead]);
    run(['checkout', '-q', 'main']);
    fs.writeFileSync(path.join(tmp, 'c.txt'), 'main wip\n');
    r = checkRepo(tmp, { close: false });
    ok(r.errors.some((e) => e.startsWith('STALE_DIRTY_MAIN')), `应报 STALE_DIRTY_MAIN，实际：${JSON.stringify(r.errors)}`);
    ok(r.notes.some((n) => n.includes('remote-line')), '应列出未合并分支');

    // 提交后再脏检查解除危险态（模拟先提交到任务分支/WIP）
    run(['checkout', '-qb', 'wip/safe']);
    run(['add', '.']);
    run(['commit', '-qm', 'wip']);
    r = checkRepo(tmp, { close: true });
    ok(r.errors.length === 0, `提交到任务分支后应通过，实际：${JSON.stringify(r.errors)}`);
  } catch (e) {
    errs.push('临时 git 仓测试异常：' + e.message);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  if (errs.length) {
    console.error('✗ 检查工作区收口 --self-test 失败：');
    for (const e of errs) console.error(' - ' + e);
    process.exit(1);
  }
  console.log('✓ 检查工作区收口 --self-test 通过（干净/脏/落后脏/提交后 4 例）');
}

if (process.argv.includes('--self-test')) { selfTest(); process.exit(0); }

const errors = [];
for (const [file, needle] of ANCHORS) {
  const abs = path.join(platformRoot, file);
  if (!fs.existsSync(abs) || !fs.readFileSync(abs, 'utf8').includes(needle)) {
    errors.push(`条款锚点缺失：${file} 缺「${needle}」（R-GOV-26）`);
  }
}

if (process.env.KAIWU_PRECOMMIT === '1') {
  if (errors.length) {
    console.error('✗ R-GOV-26 工作区收口未通过：');
    for (const e of errors) console.error(' - ' + e);
    process.exit(1);
  }
  console.log('✓ R-GOV-26 工作区收口：pre-commit 跳过（工作树允许在途改动，锚点在位）');
  process.exit(0);
}

const allowDirty = process.env.KAIWU_ALLOW_DIRTY === '1';
const close = process.argv.includes('--close') && !allowDirty;
const r = checkRepo(repoRoot, { close });
errors.push(...r.errors);
for (const n of r.notes) console.log(`  · ${n}`);
if (allowDirty && r.dirty) console.log('  · KAIWU_ALLOW_DIRTY=1：仅过程调试放行，收口/汇报必须提交后再跑全量');

if (errors.length) {
  console.error('✗ R-GOV-26 工作区收口未通过：');
  for (const e of errors) console.error(' - ' + e);
  if (r.branch === 'main' && r.dirty > 0) {
    console.error('  修法：git switch -c <任务分支>（或 git switch -c wip/<日期>-<域>）→ git add <自己的文件> → git commit → 再对齐/重跑全量；禁止 reset --hard / clean -fd / 覆盖他人改动');
  }
  process.exit(1);
}
console.log(`✓ R-GOV-26 工作区收口：分支 ${r.branch || '?'} 工作区干净${r.notes.length ? `（观察 ${r.notes.length} 条）` : ''}`);
