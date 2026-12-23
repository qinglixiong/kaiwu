#!/usr/bin/env node
/**
 * 检查设计系统（A10 层内结构门禁）
 *
 * 用法：
 *   node 检查设计系统.mjs --target=<A10 目录>            报告模式（默认，退出码 0）
 *   node 检查设计系统.mjs --target=<A10 目录> --strict    阻断模式（有违规退出码 1）
 *   node 检查设计系统.mjs --target=<A10 目录> --json      输出机器可读结果
 *   node 检查设计系统.mjs --prefix=<ns>                  令牌命名空间，默认 ds（即 --ds-*）
 *
 * 规则见 governance/J02_docs/层内结构/A10_设计系统层层内结构标准.md §四：
 *   R1 定义唯一   R2 引用完整   R3 层级可判   R4 越档引用
 *   R5 主题覆盖度 R6 契约·护照·目录 1:1      R7 单一几何      R13 参考壳内化基线
 *   R14 跨端响应式契约（断点唯一源/媒体查询禁改字号/vh+dvh/viewport-fit=cover）
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveContext, listThemes } from '../../../delivery/I01_build/generators/tokens/resolver.mjs';

const args = process.argv.slice(2);
const getArg = (name, fallback = '') => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const strict = args.includes('--strict');
const asJson = args.includes('--json');
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const target = path.resolve(getArg('target', path.join(rootDir, 'design-system/A10_design_system')));
const coverageFloor = Number(getArg('coverage', '90')) / 100;
// 令牌命名空间：本层标准用 ds；具体项目可在构建时换成产品前缀
const NS = getArg('prefix', '');
const P = NS ? `--${NS}-` : '--';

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

const walkFor = (dir, matcher) => {
  const out = [];
  const rec = (d) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) rec(full); }
      else if (matcher(e.name)) out.push(full);
    }
  };
  rec(dir);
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
      const m = decl.match(new RegExp(`^(${P}[a-z0-9-]*[a-z0-9])\\s*:\\s*([\\s\\S]+)$`));
      if (m && stack.length) {
        defs.push({
          name: m[1],
          value: m[2].trim(),
          file: path.relative(relBase, file),
          line,
          scope: stack.join(' > '),
          isGenerated: file.includes('.generated.') || /[\\/]generated[\\/]/.test(file),
        });
      }
      buffer = '';
      i += 1;
      continue;
    }
    buffer += ch;
    i += 1;
  }
  const refRe = new RegExp(`var\\(\\s*(${P}[a-z0-9-]+)`, 'g');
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
/* 迁入保真套（absorbed/<套名>/）：原样保留外部设计资产（自带令牌前缀如 --hs-*），
   不进本层令牌分档/命名规则，由 R12 独立清点；新功能一律消费本层 ds 令牌或新写组件。 */
const isAbsorbed = (file) => path.relative(target, file).split(path.sep)[0] === 'absorbed';
const absorbedDefs = [];
const absorbedRefs = [];
for (const file of cssFiles) {
  const { defs, refs } = scanCss(file, target);
  if (isAbsorbed(file)) { absorbedDefs.push(...defs); absorbedRefs.push(...refs); continue; }
  allDefs.push(...defs);
  allRefs.push(...refs);
}
// 非 CSS 源码里的引用也要纳入 R2
for (const file of files) {
  if (path.extname(file) === '.css') continue;
  if (isAbsorbed(file)) continue;
  const text = stripComments(fs.readFileSync(file, 'utf8'));
  text.split('\n').forEach((line, idx) => {
    const re = new RegExp(`var\\(\\s*(${P}[a-z0-9-]+)`, 'g');
    let m;
    while ((m = re.exec(line))) allRefs.push({ name: m[1], file: path.relative(target, file), line: idx + 1 });
  });
}

const defNames = new Set(allDefs.map((d) => d.name));
const uniqueDefs = [...defNames];

const rules = [];
const add = (rule, level, message, evidence = []) => rules.push({ rule, level, message, evidence });

/* R0 空层提示：没有被检资产时不得报"通过" */
if (uniqueDefs.length === 0) {
  add('R0', 'warn', '层内暂无设计令牌（空层）：这次检查不能当作"通过"', [path.relative(process.cwd(), target)]);
}

