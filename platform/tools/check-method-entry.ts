#!/usr/bin/env node
/**
 * 方法入口自检：入口层的两种失效都不可见，所以必须机器判。
 *
 *   1. 仓库里改了入口，本机安装的技能副本没同步 —— 技能加载的还是旧语义。
 *      这个洞真实发生过一次：仓库 kaiwu-mode 已是新版，本机 .user_skills 里还是旧版。
 *   2. 中间层名目被重新发明，偏离上游词汇 —— 用户为此纠正过三次
 *      （「五道 / 四块」这类词，pstack 原文里一个都没有）。
 *
 * 判定只看文件内容，秒级，不依赖模型，也不是门禁。
 *
 * 用法：
 *   node platform/tools/check-method-entry.ts
 *   KAIWU_SKILLS_DIR=<dir> node platform/tools/check-method-entry.ts   # 指定安装目录
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../..');

/** 每份入口必须出现的上游原词，缺一个说明这层被改写或退化了。 */
const REQUIRED_TERMS: ReadonlyArray<{ file: string; terms: readonly string[] }> = [
  {
    file: 'platform/method/kaiwu-mode/SKILL.md',
    terms: [
      'in-your-own-words',
      'Definition of Done',
      'Specification by Example',
      'reframe',
      'sharpen',
      'poteto-mode',
      'opening-a-pr',
      'figure-it-out',
    ],
  },
  { file: 'platform/method/ADAPTER.md', terms: ['操作者背景差异'] },
  { file: 'AGENTS.md', terms: ['复述', '完工定义', '验收例子', 'reframe', 'sharpen'] },
];

/** 自编中间层名目或已退役旧方法分级，出现在任何入口都算偏离上游。 */
const BANNED_TERMS = ['五道', '四块', '进门四道', '进门五道', 'KAES', '九维', 'D0–D4', 'T0–T4'];

export interface Issue {
  file: string;
  kind: 'missing-term' | 'banned-term' | 'installed-stale' | 'missing-file';
  detail: string;
}

function defaultSkillsDir(): string {
  return path.join(os.homedir(), 'Library/Application Support/Doubao/Default/.doubao/agent_mode/workspace/.user_skills');
}

/** 扫描仓库入口与安装副本，返回问题清单。纯只读。 */
export function findEntryIssues(repoRoot: string, skillsDir?: string): Issue[] {
  const issues: Issue[] = [];

  for (const entry of REQUIRED_TERMS) {
    const abs = path.join(repoRoot, entry.file);
    if (!fs.existsSync(abs)) {
      issues.push({ file: entry.file, kind: 'missing-file', detail: '入口文件不存在' });
      continue;
    }
    const source = fs.readFileSync(abs, 'utf8');
    for (const term of entry.terms) {
      if (!source.includes(term)) {
        issues.push({ file: entry.file, kind: 'missing-term', detail: `缺少上游原词「${term}」` });
      }
    }
    for (const banned of BANNED_TERMS) {
      if (source.includes(banned)) {
        issues.push({ file: entry.file, kind: 'banned-term', detail: `出现自编名目「${banned}」` });
      }
    }
  }

  const dir = skillsDir ?? defaultSkillsDir();
  const repoEntry = path.join(repoRoot, 'platform/method/kaiwu-mode/SKILL.md');
  const installed = path.join(dir, 'kaiwu-mode/SKILL.md');
  if (fs.existsSync(installed) && fs.existsSync(repoEntry)) {
    if (fs.readFileSync(installed, 'utf8') !== fs.readFileSync(repoEntry, 'utf8')) {
      issues.push({
        file: installed,
        kind: 'installed-stale',
        detail: '本机安装副本与仓库不一致：技能加载的还是旧语义',
      });
    }
  }

  return issues;
}

function main(): void {
  const started = Date.now();
  const issues = findEntryIssues(REPO_ROOT, process.env.KAIWU_SKILLS_DIR);
  const ms = Date.now() - started;

  if (issues.length === 0) {
    console.log(`✓ 方法入口自检通过（${ms}ms）：上游原词齐全、无自编名目、安装副本与仓库一致`);
    return;
  }

  console.error(`✗ 方法入口自检失败（${issues.length} 项，${ms}ms）：`);
  for (const issue of issues) {
    console.error(`  - [${issue.kind}] ${issue.file}`);
    console.error(`    ${issue.detail}`);
  }
  process.exit(1);
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
