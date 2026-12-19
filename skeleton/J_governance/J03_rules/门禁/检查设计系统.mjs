#!/usr/bin/env node
/**
 * 检查设计系统（A10 层内结构门禁）
 *
 * 用法：
 *   node 检查设计系统.mjs --target=<design 目录>            报告模式（默认，退出码 0）
 *   node 检查设计系统.mjs --target=<design 目录> --strict    阻断模式（有违规退出码 1）
 *   node 检查设计系统.mjs --target=<design 目录> --json      输出机器可读结果
 *
 * 规则见 J_governance/J02_docs/层内结构/A10_设计系统层内结构标准.md §四：
 *   R1 定义唯一   R2 引用完整   R3 层级可判   R4 越档引用
 *   R5 主题覆盖度 R6 契约·护照·绑定 1:1      R7 单一几何
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const getArg = (name, fallback = '') => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const strict = args.includes('--strict');
const asJson = args.includes('--json');
const target = path.resolve(getArg('target', 'foundation/kernel/design'));
const coverageFloor = Number(getArg('coverage', '90')) / 100;

if (!fs.existsSync(target)) {
  console.log(`未启用 A10 设计系统层（${target} 不存在），跳过设计系统检查。`);
  process.exit(0);
}

const CSS_EXT = new Set(['.css']);
const SRC_EXT = new Set(['.css', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.vue', '.html']);
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage']);

const walk = (dir, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (SRC_EXT.has(path.extname(entry.name))) out.push(full);
  }
  return out;
};

const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '');

/** 扫描 CSS：返回 { defs: [{name, file, line, scope, isGenerated}], refs: [{name, file, line}] } */
function scanCss(file, relBase) {
  const raw = stripComments(fs.readFileSync(file, 'utf8'));
  const defs = [];
  const refs = [];
  const stack = [];
  let buffer = '';
  let i = 0;
  let line = 1;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === '\n') line += 1;
    if (ch === '{') {
      stack.push(buffer.trim().replace(/\s+/g, ' '));
      buffer = '';
      i += 1;
      continue;
    }
    if (ch === '}') {
      stack.pop();
      buffer = '';
      i += 1;
      continue;
    }
    if (ch === ';') {
      const decl = buffer.trim();
      const m = decl.match(/^(--hs-[a-z0-9-]*[a-z0-9])\s*:\s*([\s\S]+)$/);
      if (m && stack.length) {
        defs.push({
          name: m[1],
          value: m[2].trim(),
          file: path.relative(relBase, file),
          line,
          scope: stack.join(' > '),
          isGenerated: file.includes('.generated.'),
        });
      }
      buffer = '';
      i += 1;
      continue;
    }
    buffer += ch;
    i += 1;
  }
  const refRe = /var\(\s*(--hs-[a-z0-9-]+)/g;
  const lines = raw.split('\n');
  lines.forEach((text, idx) => {
    let m;
    while ((m = refRe.exec(text))) refs.push({ name: m[1], file: path.relative(relBase, file), line: idx + 1 });
    refRe.lastIndex = 0;
  });
  return { defs, refs };
}

