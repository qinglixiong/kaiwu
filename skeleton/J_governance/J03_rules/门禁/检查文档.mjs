#!/usr/bin/env node
// 门禁：文档检查
//   1) Markdown 相对链接可达（目标存在）
//   2) 文档白名单：J02_docs / J09_control_plane / 根 AGENTS.md 下的非 README 文档
//      必须登记在 分层标准.md §十二「人工维护源」清单里（新增文档先登记三问）
// 用法：node J_governance/J03_rules/门禁/检查文档.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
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

// 2) 文档白名单（全仓覆盖，无盲区）：解析 §十二 的人工维护源
const secIdx = stdText.indexOf('## 十二、文档纪律');
if (secIdx < 0) errors.push('分层标准.md 缺少「## 十二、文档纪律」节，无法校验文档白名单');
const sec = secIdx >= 0 ? stdText.slice(secIdx) : '';
const allowedBasenames = new Set(['README.md']);
for (const m of sec.matchAll(/`([^`]+\.md)`/g)) {
  const name = m[1].split('/').pop();
  if (name) allowedBasenames.add(name);
}
// 受豁免的文档类（生成物/契约/层内标准/规则/技能流程），其余非 README 文档必须登记
const sanctioned = rel => {
  const base = path.basename(rel);
  if (base === 'README.md' || base === 'usage.md') return true;
  if (/(^|\/)(contracts|docs|guidelines|generated)\//.test(rel)) return true;
  if (rel.startsWith('J_governance/J02_docs/层内结构/')) return true;
  if (rel.startsWith('J_governance/J03_rules/')) return true;
  if (rel.startsWith('J_governance/J04_skills/')) return true;
  return false;
};
const guarded = mdFiles.filter(f => {
  const rel = path.relative(root, f);
  if (rel === 'AGENTS.md') return true;
  return !sanctioned(rel);
});
for (const f of guarded) {
  const base = path.basename(f);
  if (base === 'README.md') continue;
  if (!allowedBasenames.has(base)) {
    errors.push(`${path.relative(root, f)} → 未登记文档（先过准入三问；确需保留则在 分层标准.md §十二 人工维护源登记，或并入现有一份）`);
  }
}
// 3) 根目录只留入口与法务：任何其它根级 Markdown 即红（治理产物归 J 域，§七·二）
const ROOT_MD_ALLOWED = new Set(['README.md', 'CONTRIBUTING.md', 'AGENTS.md']);
for (const f of mdFiles) {
  const rel = path.relative(root, f);
  if (rel.includes('/')) continue;
  if (!ROOT_MD_ALLOWED.has(rel)) errors.push(`根目录 ${rel} → 根只留入口与法务，治理文档归 J_governance（分层标准 §七·二）`);
}

// 4) 反引号里的仓库全路径必须真实存在（防"文档地图指向已删文件"这类死指针）
//    只校验域名前缀开头的路径（A_client/… J_governance/… 或 skeleton/…），示例路径/通配/占位符跳过。
const DOM_PREFIX = /^(?:skeleton\/)?(?:[A-J]_(?:client|edge|application|domain|data|infrastructure|ai|cross_cutting|delivery|governance))\/[^\s`]+$/;
let pathChecked = 0;
const repoRoot = path.dirname(root); // skeleton/ 的上一级（仓库根）
for (const file of mdFiles) {
  const rel = path.relative(root, file);
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  let fence = false;
  lines.forEach((line, i) => {
    if (/^\s*```/.test(line)) { fence = !fence; return; }
    if (fence) return;
    for (const m of line.matchAll(/`([^`\n]+)`/g)) {
      let tok = m[1].trim();
      if (!DOM_PREFIX.test(tok)) continue;
      if (/[*<>{}…]|\$\{|#|：|，|。/.test(tok)) continue;
      tok = tok.split('#')[0];
      const abs = tok.startsWith('skeleton/') ? path.join(repoRoot, tok) : path.join(root, tok);
      pathChecked++;
      if (!fs.existsSync(abs)) {
        // 运行态产物（如 out/status.json）被 .gitignore 忽略、不入库，干净检出本就不存在；文档可合法提及
        const relRepo = path.relative(repoRoot, abs);
        const ignored = !relRepo.startsWith('..') && spawnSync('git', ['check-ignore', '-q', relRepo], { cwd: repoRoot }).status === 0;
        if (!ignored) errors.push(`${rel}:${i + 1} → 反引号路径不存在：${tok}`);
      }
    }
  });
}

// 5) 重复文检测：人工维护源 + 层内标准数据源里，同一长句（≥30 字）不得出现在两份不同源里
const manualFiles = [];
{
  const listStart = sec.indexOf('**人工维护源');
  const listEnd = sec.indexOf('**生成物', listStart + 1);
  const listText = listStart >= 0 ? sec.slice(listStart, listEnd > 0 ? listEnd : undefined) : '';
  for (const m of listText.matchAll(/`([^`]+\.md)`/g)) {
    // 清单里的路径有 根相对（AGENTS.md）与 J_governance 相对（J02_docs/…）两种写法
    const p = [path.join(root, m[1]), path.join(root, 'J_governance', m[1])].find((x) => fs.existsSync(x));
    if (p) manualFiles.push(p);
  }
}
const dataDir = path.join(root, 'J_governance/J02_docs/层内结构/data');
if (fs.existsSync(dataDir)) {
  for (const f of fs.readdirSync(dataDir).filter((x) => x.endsWith('.json')).sort()) manualFiles.push(path.join(dataDir, f));
}
const normLine = (l) => l.trim().replace(/^[-*]\s+/, '').replace(/^\d+\.\s+/, '').trim();
const lineHits = new Map(); // 长句 -> Set(相对路径)
const collectStrings = (v, out) => {
  if (typeof v === 'string') out.push(...v.split('\n'));
  else if (Array.isArray(v)) v.forEach((x) => collectStrings(x, out));
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      // dims 是逐层 14 维矩阵的单元格值（"零依赖 ESM"这类层内事实），不是可复用口径，不参与跨层查重
      if (k === 'dims') continue;
      collectStrings(x, out);
    }
  }
};
for (const file of manualFiles) {
  const raw = fs.readFileSync(file, 'utf8');
  let lines;
  if (file.endsWith('.json')) {
    lines = [];
    try { collectStrings(JSON.parse(raw), lines); } catch { continue; }
  } else lines = raw.split('\n');
  const seenHere = new Set();
  for (const l of lines) {
    const s = normLine(l);
    if (s.length < 30) continue;
    // 表格行、标题、目录树 ASCII 图（├ └ │）属于结构示意，不算可复用文字
    if (/^\|/.test(s) || /^#+ /.test(s) || /^[├└│]/.test(s)) continue;
    if (seenHere.has(s)) continue;
    seenHere.add(s);
    if (!lineHits.has(s)) lineHits.set(s, new Set());
    lineHits.get(s).add(path.relative(root, file));
  }
}
let dupCount = 0;
for (const [s, where] of lineHits) {
  if (where.size >= 2) {
    dupCount++;
    errors.push(`重复长句（${where.size} 份人工源）：「${s.slice(0, 48)}…」← ${[...where].join('、')}`);
  }
}

if (errors.length) {
  console.error(`文档检查失败（${errors.length} 项）：\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log(`文档检查通过：${mdFiles.length} 篇 Markdown，链接全部可达，反引号路径 ${pathChecked} 处可达，人工源 ${manualFiles.length} 份零重复长句，受管文档全部在白名单内。`);
