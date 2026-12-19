#!/usr/bin/env node
// 门禁：文档检查
//   1) Markdown 相对链接可达（目标存在）
//   2) 文档白名单：J02_docs / J09_control_plane / 根 AGENTS.md 下的非 README 文档
//      必须登记在 分层标准.md §十二「人工维护源」清单里（新增文档先登记三问）
// 用法：node J_governance/J03_rules/门禁/检查文档.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const stdPath = path.join(root, 'J_governance/J02_docs/分层标准.md');
const stdText = fs.readFileSync(stdPath, 'utf8');

const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'output']);
function allMarkdown(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) allMarkdown(p, out);
    else if (e.name.endsWith('.md')) out.push(p);
  }
  return out;
}

const mdFiles = allMarkdown(root);
const errors = [];

// 1) 相对链接检查
for (const file of mdFiles) {
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    if (/^\s*```/.test(line)) return;
    for (const m of line.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
      let target = m[1].trim();
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      if (target.startsWith('<')) continue;
      target = target.split('#')[0];
      if (!target) continue;
      const abs = path.resolve(path.dirname(file), target);
      if (!fs.existsSync(abs)) errors.push(`${path.relative(root, file)}:${i + 1} → 链接目标不存在：${target}`);
    }
  });
}

// 2) 文档白名单：解析 §十二 的人工维护源
const secIdx = stdText.indexOf('## 十二、文档纪律');
if (secIdx < 0) errors.push('分层标准.md 缺少「## 十二、文档纪律」节，无法校验文档白名单');
const sec = secIdx >= 0 ? stdText.slice(secIdx) : '';
const allowedBasenames = new Set(['README.md']);
for (const m of sec.matchAll(/`([^`]+\.md)`/g)) {
  const name = m[1].split('/').pop();
  if (name) allowedBasenames.add(name);
}
const guarded = mdFiles.filter(f => {
  const rel = path.relative(root, f);
  if (rel === 'AGENTS.md') return true;
  if (rel.startsWith('J_governance/J02_docs/') || rel.startsWith('J_governance/J09_control_plane/')) return true;
  return false;
});
for (const f of guarded) {
  const base = path.basename(f);
  if (base === 'README.md') continue;
  if (!allowedBasenames.has(base)) {
    errors.push(`${path.relative(root, f)} → 未登记文档（先过准入三问；确需保留则在 分层标准.md §十二 人工维护源登记，或并入现有一份）`);
  }
}

if (errors.length) {
  console.error(`文档检查失败（${errors.length} 项）：\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log(`文档检查通过：${mdFiles.length} 篇 Markdown，链接全部可达，受管文档全部在白名单内。`);
