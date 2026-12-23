#!/usr/bin/env node
// 门禁：文档检查
//   1) Markdown 相对链接可达（目标存在）
//   2) 文档白名单：受管文档必须是 分层标准.md §十二 承载点登记（J02_docs/承载点登记.json）里的正本或索引
//   5) 重复长句：从登记表自动取全部承载源查重（不再维护固定名单）
// 用法：node governance/J03_rules/门禁/检查文档.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const stdPath = path.join(root, 'governance/J02_docs/分层标准.md');
const stdText = fs.readFileSync(stdPath, 'utf8');

/* absorbed = 外部项目保真迁入文档（原样存档，不按本仓文档准入/单一承载规则管） */
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'output', 'absorbed']);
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

// 2) 文档白名单（全仓覆盖，无盲区）：受管文档必须是登记表里的承载点（owner）或索引（indexes）
const registryPath = path.join(root, 'governance/J02_docs/承载点登记.json');
let registry = null;
try {
  registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
} catch (e) {
  errors.push(`读不到承载点登记 ${path.relative(root, registryPath)}：${e.message}`);
}
const normRel = (p) => p.replace(/^platform\//, '').replace(/^\.\//, '');
const allowedRel = new Set();
if (registry) {
  for (const c of registry.carriers || []) {
    if (!c.owner || typeof c.owner !== 'string') continue;
    const base = normRel(c.owner.split('#')[0]);
    if (!base.includes('*') && base.endsWith('.md')) allowedRel.add(base);
  }
  for (const ix of registry.indexes || []) {
    if (typeof ix === 'string' && normRel(ix).endsWith('.md')) allowedRel.add(normRel(ix));
  }
}
// 登记投影自动豁免：从 generators 各包 config.json 的 outputs 收集（文件精确匹配或目录前缀），
// 与 检查承载点.mjs 的投影识别一致——合法生成物不必登记为 owner，也不靠硬编码路径清单。
const genOutputs = [];
const genRoot = path.join(root, 'delivery/I01_build/generators');
if (fs.existsSync(genRoot)) {
  for (const d of fs.readdirSync(genRoot).sort()) {
    const cf = path.join(genRoot, d, 'config.json');
    if (!fs.existsSync(cf)) continue;
    try {
      const c = JSON.parse(fs.readFileSync(cf, 'utf8'));
      for (const o of c.outputs || []) genOutputs.push(normRel(o).replace(/\/+$/, ''));
    } catch { /* 配置非法由 检查构建脚本/检查承载点 报红 */ }
  }
}
const isGenOutput = rel => genOutputs.some(o => rel === o || rel.startsWith(o + '/'));
// 受豁免的文档类（生成物/契约/层内标准/规则/技能流程），其余非 README 文档必须登记为承载点或索引
const sanctioned = rel => {
  const base = path.basename(rel);
  if (base === 'README.md' || base === 'usage.md') return true;
  if (/(^|\/)(contracts|docs|guidelines|generated|adr)\//.test(rel)) return true;
  if (rel.startsWith('governance/J02_docs/层内结构/')) return true;
  if (rel.startsWith('governance/J03_rules/')) return true;
  if (rel.startsWith('governance/J04_skills/')) return true;
  if (isGenOutput(rel)) return true;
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
  const rel = path.relative(root, f);
  if (!allowedRel.has(rel)) {
    errors.push(`${rel} → 未登记文档（先过准入三问；受管文档须登记为承载点或索引，或并入现有一份）`);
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
//    只校验 platform 系统前缀开头的路径（可带 platform/，也可平台根相对），示例路径/通配/占位符跳过。
const SYSTEMS_RE = '(?:design-system|app-shell|client-runtime|iam|contracts|resource-engine|data|integration|host|delivery|cross-cutting|quality|governance|developer-portal|ai-platform)';
const DOM_PREFIX = new RegExp(`^(?:platform/)?${SYSTEMS_RE}/[^\\s\`]+$`);
let pathChecked = 0;
const repoRoot = path.dirname(root); // platform/ 的上一级（仓库根）
// 平台内全部相对路径（供层内简写路径做后缀匹配：如 `contracts/apg.json` 是某层目录内的相对写法）
const platformFiles = [];
(function collect(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'absorbed', 'out', 'dist'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) collect(p);
    else platformFiles.push(path.relative(root, p).split(path.sep).join('/'));
  }
})(root);
const hasSuffixPath = (tok) => platformFiles.some((f) => f === tok || f.endsWith('/' + tok) || (tok.endsWith('/') && (f + '/').endsWith('/' + tok)));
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
      if (tok.includes('...') || tok.includes('…')) continue;
      // 只校验像仓库路径的 token：带扩展名或目录尾斜杠；否则（如 API 名 quality/gate、JSON 键 data.metadata）跳过
      if (!/\.[A-Za-z0-9]+$/.test(tok) && !tok.endsWith('/')) continue;
      const abs = tok.startsWith('platform/') ? path.join(repoRoot, tok) : path.join(root, tok);
      pathChecked++;
      if (!fs.existsSync(abs)) {
        if (!tok.startsWith('platform/') && hasSuffixPath(tok)) continue; // 层内相对路径简写，合法
        // 运行态产物（如 out/status.json）被 .gitignore 忽略、不入库，干净检出本就不存在；文档可合法提及
        const relRepo = path.relative(repoRoot, abs);
        const ignored = !relRepo.startsWith('..') && spawnSync('git', ['check-ignore', '-q', relRepo], { cwd: repoRoot }).status === 0;
        if (!ignored) errors.push(`${rel}:${i + 1} → 反引号路径不存在：${tok}`);
      }
    }
  });
}

