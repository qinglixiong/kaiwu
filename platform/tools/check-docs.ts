#!/usr/bin/env node
/**
 * 文档检查：只校验入口文档与 Markdown 相对链接。
 * - 核心入口文档存在，根 README 链接到架构与治理索引，CLAUDE.md 只转发 AGENTS.md；
 * - 全仓 Markdown（跳过 archive/、生成目录与依赖目录）的相对链接均可解析。
 * 不限制新增文档，不做文件白名单、ADR 编号或主题权威登记表校验。
 *
 * 用法：npm run check:docs 或 node platform/tools/check-docs.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(here, '../..');

const REQUIRED = [
  'README.md',
  'AGENTS.md',
  'CLAUDE.md',
  'CHANGELOG.md',
  'platform/governance/README.md',
  'platform/governance/architecture/架构与治理索引.md',
  'platform/governance/architecture/仓库目录与模块职责.md',
  'platform/governance/architecture/Kaiwu目标架构.md',
  'platform/governance/standards/implementation-rules.md',
  'platform/governance/standards/发布与版本策略.md',
  'platform/governance/standards/文档规范.md',
  'platform/governance/workflows/AI研发流程.md',
  'docs/README.md',
];
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'output', 'coverage', 'archive', '历史归档', 'generated', '.local', '.workbuddy', '.workbuddy-ai']);

const errors: string[] = [];

for (const rel of REQUIRED) {
  if (!fs.existsSync(path.join(REPO_ROOT, rel))) errors.push(`缺少入口文档：${rel}`);
}

const readme = fs.existsSync(path.join(REPO_ROOT, 'README.md')) ? fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8') : '';
if (readme && !/架构与治理索引/.test(readme)) errors.push('根 README.md 未链接唯一架构与治理索引');

const claude = fs.existsSync(path.join(REPO_ROOT, 'CLAUDE.md')) ? fs.readFileSync(path.join(REPO_ROOT, 'CLAUDE.md'), 'utf8') : '';
if (claude && !/@AGENTS\.md/.test(claude)) errors.push('CLAUDE.md 必须转发 @AGENTS.md，不复制规则正文');

function collectMarkdown(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const child = path.join(dir, entry.name);
    if (entry.isDirectory()) collectMarkdown(child, out);
    else if (entry.name.endsWith('.md')) out.push(child);
  }
  return out;
}

const files = collectMarkdown(REPO_ROOT).sort();
const linkRe = /\[[^\]]*\]\(([^)]+)\)/g;
let checked = 0;
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  let inFence = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) { inFence = !inFence; continue; }
    if (inFence) continue;
    for (const match of line.matchAll(linkRe)) {
      const raw = (match[1] ?? '').trim();
      if (!raw || raw.startsWith('#') || /^(https?:|mailto:)/.test(raw)) continue;
      const target = decodeURIComponent(raw.split('#')[0] ?? '');
      if (!target) continue;
      checked++;
      const resolved = path.resolve(path.dirname(file), target);
      if (!fs.existsSync(resolved)) {
        errors.push(`断链：${path.relative(REPO_ROOT, file)} → ${raw}`);
      }
    }
  }
}

if (errors.length) {
  console.error(`文档入口与链接检查失败（${errors.length} 项）：`);
  for (const error of errors) console.error(` - ${error}`);
  process.exit(1);
}
console.log(`文档入口与链接一致：${files.length} 份文档 / ${checked} 条相对链接`);