#!/usr/bin/env node
// 文档治理门禁（AI-Native）：校验真实链接、唯一权威索引与规范正本登记。
// 不再要求每份普通说明文档都进入承载点登记；不做重复长句、内联路径和固定目录白名单等仪式性扫描。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../../../..');
const repoRoot = path.dirname(platformRoot);
const errors = [];
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'output', 'coverage', 'absorbed', 'archive', '历史归档', 'generated', '.local', '.workbuddy']);

function collectMarkdown(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) collectMarkdown(abs, out);
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) out.push(abs);
  }
  return out;
}

function markdownLinks(source) {
  const links = [];
  let inFence = false;
  for (const [index, line] of source.split(/\r?\n/).entries()) {
    if (/^\s*```/.test(line)) { inFence = !inFence; continue; }
    if (inFence) continue;
    for (const match of line.matchAll(/!?\[[^\]]*\]\((<[^>]+>|[^)\s]+)(?:\s+["'][^)]*["'])?\)/g)) {
      links.push({ line: index + 1, target: match[1].replace(/^<|>$/g, '') });
    }
  }
  return links;
}

const mdFiles = collectMarkdown(repoRoot);
for (const file of mdFiles) {
  const source = fs.readFileSync(file, 'utf8');
  for (const link of markdownLinks(source)) {
    let target = link.target.trim();
    if (!target || /^(https?:|mailto:|tel:|#|data:)/i.test(target)) continue;
    target = target.split('#')[0].split('?')[0];
    if (!target) continue;
    try { target = decodeURIComponent(target); } catch { /* keep literal path */ }
    const absolute = path.resolve(path.dirname(file), target);
    if (!fs.existsSync(absolute)) {
      errors.push(`${path.relative(repoRoot, file)}:${link.line} → 链接目标不存在：${link.target}`);
    }
  }
}

const indexRel = 'platform/governance/J02_docs/架构与治理索引.md';
const indexPath = path.join(repoRoot, indexRel);
let indexText = '';
if (!fs.existsSync(indexPath)) errors.push(`缺少唯一架构与治理索引：${indexRel}`);
else indexText = fs.readFileSync(indexPath, 'utf8');

const requiredAuthority = [
  'ADR-0070-TypeScript-First与ESM-First语言决策.md',
  'ADR-0071-Kaiwu项目自治能力资产化与AI-Native目标架构.md',
  'ADR-0072-Node26与TypeScript71工程基线.md',
  'TypeScript优先语言体系与目录模块边界目标标准.md',
  '统一AI研发施工验证与交付流程目标版.md',
  'J09_control_plane/加载协议.md',
];
for (const target of requiredAuthority) {
  if (!indexText.includes(target)) errors.push(`架构索引未收录当前权威资料：${target}`);
}

const readmePath = path.join(repoRoot, 'README.md');
if (!fs.existsSync(readmePath) || !fs.readFileSync(readmePath, 'utf8').includes(indexRel.replace('platform/', ''))) {
  errors.push('根 README.md 必须链接唯一架构与治理索引');
}

const registryPath = path.join(platformRoot, 'governance/J02_docs/承载点登记.json');
if (!fs.existsSync(registryPath)) {
  errors.push('缺少承载点登记：governance/J02_docs/承载点登记.json');
} else {
  let registry;
  try { registry = JSON.parse(fs.readFileSync(registryPath, 'utf8')); }
  catch (error) { errors.push(`承载点登记 JSON 无法解析：${error.message}`); }
  if (registry) {
    if (!Array.isArray(registry.carriers) || !Array.isArray(registry.indexes)) errors.push('承载点登记必须包含 carriers 与 indexes 数组');
    for (const carrier of registry.carriers ?? []) {
      if (typeof carrier.owner !== 'string' || !carrier.owner.trim()) {
        errors.push(`承载点 ${carrier.id ?? '(unknown)'} 缺少唯一 owner`);
        continue;
      }
      const raw = carrier.owner.split('#')[0].replace(/^platform\//, '');
      const absolute = path.join(platformRoot, raw);
      if (raw.includes('*')) {
        if (!fs.existsSync(path.dirname(absolute))) errors.push(`承载点 owner 通配目录不存在：${carrier.owner}`);
      } else if (!fs.existsSync(absolute)) errors.push(`承载点 owner 不存在：${carrier.owner}`);
    }
  }
}

for (const hiddenDir of ['.local/drafts', '.workbuddy/memory']) {
  const absolute = path.join(repoRoot, hiddenDir);
  if (!fs.existsSync(absolute)) continue;
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.md')) errors.push(`${hiddenDir}/${entry.name} → 隐藏草稿不得作为长期规范正本`);
  }
}

if (errors.length) {
  console.error(`文档治理检查失败（${errors.length} 项）：\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log(`文档治理检查通过：${mdFiles.length} 篇 Markdown，链接全部可达，唯一索引覆盖当前权威资料，${JSON.parse(fs.readFileSync(registryPath, 'utf8')).carriers.length} 个规范正本 owner 均可定位。`);