/* R1 定义唯一 */
const byScope = new Map();
const byFile = new Map();
for (const d of allDefs) {
  if (d.isGenerated || d.file.startsWith('components/')) continue;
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
  `同一文件多处定义 ${dupAcrossScope.length} 个令牌（组件内的尺寸/状态覆盖属正常，此处只提示令牌目录）`,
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

/* 令牌源清单：分档与命名以 tokens/*.json 的声明为准，不猜前缀 */
const manifestFile = path.join(target, 'tokens/generated/manifest.json');
let manifest = null;
try { manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')); } catch { manifest = null; }
const tierOf = new Map((manifest?.tokens || []).map((t) => [t.name, t.tier]));
const sourceNames = new Set(tierOf.keys());
const componentDirs = fs.existsSync(path.join(target, 'components'))
  ? fs.readdirSync(path.join(target, 'components'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)
  : [];

/* R1b 令牌必须有源：CSS 里出现的令牌必须来自令牌源、组件自己的前缀，或壳自持的私有几何变量 */
/* 壳私有几何变量（--sh- / --ca- / --cr- 前缀）由壳 look.css/geometry.mjs 自持，不属于 tokens 语义层（规范 §5、ADR-0051 第 4 条） */
const SHELL_PRIVATE_RE = /^--(sh|ca|cr|rt)-/;
const declaredNames = [...new Set(allDefs.filter((d) => !d.isGenerated).map((d) => d.name))];
const orphanTok = manifest
  ? declaredNames.filter((n) => !sourceNames.has(n) && !SHELL_PRIVATE_RE.test(n) && !componentDirs.some((c) => n.startsWith(`--${c}-`)))
  : [];
add(
  'R1b',
  orphanTok.length ? 'error' : manifest ? 'ok' : 'warn',
  manifest
    ? `令牌无源 ${orphanTok.length} 个（不在 tokens/*.json 里，也不是组件私有令牌）`
    : '未找到令牌源（tokens/generated/manifest.json），跳过"有源"检查',
  orphanTok.slice(0, 10),
);

/* R3 分档正确 */
if (!manifest) {
  add('R3', 'warn', '无令牌源，跳过三档检查');
} else {
  const bad = [];
  const shape = /^--[a-z0-9]+(-[a-z0-9]+)*$/;
  for (const n of declaredNames) {
    if (!shape.test(n)) bad.push(`${n} 不符合 kebab-case`);
    if (/^--(hs|ds|ui|app)-/.test(n)) bad.push(`${n} 使用了项目缩写前缀`);
  }
  for (const name of uniqueDefs) {
    const tier = tierOf.get(name);
    if (!tier) continue;
    const rest = name.slice(2);
    if (tier === 'semantic') {
      if (/-\d+$/.test(rest) && /-layer-/.test(rest)) bad.push(`${name} 语义层出现数字层级`);
      if (componentDirs.some((c) => rest.startsWith(`${c}-`))) bad.push(`${name} 语义层混入组件名`);
    }
  }
  // 原始刻度只允许被令牌源引用
  const primRefs = allRefs.filter((r) => tierOf.get(r.name) === 'primitive');
  const leaked = primRefs.filter((r) => !r.file.startsWith('tokens/') && !r.file.includes('generated'));
  add(
    'R3',
    bad.length || leaked.length ? 'error' : 'ok',
    `分档检查：命名问题 ${bad.length} 处，原始刻度越档引用 ${leaked.length} 处`,
    [...bad.slice(0, 8), ...leaked.slice(0, 8).map((r) => `${r.file}:${r.line} ${r.name}`)],
  );
}

/* R4 组件样式不得写字面量 */
const literalIssues = [];
for (const file of files) {
  if (!file.endsWith('.css')) continue;
  const rel = path.relative(target, file);
  if (!rel.startsWith('components/') || rel.includes('generated')) continue;
  const text = stripComments(fs.readFileSync(file, 'utf8'));
  text.split('\n').forEach((line, idx) => {
    if (/^\s*--[a-z0-9-]+\s*:/.test(line)) return; // 组件令牌声明行另行检查
    if (/#[0-9a-fA-F]{3,8}\b|rgba?\(|\b\d+px\b/.test(line)) literalIssues.push(`${rel}:${idx + 1} ${line.trim().slice(0, 60)}`);
  });
}
add('R4', literalIssues.length ? 'error' : 'ok', `组件样式字面量 ${literalIssues.length} 处`, literalIssues.slice(0, 10));

/* R5 生成物与源一致 */
const buildScript = path.join(rootDir, 'delivery/I01_build/generators/tokens/build.mjs');
if (manifest && fs.existsSync(buildScript)) {
  const r = spawnSync(process.execPath, [buildScript, '--check'], { encoding: 'utf8' });
  add('R5', r.status === 0 ? 'ok' : 'error', r.status === 0 ? '生成物与令牌源一致' : '生成物与令牌源不一致，请重跑 build-tokens.mjs', (r.stderr || '').split('\n').filter(Boolean).slice(0, 5));
} else {
  add('R5', 'warn', '未找到令牌生成脚本，跳过生成物一致性检查');
}

/* R6 主题覆盖度（读 resolver 解析结果：分片只覆语义角色，角色集合与语义层同构；theme.json 仅小清单） */
const themeDir = path.join(target, 'themes');
const themeReports = [];
let orphanTotal = 0;
if (fs.existsSync(themeDir)) {
  for (const id of listThemes()) {
    const themeFile = path.join(themeDir, id, 'theme.json');
    let doc;
    try { doc = JSON.parse(fs.readFileSync(themeFile, 'utf8')); } catch { add('R6', 'error', `主题 ${id} 的 theme.json 解析失败`); continue; }
    if (doc.name !== id) add('R6', 'error', `主题目录与 name 不一致：${id} / ${doc.name}`);
    let lightCtx;
    try { lightCtx = resolveContext(id, 'light'); } catch (e) { add('R6', 'error', `主题 ${id} resolver 解析失败：${e.message}`); continue; }
    const orphanRoles = [...lightCtx.roles.keys()]
      .map((role) => `--${role.replaceAll('.', '-')}`)
      .filter((name) => !sourceNames.has(name));
    orphanTotal += orphanRoles.length;
    themeReports.push(`${id}: 覆盖 ${lightCtx.roles.size} 个角色`);
    if (orphanRoles.length) add('R6', 'error', `主题 ${id} 有 ${orphanRoles.length} 个覆盖指向不存在的语义角色`, orphanRoles.slice(0, 10));
  }
}
add('R6', orphanTotal ? 'error' : 'ok', '主题覆盖检查（resolver 解析，只允许覆语义角色）', themeReports);

/* R8 外观契约完整：六字段 + 八态 + 五档 + 护照 */
const STATES = ['default','hover','active','focus-visible','disabled','selected','invalid','loading'];
const SIZES = ['xs','sm','md','lg','xl'];
const compIssues = [];
const compRow = [];
for (const ap of walkFor(path.join(target, 'components'), (n) => n === 'appearance.json')) {
  const dir = path.dirname(ap);
  const rel = path.relative(target, dir);
  let doc;
  try { doc = JSON.parse(fs.readFileSync(ap, 'utf8')); } catch (e) { compIssues.push(`${rel}：JSON 解析失败`); continue; }
  for (const f of ['component','recipe','anatomy','states','sizes','tone','tokens','layout']) {
    if (!(f in doc)) compIssues.push(`${rel}：缺字段 ${f}`);
  }
  if (!Array.isArray(doc.anatomy) || !doc.anatomy.length) compIssues.push(`${rel}：anatomy 为空`);
  const st = Object.keys(doc.states || {});
  const miss = STATES.filter((k) => !st.includes(k));
  const extra = st.filter((k) => !STATES.includes(k));
  if (miss.length) compIssues.push(`${rel}：缺状态 ${miss.join(',')}`);
  if (extra.length) compIssues.push(`${rel}：多余状态 ${extra.join(',')}`);
  const sz = Object.keys(doc.sizes || {});
  const szMiss = SIZES.filter((k) => !sz.includes(k));
  if (szMiss.length) compIssues.push(`${rel}：缺尺寸档 ${szMiss.join(',')}`);
  const nDef = Object.values(doc.sizes || {}).filter((v) => v !== 'not-applicable').length;
  if (nDef === 0 && !doc.layout?.density) {
    compIssues.push(`${rel}：五档全部不适用但 layout 未说明替代方式`);
  }
  if (!Object.values(doc.tone || {}).some((v) => v !== 'not-applicable')) compIssues.push(`${rel}：tone 全为空`);
  const flat = JSON.stringify({ states: doc.states, sizes: doc.sizes, tone: doc.tone, layout: doc.layout });
  for (const m of flat.matchAll(/#[0-9a-fA-F]{3,8}|\b\d+px\b|rgba?\(/g)) {
    compIssues.push(`${rel}：契约出现字面值 ${m[0]}`);
  }
  for (const m of flat.matchAll(/var\((--[a-z0-9-]+)\)/g)) {
    if (!defNames.has(m[1])) compIssues.push(`${rel}：引用未定义令牌 ${m[1]}`);
  }
  if (!fs.existsSync(path.join(dir, 'passport.json'))) compIssues.push(`${rel}：缺护照 passport.json`);
  if (!fs.existsSync(path.join(dir, 'look.css'))) compIssues.push(`${rel}：缺 look.css`);
  compRow.push(`${rel}（${nDef} 档 / ${Object.values(doc.states||{}).filter((v)=>v!=='not-applicable').length} 态）`);
}
add('R8', compIssues.length ? 'error' : 'ok',
  `外观契约 ${compRow.length} 个${compRow.length ? '：' + compRow.join('、') : ''}`,
  compIssues.slice(0, 10));

/* R9 图标：索引与文件一一对应，24 网格、currentColor、无硬编码色 */
const icoDir = path.join(target, 'icons');
const icoIssues = [];
let icoCount = 0;
if (fs.existsSync(icoDir)) {
  let idx = null;
  try { idx = JSON.parse(fs.readFileSync(path.join(icoDir, 'index.json'), 'utf8')); } catch { icoIssues.push('icons/index.json 缺失或无法解析'); }
  if (idx) {
    if (idx.grid !== 24) icoIssues.push(`index.json 网格应为 24，实为 ${idx.grid}`);
    const listed = new Set();
    for (const it of idx.icons || []) {
      if (listed.has(it.name)) icoIssues.push(`索引重复：${it.name}`);
      listed.add(it.name);
      const f = path.join(icoDir, it.file);
      if (!fs.existsSync(f)) { icoIssues.push(`索引有、文件无：${it.name}`); continue; }
      const svg = fs.readFileSync(f, 'utf8');
      if (!/viewBox="0 0 24 24"/.test(svg)) icoIssues.push(`${it.name}：viewBox 不是 24 网格`);
      if (!/stroke="currentColor"/.test(svg) || !/fill="none"/.test(svg)) icoIssues.push(`${it.name}：未用 currentColor 描边`);
      if (/#[0-9a-fA-F]{3,8}|rgba?\(/.test(svg)) icoIssues.push(`${it.name}：出现硬编码颜色`);
    }
    for (const f of fs.readdirSync(path.join(icoDir, 'svg'))) {
      const n = f.replace(/\.svg$/, '');
      if (!listed.has(n)) icoIssues.push(`文件有、索引无：${n}`);
    }
    icoCount = (idx.icons || []).length;
  }
}
add('R9', icoIssues.length ? 'error' : 'ok', `图标 ${icoCount} 个（24 网格 / currentColor / 索引一致）`, icoIssues.slice(0, 10));

/* R10 规范：四篇齐全且每篇至少 5 条可判定规则 */
const guideDir = path.join(target, 'guidelines');
const guideIssues = [];
const REQUIRED_GUIDES = ['排版.md', '间距.md', '层级.md', '用法与禁忌.md'];
for (const g of REQUIRED_GUIDES) {
  const f = path.join(guideDir, g);
  if (!fs.existsSync(f)) { guideIssues.push(`缺 ${g}`); continue; }
  const text = fs.readFileSync(f, 'utf8');
  const rules = text.match(/\|\s*[A-Z]-\d{2}\s*\|/g) || [];
  if (rules.length < 5) guideIssues.push(`${g}：可判定规则 ${rules.length} 条，少于 5 条`);
  if (!/出处/.test(text)) guideIssues.push(`${g}：未写依据出处`);
}
add('R10', guideIssues.length ? 'error' : 'ok', `规范 ${REQUIRED_GUIDES.length} 篇（每篇 ≥5 条规则 + 出处）`, guideIssues.slice(0, 10));

/* R11 几何：契约有 surface 与单位说明；行高与令牌一致；绑定来源＝令牌源或壳自持私有变量 */
const geoDir = path.join(target, 'geometry');
const geoIssues = [];
const geoRow = [];
const tokenPx = (name) => {
  const t = (manifest?.tokens || []).find((x) => x.name === name);
  return t ? parseInt(String(t.value), 10) : null;
};
/* 壳自持私有几何变量（--sh- / --ca- / --cr- 前缀）：声明在壳 look.css / 验收台手写壳 shell.css，
   不进 tokens 语义层；R11 绑定到这些变量时以壳内声明值为准对账（规范 §5、ADR-0051 第 4 条） */
const shellHeld = new Map();
const shellCssFiles = [
  path.join(target, 'shells/console/look.css'),
  path.join(target, 'shells/cooladmin/look.css'),
  path.join(target, 'shells/retiehe/look.css'),
  path.join(rootDir, 'delivery/I01_build/generators/derived-project/shell/shell.css'),
];
for (const f of shellCssFiles) {
  if (!fs.existsSync(f)) continue;
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    shellHeld.set(m[1], m[2].trim());
  }
}
const heldPx = (token) => {
  const raw = shellHeld.get(token);
  if (raw === undefined) return null;
  const m = raw.match(/^(-?\d+(?:\.\d+)?)px$/);
  return m ? Number(m[1]) : null;
};
for (const f of walkFor(geoDir, (n) => n === 'contract.json')) {
  let doc;
  try { doc = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { geoIssues.push(`${path.basename(path.dirname(f))}：JSON 解析失败`); continue; }
  const surface = doc.surface || path.basename(path.dirname(f));
  if (!doc.surface) geoIssues.push(`${surface}：缺 surface 字段`);
  if (!/px/.test(String(doc.notes || '')) && !doc.$description) geoIssues.push(`${surface}：未说明单位`);
  if (typeof doc.rowHeight === 'number') {
    const reg = tokenPx('--size-row-regular');
    if (reg !== null && doc.rowHeight !== reg) geoIssues.push(`${surface}：rowHeight ${doc.rowHeight} ≠ 令牌 ${reg}`);
  }
  // 绑定：契约的每个数值必须由令牌源或壳自持变量解析而来（更好线的要求）
  const getPath = (obj, p) => p.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
  if (doc.bindings) {
    for (const [field, token] of Object.entries(doc.bindings)) {
      const v = getPath(doc, field);
      if (typeof v !== 'number') { geoIssues.push(`${surface}：bindings.${field} 在契约里不是数值`); continue; }
      const tv = tokenPx(token);
      if (tv !== null) {
        if (v !== tv) geoIssues.push(`${surface}：${field} ${v} ≠ 令牌 ${token} ${tv}`);
      } else {
        const hp = heldPx(token);
        if (hp === null) geoIssues.push(`${surface}：${field} 绑定的令牌 ${token} 不存在（既不在令牌源，也不在壳自持变量）`);
        else if (v !== hp) geoIssues.push(`${surface}：${field} ${v} ≠ 壳自持变量 ${token} ${hp}`);
      }
    }
  } else {
    const numeric = Object.entries(doc).filter(([k, v]) => typeof v === 'number' && k !== 'rowHeight' && k !== 'rowHeightCompact');
    if (numeric.length) geoIssues.push(`${surface}：${numeric.map(([k]) => k).join('、')} 是裸数值，须加 bindings 指向令牌`);
  }
  if (typeof doc.rowHeightCompact === 'number') {
    const cmp = tokenPx('--size-row-compact');
    if (cmp !== null && doc.rowHeightCompact !== cmp) geoIssues.push(`${surface}：rowHeightCompact ${doc.rowHeightCompact} ≠ 令牌 ${cmp}`);
  }
  geoRow.push(surface);
}
add('R11', geoIssues.length ? 'error' : 'ok', `几何契约 ${geoRow.length} 个${geoRow.length ? '：' + geoRow.join('、') : ''}`, geoIssues.slice(0, 10));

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
    for (const m of text.matchAll(new RegExp(`(${P}[a-z0-9-]+)\\s*:\\s*(\\d+)px`, 'g'))) {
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
  const ref = raw.match(new RegExp(`var\\(\\s*(${P}[a-z0-9-]+)`));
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

/* R13 参考壳内化基线（R-DS-23）：参考外部项目内化的壳必须冻结 reference-baseline.json，
   记录参考源文件 sha256 与实测几何/响应式/导航参数，并与 geometry.mjs / appearance.json / look.css 逐项对账。 */
const baselineIssues = [];
const shellDirsForBaseline = fs.existsSync(path.join(target, 'shells'))
  ? fs.readdirSync(path.join(target, 'shells'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()
  : [];
let baselineChecked = 0;
for (const name of shellDirsForBaseline) {
  const dir = path.join(target, 'shells', name);
  const passportFile = path.join(dir, 'passport.json');
  if (!fs.existsSync(passportFile)) continue;
  let passport;
  try { passport = JSON.parse(fs.readFileSync(passportFile, 'utf8')); } catch { baselineIssues.push(`shells/${name}/passport.json：JSON 解析失败`); continue; }
  const referenceShell = Boolean(passport.referenceBaseline) || /参考|内化/.test(String(passport.origin || ''));
  if (!referenceShell) continue;
  const relBaseline = passport.referenceBaseline || 'reference-baseline.json';
  const baselineFile = path.join(dir, relBaseline);
  if (!fs.existsSync(baselineFile)) {
    baselineIssues.push(`shells/${name}：参考内化壳缺 ${relBaseline}（R-DS-23，不得以壳内自洽代替参考源实测基线）`);
    continue;
  }
  let baseline;
  try { baseline = JSON.parse(fs.readFileSync(baselineFile, 'utf8')); } catch (e) { baselineIssues.push(`shells/${name}/${relBaseline}：JSON 解析失败：${e.message}`); continue; }
  baselineChecked += 1;
  if ((baseline.$schema || baseline.schema) !== 'a10/shell-reference-baseline@1') baselineIssues.push(`shells/${name}/${relBaseline}：schema 应为 a10/shell-reference-baseline@1`);
  if (baseline.shell !== name) baselineIssues.push(`shells/${name}/${relBaseline}：shell 字段 ${baseline.shell} 与目录名不一致`);
  const evidence = Array.isArray(baseline.reference?.evidence) ? baseline.reference.evidence : [];
  if (!evidence.length) baselineIssues.push(`shells/${name}/${relBaseline}：缺参考源证据 reference.evidence`);
  for (const ev of evidence) {
    if (!ev.file) baselineIssues.push(`shells/${name}/${relBaseline}：参考证据缺 file`);
    if (!/^[0-9a-f]{64}$/.test(String(ev.sha256 || ''))) baselineIssues.push(`shells/${name}/${relBaseline}：参考证据 ${ev.file || '?'} 缺合法 sha256`);
  }
  /* 内化分轨（R-DS-23）：自有/可读源码＝source-replica（必须有源码→实现映射）；无源码/许可受限＝clean-room（必须有 cleanRoom 边界声明，不得抄源码） */
  const mode = baseline.internalizationMode;
  if (!['source-replica', 'clean-room'].includes(String(mode || ''))) {
    baselineIssues.push(`shells/${name}/${relBaseline}：internalizationMode 须为 source-replica 或 clean-room（按源码可读性判型，不得混用）`);
  } else if (mode === 'source-replica') {
    const mapping = Array.isArray(baseline.sourceMapping) ? baseline.sourceMapping : [];
    if (mapping.length < 3) baselineIssues.push(`shells/${name}/${relBaseline}：source-replica 须给出 sourceMapping（≥3 条 源码位置→实现位置）`);
    for (const m of mapping) {
      if (!m?.reference || !m?.implementation) baselineIssues.push(`shells/${name}/${relBaseline}：sourceMapping 条目缺 reference/implementation`);
    }
  } else if (mode === 'clean-room') {
    const cr = baseline.reference?.cleanRoom;
    if (!cr || !cr.boundary || !cr.rationale) baselineIssues.push(`shells/${name}/${relBaseline}：clean-room 须声明 reference.cleanRoom.boundary 与 rationale（只依靠公开行为/契约/度量证据，不复制源码）`);
    if (Array.isArray(baseline.sourceMapping) && baseline.sourceMapping.length) baselineIssues.push(`shells/${name}/${relBaseline}：clean-room 不得声明 sourceMapping（禁止源码级搬转）`);
  }
  const geo = baseline.geometry || {};
  if (Object.keys(geo).length === 0) baselineIssues.push(`shells/${name}/${relBaseline}：缺 geometry 实测值`);
  // 与 appearance.json 对账
  const appearanceFile = path.join(dir, 'appearance.json');
  if (fs.existsSync(appearanceFile)) {
    try {
      const ap = JSON.parse(fs.readFileSync(appearanceFile, 'utf8'));
      if (JSON.stringify(ap.geometry || {}) !== JSON.stringify(geo)) baselineIssues.push(`shells/${name}：appearance.json 几何与参考基线不一致`);
    } catch { baselineIssues.push(`shells/${name}/appearance.json：JSON 解析失败`); }
  }
  // 与 geometry.mjs 对账
  const geoFile = path.join(dir, 'src/geometry.mjs');
  if (fs.existsSync(geoFile)) {
    try {
      const mod = await import(`${pathToFileURL(geoFile).href}?t=${Date.now()}`);
      if (JSON.stringify(mod.GEOMETRY || {}) !== JSON.stringify(geo)) baselineIssues.push(`shells/${name}/src/geometry.mjs：GEOMETRY 与参考基线不一致`);
    } catch (e) { baselineIssues.push(`shells/${name}/src/geometry.mjs：无法加载：${e.message}`); }
  } else {
    baselineIssues.push(`shells/${name}：缺 src/geometry.mjs`);
  }
  // 与 look.css 壳私有变量对账
  const lookFile = path.join(dir, 'look.css');
  if (fs.existsSync(lookFile)) {
    const css = stripComments(fs.readFileSync(lookFile, 'utf8'));
    const vars = baseline.geometryVars || {};
    for (const [varName, key] of Object.entries(vars)) {
      const val = geo[key];
      if (typeof val !== 'number') { baselineIssues.push(`shells/${name}/${relBaseline}：geometryVars ${varName} 指向不存在几何字段 ${key}`); continue; }
      const re = new RegExp(`${varName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:\\s*([^;]+);`);
      const m = css.match(re);
      if (!m || m[1].trim() !== `${val}px`) baselineIssues.push(`shells/${name}/look.css：${varName} 与参考基线 ${val}px 不一致`);
    }
  } else {
    baselineIssues.push(`shells/${name}：缺 look.css`);
  }
}
add('R13', baselineIssues.length ? 'error' : 'ok', `参考壳内化基线对账 ${baselineChecked} 套（${baselineIssues.length} 项问题）`, baselineIssues.slice(0, 12));

/* R14 跨端响应式契约（R-DS-25）：断点唯一源、字号不随视口缩放、vh 必须 dvh 回退、viewport-fit=cover */
const responsiveIssues = [];
const responsiveStats = { files: 0, media: 0, vh: 0 };
const responsiveContractFile = path.join(target, 'geometry/responsive/contract.json');
let responsiveAllowed = new Set();
if (!fs.existsSync(responsiveContractFile)) {
  responsiveIssues.push('缺 geometry/responsive/contract.json（跨端响应式唯一契约源）');
} else {
  try {
    const rc = JSON.parse(fs.readFileSync(responsiveContractFile, 'utf8'));
    if (rc.$schema !== 'a10/responsive-contract@1') responsiveIssues.push('responsive/contract.json：$schema 应为 a10/responsive-contract@1');
    const collectNums = (value, out = []) => {
      if (typeof value === 'number') out.push(value);
      else if (value && typeof value === 'object') for (const v of Object.values(value)) collectNums(v, out);
      return out;
    };
    responsiveAllowed = new Set([
      ...collectNums(rc.breakpoints || {}),
      ...collectNums(rc.shellStructuralBreakpoints || {}),
    ]);
    if (!responsiveAllowed.size) responsiveIssues.push('responsive/contract.json：未声明任何断点');
    const inv = rc.invariants || {};
    if (inv.fontSizeLockedAcrossViewports !== true || inv.mediaQueryFontSizeForbidden !== true) responsiveIssues.push('responsive/contract.json：必须锁定字号不随视口缩放（fontSizeLockedAcrossViewports + mediaQueryFontSizeForbidden）');
    if (inv.viewportFit !== 'cover') responsiveIssues.push('responsive/contract.json：viewportFit 必须为 cover');
    if (inv.touchTargetMinPx !== 44 || inv.touchHitExpansion !== 'transparent') responsiveIssues.push('responsive/contract.json：触控目标须 44px 且透明外扩');
    if (inv.capabilityHiddenOnSmallViewport !== false) responsiveIssues.push('responsive/contract.json：不得因小屏隐藏能力');
  } catch (e) { responsiveIssues.push(`responsive/contract.json：JSON 解析失败：${e.message}`); }
}
const responsiveCssFiles = [
  ...walkFor(target, (n) => n.endsWith('.css')).filter((f) => !isAbsorbed(f) && !/[\\/]generated[\\/]/.test(f)),
  ...walkFor(path.join(rootDir, 'host/C05_composition_root/src/app/assets'), (n) => n.endsWith('.css')),
];
const findBlockEnd = (text, openIdx) => {
  let depth = 0;
  for (let i = openIdx; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}') { depth -= 1; if (depth === 0) return i; }
  }
  return text.length;
};
for (const file of [...new Set(responsiveCssFiles)]) {
  const rel = path.relative(rootDir, file);
  const raw = fs.readFileSync(file, 'utf8');
  const css = stripComments(raw);
  responsiveStats.files += 1;
  const mediaRe = /@media[^{]*\{/g;
  let mm;
  while ((mm = mediaRe.exec(css))) {
    const head = mm[0].slice(0, -1);
    const openIdx = mm.index + mm[0].length - 1;
    const closeIdx = findBlockEnd(css, openIdx);
    const body = css.slice(openIdx + 1, closeIdx);
    responsiveStats.media += 1;
    for (const w of head.matchAll(/(?:min|max)-width\s*:\s*(\d+(?:\.\d+)?)px/g)) {
      const val = Number(w[1]);
      if (!responsiveAllowed.has(val)) responsiveIssues.push(`${rel}：断点 ${val}px 未在 responsive/contract.json 登记（禁止任意断点）`);
    }
    if (/font-size\s*:|--(?:text|font-size)-[a-z0-9-]+\s*:/i.test(body)) {
      responsiveIssues.push(`${rel}：@media ${head.trim()} 内改写字号（只允许布局重排，字号全端一致）`);
    }
  }
  const lines = css.split('\n');
  lines.forEach((line, idx) => {
    if (!/\b\d+(?:\.\d+)?vh\b/.test(line)) return;
    responsiveStats.vh += 1;
    const window = lines.slice(idx, idx + 2).join(' ');
    if (!/\b\d+(?:\.\d+)?dvh\b/.test(window)) responsiveIssues.push(`${rel}:${idx + 1}：使用 vh 但缺 dvh 回退`);
  });
}
const httpTemplate = path.join(rootDir, 'host/C05_composition_root/src/app/server-http.mjs');
if (fs.existsSync(httpTemplate)) {
  const src = fs.readFileSync(httpTemplate, 'utf8');
  const metas = [...src.matchAll(/<meta\s+name=["']viewport["'][^>]*>/g)].map((m) => m[0]);
  if (!metas.length) responsiveIssues.push('C05 server-http.mjs：未找到 viewport meta');
  for (const tag of metas) {
    if (!/viewport-fit=cover/.test(tag)) responsiveIssues.push(`C05 server-http.mjs：viewport meta 缺 viewport-fit=cover（${tag.slice(0, 80)}…）`);
  }
}
add('R14', responsiveIssues.length ? 'error' : 'ok', `跨端响应式契约：扫描 ${responsiveStats.files} 个 CSS、${responsiveStats.media} 个媒体块、${responsiveStats.vh} 处 vh，允许断点 {${[...responsiveAllowed].sort((a, b) => a - b).join(',')}}（${responsiveIssues.length} 项问题）`, responsiveIssues.slice(0, 12));

/* R15 标准行容器与表格固定格式（R-DS-26）：单行不换行是默认，显式声明才换行 */
const rowIssues = [];
const rowCssFile = path.join(target, 'layout/row/default/look.css');
if (!fs.existsSync(rowCssFile)) {
  rowIssues.push('缺少标准行容器外观 layout/row/default/look.css');
} else {
  const rowCss = stripComments(fs.readFileSync(rowCssFile, 'utf8'));
  const blockOf = (selectorRe) => {
    for (const m of rowCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selectors = m[1].split(',').map((x) => x.trim());
      if (selectors.some((sel) => selectorRe.test(sel))) return m[2];
    }
    return null;
  };
  const trackBody = blockOf(/^\.row__track$/);
  if (!trackBody || !/flex-wrap\s*:\s*nowrap/.test(trackBody) || !/overflow-x\s*:\s*auto/.test(trackBody)) {
    rowIssues.push('layout/row/look.css：.row__track 必须默认 flex-wrap:nowrap + overflow-x:auto（容器内横滚）');
  }
  if (!/\.row\[data-overflow="wrap"\][^{]*\{[^}]*flex-wrap\s*:\s*wrap/s.test(rowCss)) rowIssues.push('layout/row/look.css：缺少显式 overflow=wrap 规则');
  if (!/\.row\[data-kind="actions"\]/.test(rowCss) || !/\.row__more-menu/.test(rowCss)) rowIssues.push('layout/row/look.css：缺少操作行收拢（actions + 更多菜单）样式');
}
const tableLook = path.join(target, 'components/table/default/look.css');
if (fs.existsSync(tableLook)) {
  const tcss = stripComments(fs.readFileSync(tableLook, 'utf8'));
  const bodyOf = (selectorRe) => {
    const bodies = [];
    for (const m of tcss.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selectors = m[1].split(',').map((x) => x.trim());
      if (selectors.some((sel) => selectorRe.test(sel))) bodies.push(m[2]);
    }
    return bodies.join('\n');
  };
  const pagerBody = bodyOf(/^\.table__pagination$/);
  if (!pagerBody || /flex-wrap\s*:\s*wrap/.test(pagerBody) || !/flex-wrap\s*:\s*nowrap/.test(pagerBody)) rowIssues.push('components/table/default/look.css：.table__pagination 必须单行不换行（禁止 flex-wrap:wrap）');
  const cellBody = bodyOf(/^\.table__cell$/);
  if (!cellBody || !/white-space\s*:\s*nowrap/.test(cellBody)) rowIssues.push('components/table/default/look.css：.table__cell 必须默认 white-space:nowrap');
  const toolbarBody = bodyOf(/^\.table__toolbar$/);
  if (toolbarBody && /flex-wrap\s*:\s*wrap/.test(toolbarBody)) rowIssues.push('components/table/default/look.css：.table__toolbar 不得换行');
}
const repoRoot = path.resolve(rootDir, '..');
const singleRowCssRoots = [
  target,
  path.join(rootDir, 'host/C05_composition_root/src/app/assets'),
  ...fs.readdirSync(path.join(repoRoot, 'projects'), { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(repoRoot, 'projects', e.name, 'assets')))
    .map((e) => path.join(repoRoot, 'projects', e.name, 'assets')),
];
const singleRowSelectorRe = /(pagination|pager|table-footer|table-toolbar|table-actions|page-actions|crud-pagination|crud-resource__(?:head|toolbar|actions|filters)|toolbar__right)|(^|\.)toolbar(\b|$)/;
let singleRowScanned = 0;
for (const cssFile of [...new Set(singleRowCssRoots.flatMap((d) => walkFor(d, (n) => n.endsWith('.css'))))]) {
  if (/[\\/](?:generated|dist|absorbed)[\\/]/.test(cssFile)) continue;
  const rel = path.relative(repoRoot, cssFile);
  if (!rel.startsWith('platform/') && !rel.startsWith('projects/')) continue;
  const css = stripComments(fs.readFileSync(cssFile, 'utf8'));
  singleRowScanned += 1;
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectorText = m[1].trim();
    const body = m[2];
    if (!/flex-wrap\s*:\s*wrap/.test(body)) continue;
    const hit = selectorText.split(',').some((sel) => singleRowSelectorRe.test(sel.trim()));
    if (hit) rowIssues.push(`${rel}：${selectorText.slice(0, 80)} 使用 flex-wrap:wrap（分页/工具栏/操作行必须单行，横滚或 collapse 收拢）`);
  }
}
add('R15', rowIssues.length ? 'error' : 'ok', `标准行容器与表格固定格式：扫描 ${singleRowScanned} 个 CSS（${rowIssues.length} 项问题）`, rowIssues.slice(0, 12));

/* 输出 */
const summary = {
  target: path.relative(process.cwd(), target) || target,
  files: files.length,
  tokenDefs: allDefs.length,
  tokenUnique: uniqueDefs.length,
  refs: allRefs.length,
  rules,
};
/* R12 迁入保真套清点：absorbed/ 下每套自带令牌源，独立报告（不参与本层 R1-R7 规则） */
if (absorbedDefs.length || fs.existsSync(path.join(target, 'absorbed'))) {
  const absDir = path.join(target, 'absorbed');
  const sets = fs.existsSync(absDir) ? fs.readdirSync(absDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name) : [];
  const defNamesAbs = new Set(absorbedDefs.map((d) => d.name));
  const runtimeParams = new Set(['--left', '--width']);
  const unresolved = [...new Set(absorbedRefs.map((r) => r.name))].filter((n) => !defNamesAbs.has(n) && !runtimeParams.has(n));
  add(
    'R12',
    unresolved.length ? 'warn' : 'ok',
    `迁入保真套 ${sets.length} 套（${sets.join('、') || '无'}）：令牌定义 ${defNamesAbs.size} 个，组件样式引用均可解析` +
      (unresolved.length ? `；未解析引用 ${unresolved.length} 个（运行时注入参数按白名单放行）` : ''),
    unresolved.slice(0, 10),
  );
}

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