const files = walk(target);
const cssFiles = files.filter((f) => CSS_EXT.has(path.extname(f)));
const allDefs = [];
const allRefs = [];
for (const file of cssFiles) {
  const { defs, refs } = scanCss(file, target);
  allDefs.push(...defs);
  allRefs.push(...refs);
}
// 非 CSS 源码里的引用也要纳入 R2
for (const file of files) {
  if (path.extname(file) === '.css') continue;
  const text = stripComments(fs.readFileSync(file, 'utf8'));
  text.split('\n').forEach((line, idx) => {
    const re = /var\(\s*(--hs-[a-z0-9-]+)/g;
    let m;
    while ((m = re.exec(line))) allRefs.push({ name: m[1], file: path.relative(target, file), line: idx + 1 });
  });
}

const defNames = new Set(allDefs.map((d) => d.name));
const uniqueDefs = [...defNames];

const rules = [];
const add = (rule, level, message, evidence = []) => rules.push({ rule, level, message, evidence });

/* R1 定义唯一 */
const byScope = new Map();
const byFile = new Map();
for (const d of allDefs) {
  if (d.isGenerated) continue;
  const scopeKey = `${d.file}::${d.scope}`;
  byScope.set(scopeKey, [...(byScope.get(scopeKey) || []), d]);
  byFile.set(d.file, [...(byFile.get(d.file) || []), d]);
}
const dupInScope = [];
for (const [key, list] of byScope) {
  const seen = new Map();
  for (const d of list) {
    if (seen.has(d.name)) dupInScope.push(`${key} 内重复定义 ${d.name}（第 ${seen.get(d.name)} 行与第 ${d.line} 行）`);
    else seen.set(d.name, d.line);
  }
}
const dupAcrossScope = [];
for (const [file, list] of byFile) {
  const counter = new Map();
  for (const d of list) counter.set(d.name, (counter.get(d.name) || 0) + 1);
  for (const [name, count] of counter) if (count > 1) dupAcrossScope.push(`${file}: ${name} 定义 ${count} 次`);
}
if (dupInScope.length) add('R1', 'error', `同作用域重复定义 ${dupInScope.length} 处`, dupInScope.slice(0, 10));
add(
  'R1b',
  'info',
  `同文件多处定义 ${dupAcrossScope.length} 个令牌（亮/暗/主题应集中登记，不得散落）`,
  dupAcrossScope.slice(0, 10),
);

/* R2 引用完整 */
const whitelistFile = path.join(path.dirname(new URL(import.meta.url).pathname), '设计令牌兜底白名单.json');
let whitelist = [];
try {
  whitelist = JSON.parse(fs.readFileSync(whitelistFile, 'utf8')).allowed || [];
} catch {
  whitelist = [];
}
const missing = new Map();
for (const ref of allRefs) {
  if (defNames.has(ref.name) || whitelist.includes(ref.name)) continue;
  const key = `${ref.name} → ${ref.file}:${ref.line}`;
  missing.set(key, true);
}
if (missing.size) add('R2', 'error', `引用未定义的令牌 ${missing.size} 处`, [...missing.keys()].slice(0, 20));
else add('R2', 'ok', '引用均可解析');

/* R3 层级可判 */
const grammar = /^--hs-(p|s|c)-[a-z0-9]+(-[a-z0-9]+)*$/;
const buckets = { p: [], s: [], c: [], legacyStatic: [], legacyScale: [], legacyAlias: [], brand: [], spec: [], bare: [], malformed: [] };
for (const name of uniqueDefs) {
  const g = name.match(grammar);
  if (g) buckets[g[1]].push(name);
  else if (name.startsWith('--hs-static-')) buckets.legacyStatic.push(name);
  else if (name.startsWith('--hs-scale-')) buckets.legacyScale.push(name);
  else if (name.startsWith('--hs-alias-')) buckets.legacyAlias.push(name);
  else if (name.startsWith('--hs-q-')) buckets.brand.push(name);
  else if (name.startsWith('--hs-spec-')) buckets.spec.push(name);
  else if (/^--hs-[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) buckets.bare.push(name);
  else buckets.malformed.push(name);
}
const nonCompliant = buckets.legacyStatic.length + buckets.legacyScale.length + buckets.legacyAlias.length + buckets.brand.length + buckets.spec.length + buckets.bare.length + buckets.malformed.length;
add(
  'R3',
  nonCompliant ? 'error' : 'ok',
  `不符合三档命名语法的令牌 ${nonCompliant} / ${uniqueDefs.length}（p ${buckets.p.length} s ${buckets.s.length} c ${buckets.c.length}）`,
  [
    `静态刻度 --hs-static-*: ${buckets.legacyStatic.length}`,
    `刻度 --hs-scale-*: ${buckets.legacyScale.length}`,
    `别名 --hs-alias-*: ${buckets.legacyAlias.length}`,
    `品牌 --hs-q-*: ${buckets.brand.length}`,
    `契约投影 --hs-spec-*: ${buckets.spec.length}`,
    `无层级前缀（多为组件私有）: ${buckets.bare.length}`,
    `品牌名进核心层样本: ${buckets.brand.slice(0, 5).join(' ')}`,
    `无层级前缀样本: ${buckets.bare.slice(0, 8).join(' ')}`,
  ],
);

/* R4 越档引用：原始刻度被组件/页面引用 */
const primitiveRefs = allRefs.filter((r) => r.name.startsWith('--hs-p-') || r.name.startsWith('--hs-scale-') || r.name.startsWith('--hs-static-'));
const outOfTokenLayer = primitiveRefs.filter((r) => !r.file.startsWith('tokens/'));
add(
  'R4',
  outOfTokenLayer.length ? 'error' : 'ok',
  `原始刻度被越档引用 ${outOfTokenLayer.length} 处`,
  outOfTokenLayer.slice(0, 10).map((r) => `${r.file}:${r.line} ${r.name}`),
);

/* R5 主题覆盖度 */
const semanticSet = new Set([
  ...buckets.s,
  ...buckets.legacyAlias,
  ...uniqueDefs.filter((n) => /^--hs-(text|space|size|weight|leading|border|surface|radius|icon|blur)-/.test(n)),
]);
const themeDir = path.join(target, 'themes');
const themeReports = [];
let orphanTotal = 0;
if (fs.existsSync(themeDir)) {
  for (const entry of fs.readdirSync(themeDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const themeFile = path.join(themeDir, entry.name, 'theme.css');
    if (!fs.existsSync(themeFile)) continue;
    const themeText = fs.readFileSync(themeFile, 'utf8');
    const inherits = themeText.match(/inherits:\s*([a-z0-9-]+)/i);
    const defs = scanCss(themeFile, target).defs;
    const orphans = defs.filter((d) => !defNames.has(d.name) && !(inherits && d.name.startsWith('--hs-') === false));
    // 主题覆盖的令牌必须在基础令牌集里有定义，否则是"孤立覆盖"
    const orphanTokens = defs.filter((d) => !defNames.has(d.name)).map((d) => d.name);
    orphanTotal += orphanTokens.length;
    const note = inherits ? `（声明继承 ${inherits[1]}）` : '';
    themeReports.push(`${entry.name}: 覆盖 ${defs.length} 个令牌${note}${orphanTokens.length ? `，孤立覆盖 ${orphanTokens.length} 个` : ''}`);
    if (orphanTokens.length) {
      add('R5', 'error', `主题 ${entry.name} 有 ${orphanTokens.length} 个覆盖指向不存在的语义令牌`, orphanTokens.slice(0, 10));
    }
  }
}
add('R5', orphanTotal ? 'error' : 'ok', `主题覆盖检查（语义层 ${semanticSet.size} 个角色，基础令牌集即默认主题）`, themeReports);

/* R6 契约 · 护照 · 绑定 1:1 */
const contracts = [];
const passports = [];
const walkFor = (dir, matcher) => {
  const out = [];
  const rec = (d) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) rec(full);
      else if (matcher(e.name)) out.push(full);
    }
  };
  rec(dir);
  return out;
};
for (const file of walkFor(target, (n) => n === 'contract.json')) {
  const rel = path.relative(target, file).split(path.sep);
  const idx = rel.indexOf('contracts');
  const comp = idx >= 0
    ? rel.slice(idx + 1).filter((s) => s !== 'contract.json').join('/')
    : rel.slice(-3, -1).join('/');
  if (comp.includes('geometry')) continue;
  contracts.push(comp);
}
for (const file of walkFor(target, (n) => n.endsWith('.passport.json'))) {
  passports.push(path.basename(file).replace('.passport.json', ''));
}
const contractsWithoutPassport = contracts.filter((c) => {
  const flat = c.replace('/', '-');
  return !passports.some((p) => p === flat || p.includes(flat) || flat.includes(p));
});
add(
  'R6',
  contractsWithoutPassport.length ? 'warn' : 'ok',
  `组件方案 ${contracts.length} 个，护照 ${passports.length} 个${contractsWithoutPassport.length ? `，缺护照 ${contractsWithoutPassport.length} 个` : ''}`,
  contractsWithoutPassport.slice(0, 10),
);

