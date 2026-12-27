#!/usr/bin/env node
/**
 * 文档入口与链接门禁（当前架构）：
 * - 校验治理入口文档存在且根 README 链接到唯一架构与治理索引；
 * - 校验主题权威登记表（authority-registry.json）：唯一 owner、状态一致、架构文档全部登记；
 * - 校验活跃治理文档与根入口文档中的相对 Markdown 链接均可解析；
 * - 跳过 archive/、历史归档/、node_modules/、.local/ 等历史或运行态目录。
 *
 * 用法：node platform/tools/check-docs.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAuthorityRegistry } from './control-plane.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(here, '../..');

const REQUIRED = [
  'README.md',
  'AGENTS.md',
  'platform/governance/README.md',
  'platform/governance/architecture/架构与治理索引.md',
  'platform/governance/architecture/仓库目录与模块职责.md',
  'platform/governance/standards/文档规范.md',
  'platform/governance/ai/加载协议.md',
  'platform/governance/architecture/最终顶层架构定稿与完整施工总令.md',
  'docs/README.md',
];
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'output', 'coverage', 'archive', '历史归档', 'generated', '.local', '.workbuddy']);
const SCAN_ROOTS = ['README.md', 'AGENTS.md', 'CONTRIBUTING.md', 'platform/AGENTS.md', 'platform/governance', 'docs'];

const errors = [];

for (const rel of REQUIRED) {
  if (!fs.existsSync(path.join(REPO_ROOT, rel))) errors.push(`缺少入口文档：${rel}`);
}

const indexRel = 'platform/governance/architecture/架构与治理索引.md';
const readme = fs.existsSync(path.join(REPO_ROOT, 'README.md')) ? fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8') : '';
if (readme && !/架构与治理索引/.test(readme)) errors.push('根 README.md 未链接唯一架构与治理索引');

function collectMarkdown(target: string, out: string[] = []): string[] {
  const abs = path.join(REPO_ROOT, target);
  if (!fs.existsSync(abs)) return out;
  const stat = fs.statSync(abs);
  if (stat.isFile()) { if (abs.endsWith('.md')) out.push(abs); return out; }
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const child = path.join(abs, entry.name);
    if (entry.isDirectory()) collectMarkdown(path.relative(REPO_ROOT, child), out);
    else if (entry.name.endsWith('.md')) out.push(child);
  }
  return out;
}

for (const error of checkAuthorityRegistry(REPO_ROOT)) errors.push(error);

const files = [...new Set(SCAN_ROOTS.flatMap((r) => collectMarkdown(r)))];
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
console.log(`文档入口与链接一致：${files.length} 份文档 / ${checked} 条相对链接；唯一索引 ${indexRel}；主题权威登记表通过`);
