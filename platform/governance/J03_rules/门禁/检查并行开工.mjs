#!/usr/bin/env node
// 门禁 R-GOV-20：并行开工与派工纪律（防「镀了并行的壳、没有并行的隔离」）
//   1) 流程条款锚点：子代理/teammates 等同独立会话、禁止口头简派与同工作区直派多写者；
//   2) 并行模式（KAIWU_PARALLEL=1 或存在 wave1/* 分支）：
//      - 施工者须在独立 worktree 或 wave1/* 分支上（§二 一域一分支一 worktree）；
//      - 并行分支只交源，不得暂存 projects/console/out/** 派生产物（§五）；
//      - 非治理 wave1/* 分支不得触碰共享源（§三 共享源单写者）。
// 用法：node governance/J03_rules/门禁/检查并行开工.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../..');
const repoRoot = path.dirname(platformRoot);
const errors = [];
const warnings = [];
const read = (p) => fs.readFileSync(path.join(platformRoot, p), 'utf8');

/* 条款锚点唯一真源＝门禁元数据.json（按 parallel 分组派生） */
const ANCHORS = JSON.parse(read('governance/J03_rules/门禁元数据.json'))
  .anchors.filter((a) => a.groups.includes('parallel')).map((a) => [a.file, a.needle]);
for (const [file, needle] of ANCHORS) {
  if (!fs.existsSync(path.join(platformRoot, file))) errors.push(`并行流程载体缺失：${file}`);
  else if (!read(file).includes(needle)) errors.push(`${file} 缺并行开工硬条款「${needle}」（R-GOV-20）`);
}

// 共享源单写者集合（§三）
const SHARED = [
  'governance/J02_docs/分层标准.md',
  'governance/J02_docs/承载点登记.json',
  'governance/J03_rules/规则清单.md',
  'governance/J03_rules/门禁/',
  'shell.config.mjs',
  'package.json',
  'projects/console/out/',
];
const isShared = (f) => SHARED.some((s) => f === s || f.startsWith(s));

function git(args) {
  try {
    return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { return null; }
}

const dir = git(['rev-parse', '--absolute-git-dir']);
const common = git(['rev-parse', '--git-common-dir']);
const branch = git(['branch', '--show-current']);
// git 在 repoRoot 下可能返回相对路径，必须以 repoRoot 为基准解析（统一门禁子进程 cwd 为 platform/）
const inWorktree = Boolean(dir && common && path.resolve(repoRoot, dir) !== path.resolve(repoRoot, common));
// 当前工作区处于并行施工态，才要求 worktree/分支隔离；历史 wave1/* 分支只做分支纪律核验。
// 例外：治理者在独立 worktree 的 main 上做合并收口（main worktree 可能被其它会话占用），
// 此时 main 本身就是串行整合点，允许暂存派生产物；主工作区与普通并行分支仍照常受约束。
const mainIntegration = branch === 'main';
const parallel = process.env.KAIWU_PARALLEL === '1' || /^wave1\//.test(branch || '') || (inWorktree && !mainIntegration);

if (parallel) {
  if (dir && common && !inWorktree && !/^wave1\//.test(branch || '')) {
    errors.push(`并行施工未开独立 worktree 或 wave1/* 分支（当前分支 ${branch || 'detached'}；§二 一域一分支一 worktree）`);
  }
  const staged = git(['diff', '--cached', '--name-only'])?.split('\n').filter(Boolean) ?? [];
  const stagedOut = staged.filter((f) => f.startsWith('projects/console/out/'));
  if (stagedOut.length) errors.push(`并行分支暂存了派生产物 ${stagedOut.length} 项（§五 并行分支只交源，产物由治理合并时统一重生成；诊断 branch=${branch || 'detached'} worktree=${inWorktree} env=${process.env.KAIWU_PARALLEL ?? '-'}）`);
}

// 只审当前施工分支的共享源纪律；其它并行分支由 PR Checks / CODEOWNERS 在合并时守（R-GOV-12），
// 避免当前会话对别人在途分支误判红。
if (/^wave1\//.test(branch || '') && !/^wave1\/(governance|治理)/.test(branch)) {
  const files = git(['diff', '--name-only', 'HEAD...' + branch])?.split('\n').filter(Boolean) ?? [];
  const bad = files.filter(isShared);
  if (bad.length) errors.push(`并行分支 ${branch} 触碰共享源 ${bad.length} 项（§三 共享源单写者）：${bad.slice(0, 3).join('、')}`);
}
if (!dir) warnings.push('git 不可用，跳过并行分支/worktree 运行时核验（仅完成流程条款锚点检查）');

if (errors.length) {
  console.error(`并行开工检查失败（${errors.length} 项）：`);
  for (const e of errors) console.error(`  ✗ ${e}`);
  process.exit(1);
}
for (const w of warnings) console.warn(`  ! ${w}`);
console.log(`并行开工检查通过：派工硬条款在位${parallel ? '，worktree/产物/共享源纪律合规' : '（当前非并行模式）'}`);