/* R7 单一几何 */
const geometryIssues = [];
for (const file of walkFor(target, (n) => n === 'contract.json')) {
  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    continue;
  }
  const geo = doc.geometry || doc.spec?.geometry;
  if (!geo || typeof geo.rowHeight !== 'number') continue;
  const rel = path.relative(target, file);
  const generated = walkFor(path.join(target, 'tokens'), (n) => n.endsWith('.generated.css'));
  for (const cssFile of generated) {
    const text = fs.readFileSync(cssFile, 'utf8');
    for (const m of text.matchAll(/(--hs-[a-z0-9-]+)\s*:\s*(\d+)px/g)) {
      if (!/row-(h|height)$/.test(m[1])) continue;
      if (Number(m[2]) !== geo.rowHeight) {
        geometryIssues.push(`${path.relative(target, cssFile)} 的 ${m[1]}: ${m[2]}px ≠ ${rel} 的 rowHeight ${geo.rowHeight}`);
      }
    }
  }
}
const docsDir = target;
const docFiles = walkFor(docsDir, (n) => n.endsWith('.md'));
for (const docFile of docFiles) {
  const text = fs.readFileSync(docFile, 'utf8');
  const geoFile = walkFor(target, (n) => n === 'contract.json')
    .filter((f) => /^(shell|geometry)\//.test(path.relative(target, f)))
    .find((f) => {
      try {
        return typeof JSON.parse(fs.readFileSync(f, 'utf8')).geometry?.rowHeight === 'number';
      } catch {
        return false;
      }
    });
  if (!geoFile) continue;
  const rowHeight = JSON.parse(fs.readFileSync(geoFile, 'utf8')).geometry.rowHeight;
  text.split('\n').forEach((line, idx) => {
    if (!/外壳行高|rowHeight|行高\s*[=:：]/.test(line)) return;
    const nums = [...line.matchAll(/(\d{2})\s*(?:px)?/g)].map((m) => Number(m[1])).filter((n) => n >= 10 && n <= 80);
    const wrong = nums.filter((n) => n !== rowHeight);
    if (wrong.length) {
      geometryIssues.push(`${path.relative(target, docFile)}:${idx + 1} 声称行高 ${wrong.join('/')}，契约是 ${rowHeight}`);
    }
  });
}
/* 行高不变式：所有行高类令牌必须解析成同一数值 */
const defValue = new Map();
for (const d of allDefs) if (!d.isGenerated) defValue.set(d.name, d.value);
const resolvePx = (name, seen = new Set()) => {
  if (seen.has(name)) return null;
  seen.add(name);
  const raw = defValue.get(name);
  if (!raw) return null;
  const direct = raw.match(/^(-?\d+(?:\.\d+)?)px$/);
  if (direct) return Number(direct[1]);
  const ref = raw.match(/var\(\s*(--hs-[a-z0-9-]+)/);
  if (ref) return resolvePx(ref[1], seen);
  return null;
};
const rowTokens = uniqueDefs.filter((n) => /row-(h|height)$/.test(n));
const rowValues = new Map();
for (const n of rowTokens) {
  const px = resolvePx(n);
  if (px !== null) rowValues.set(n, px);
}
const distinctRows = new Set([...rowValues.values()]);
if (distinctRows.size > 1) {
  geometryIssues.push(`行高令牌解析出 ${distinctRows.size} 个不同值：${[...rowValues].map(([k, v]) => `${k}=${v}px`).join(', ')}`);
}
add('R7', geometryIssues.length ? 'error' : 'ok', `单一几何冲突 ${geometryIssues.length} 处`, geometryIssues);

/* 输出 */
const summary = {
  target: path.relative(process.cwd(), target) || target,
  files: files.length,
  tokenDefs: allDefs.length,
  tokenUnique: uniqueDefs.length,
  refs: allRefs.length,
  rules,
};
if (asJson) {
  console.log(JSON.stringify(summary, null, 2));
} else {
  const icon = { ok: '✅', warn: '⚠️ ', error: '❌', info: 'ℹ️ ' };
  console.log(`\n设计系统检查：${summary.target}`);
  console.log(`扫描 ${summary.files} 个文件 · 令牌定义 ${summary.tokenDefs} 次 / 唯一 ${summary.tokenUnique} 个 · 引用 ${summary.refs} 处\n`);
  for (const r of rules) {
    console.log(`${icon[r.level] || '·'} ${r.rule} ${r.message}`);
    for (const e of r.evidence.slice(0, 12)) console.log(`   - ${e}`);
  }
  const errors = rules.filter((r) => r.level === 'error').length;
  const warns = rules.filter((r) => r.level === 'warn').length;
  console.log(`\n结果：${errors} 条红灯，${warns} 条黄灯${strict ? '（阻断模式）' : '（报告模式）'}`);
}
const hasError = rules.some((r) => r.level === 'error');
if (strict && hasError) process.exit(1);