// 5) 重复长句检测：从承载点登记自动取全部承载源（owner 文件/数据族），不维护固定名单；
//    同一长句（≥30 字）不得出现在两份不同承载源里
const carrierFiles = new Set();
if (registry) {
  const addOwner = (relRaw) => {
    const rel = normRel(relRaw);
    const abs = path.join(root, rel);
    if (rel.includes('*')) {
      const dir = path.dirname(abs);
      const pat = path.basename(abs);
      const re = new RegExp('^' + pat.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
      if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (re.test(f)) carrierFiles.add(path.join(dir, f));
    } else if (fs.existsSync(abs) && fs.statSync(abs).isFile() && /\.(md|json)$/.test(rel)) {
      carrierFiles.add(abs);
    }
  };
  for (const c of registry.carriers || []) if (typeof c.owner === 'string') addOwner(c.owner.split('#')[0]);
}
const carrierList = [...carrierFiles].sort();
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
for (const file of carrierList) {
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
    errors.push(`重复长句（${where.size} 份承载源）：「${s.slice(0, 48)}…」← ${[...where].join('、')}`);
  }
}

// 6) 隐藏草稿守卫：口径草稿不得落在受管治理域之外
//    口径正本：分层标准.md §十二 准入三问第 3 条「只服务这一次会话 → 不落盘」；
//    活文档地图.md §零 四形态总账（规范正本/生成投影/项目活文档/流程与技能）。
//    .local/ 下的运行态报告（analyze/probe）不算口径正本，不在此列。
for (const hiddenDir of ['.local/drafts', '.workbuddy/memory']) {
  const abs = path.join(repoRoot, hiddenDir);
  if (!fs.existsSync(abs)) continue;
  for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
    if (ent.isFile() && ent.name.endsWith('.md')) {
      errors.push(`${hiddenDir}/${ent.name} → 隐藏目录口径草稿，须按准入三问并入承载点或清理（不归档）`);
    }
  }
}

if (errors.length) {
  console.error(`文档检查失败（${errors.length} 项）：\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log(`文档检查通过：${mdFiles.length} 篇 Markdown，链接全部可达，反引号路径 ${pathChecked} 处可达，承载源 ${carrierList.length} 份零重复长句，受管文档全部登记或豁免。`);
