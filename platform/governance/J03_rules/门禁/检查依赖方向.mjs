#!/usr/bin/env node
// 门禁：依赖方向 + 内核纯性
// 规则：
//   1) 跨域 import 只能朝内：A/B → C → D；E/F/G → D；H 只依赖 H；I/J 开发期可读任意域
//   2) D_domain（内核）：禁止外部包 / node 内置模块 / 常见 IO 与副作用 API
//   3) C_application（内圈编排，除 C05 装配根）：禁止外部包 / node 内置模块
//   4) C05 composition_root：装配根特例，允许认识所有层
//   5) B07_contract：协议与契约，允许被任何域引用
//   6) R-ARCH-05 入口封装（更好线·原生预防）：跨层 import 只准用 "#层码" 别名（经根 package.json imports
//      映射到目标层 src/index 正门，Node 原生拒绝内部子路径）；跨层相对 src 引用判红（相对路径会绕过 imports）。
//      tests 夹具/J06 共享 lib 豁免。别名映射由 imports-map 生成器投影，新鲜度由 build-all --check 看守。
// 用法：node governance/J03_rules/门禁/检查依赖方向.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLayerMeta } from '../../../quality/J06_scripts/脚本/lib/layer-meta.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
// 仅为存量 15/83 依赖方向门禁读取历史目录清单；新模块边界以 ADR-0071 与架构与模块边界标准.md 为准。
const std = fs.readFileSync(path.join(root, 'governance/J02_docs/历史归档/分层标准-旧版-15-System-83-Layer.md'), 'utf8');
const codes = [...std.matchAll(/^\| ([A-J]\d{2}) \|/gm)].map(m => m[1]);
// 允许依赖的目标域字母；null = 开发期，允许任意域
const allowedDomains = {
  A: ['A', 'C', 'D', 'H'],
  B: ['B', 'C', 'D', 'H'],
  C: ['C', 'D', 'H'],
  D: ['D', 'H'],
  E: ['D', 'E', 'H'],
  F: ['D', 'F', 'H'],
  G: ['D', 'G', 'H'],
  H: ['H'],
  I: null,
  J: null,
};
const SOURCE_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '.py', '.go', '.java', '.kt', '.swift', '.rb', '.rs', '.php', '.cs']);
/* absorbed = 外部项目保真迁入区（原样存档、非运行态）；out = 验收台生成物（由验收台门禁/K10 单独校验） */
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'output', 'absorbed', 'out']);

// 收集层目录与源码文件（目录归位来自 catalog.json 经 layer-meta 投影）
const meta = loadLayerMeta(root, { fresh: true });
const layers = meta.rows.filter((r) => codes.includes(r.code) && fs.existsSync(path.join(root, r.relPath))).map((r) => ({
  code: r.code, letter: r.code[0], absDir: path.join(root, r.relPath),
}));

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (SOURCE_EXT.has(path.extname(e.name))) out.push(p);
  }
  return out;
}

const layerCodeOfPath = absPath => {
  const rel = path.relative(root, absPath).split(path.sep);
  for (const seg of rel) {
    const m = seg.match(/^([A-J]\d{2})_/);
    if (m && codes.includes(m[1])) return m[1];
  }
  return null;
};

const relOf = p => path.relative(root, p);
const errors = [];
const lineOf = (text, idx) => text.slice(0, idx).split('\n').length;

// R-ARCH-05 入口封装（更好线）：读根 package.json 的 imports 别名映射（imports-map 生成器投影）。
// 别名 "#d06" → D06 的 src/index.mjs 正门；Node 对未列出子路径原生拒绝（ERR_PACKAGE_IMPORT_NOT_DEFINED）。
const importsMap = (() => {
  const p = path.join(root, '..', 'package.json');
  if (!fs.existsSync(p)) { errors.push('缺根 package.json（imports 别名映射）：运行 imports-map 生成器'); return {}; }
  try { return JSON.parse(fs.readFileSync(p, 'utf8')).imports || {}; }
  catch (e) { errors.push(`package.json imports 解析失败：${e.message}`); return {}; }
})();
const aliasToCode = new Map(); // '#d06' -> 'D06'
for (const [alias, target] of Object.entries(importsMap)) {
  if (!alias.startsWith('#')) { errors.push(`imports 键须以 # 开头：${alias}`); continue; }
  if (alias === '#shell-config') continue; // 根装配开关，不属层别名
  if (alias.startsWith('#platform/')) { // 系统门面（ADR-0046 试点）：只能指向该 System 根 index.mjs
    const sys = alias.slice('#platform/'.length);
    if (!/^[a-z0-9][a-z0-9-]*$/.test(sys) || String(target) !== `./platform/${sys}/index.mjs` || !fs.existsSync(path.resolve(path.dirname(root), String(target)))) {
      errors.push(`imports 系统门面别名 ${alias} 须指向已存在的 ./platform/${sys}/index.mjs（实际 ${target}）`);
    }
    continue;
  }
  const code = alias.slice(1).toUpperCase();
  const tl = layers.find(l => l.code === code);
  if (!tl) { errors.push(`imports 别名 ${alias} 指向未登记层 ${code}`); continue; }
  const abs = path.resolve(path.dirname(root), target);
  const relT = path.relative(tl.absDir, abs).split(path.sep);
  if (path.basename(abs) !== 'index.mjs' || !relT.includes('src') || !fs.existsSync(abs)) {
    errors.push(`imports 别名 ${alias} 须指向 ${code} 的 src/index.mjs 正门（实际 ${target}）`); continue;
  }
  aliasToCode.set(alias, code);
}

// 跨层相对 src 引用＝绕过 imports 原生封装的 loophole，判红须改用 #别名。
// 豁免：目标层 tests/ 夹具（共享契约测试套件，非生产公开面）；J06 脚本/lib（门禁/生成器共享工具库）。
// 同层内部相对 import 不受约束（层内高内聚）。正门强制由 imports 字段原生完成，门禁堵相对路径绕过。
function encapsulationViolation(file, targetAbs, targetCode, spec, text, idx) {
  const tl = layers.find(l => l.code === targetCode);
  if (!tl) return null;
  const relTarget = path.relative(tl.absDir, targetAbs);
  const segs = relTarget.split(path.sep);
  if (targetCode === 'J06' && segs[0] === '脚本' && segs[1] === 'lib') return null; // 共享工具库豁免
  if (segs[0] !== 'src') return null; // tests 夹具/契约/根入口不在此列
  return `${relOf(file)}:${lineOf(text, idx)} (${layerCodeOfPath(file)}) → 跨层须用 "#${targetCode.toLowerCase()}" 别名（imports 原生封装），禁止相对路径直达 ${targetCode} 的 src "${spec}"（R-ARCH-05 入口封装）`;
}
// 负例自测：证明封装规则真的会咬人（相对跨层 src 判红、共享库放行、别名映射正确、原生拒绝内部子路径）
(function selfTest() {
  const src = path.join(root, 'resource-engine/D01_service/src/crud-rules.mjs');
  const internal = path.join(root, 'resource-engine/D06_invariant/src/invariant.mjs');
  const index = path.join(root, 'resource-engine/D06_invariant/src/index.mjs');
  const lib = path.join(root, 'quality/J06_scripts/脚本/lib/layer-meta.mjs');
  const t = 'import x from "y";';
  if (!encapsulationViolation(src, internal, 'D06', '../../D06_invariant/src/invariant.mjs', t, 0)) {
    console.error('✗ 入口封装自测失败：跨层相对直达 src 内部未被判红（门禁是 no-op）'); process.exit(1);
  }
  if (!encapsulationViolation(src, index, 'D06', '../../D06_invariant/src/index.mjs', t, 0)) {
    console.error('✗ 入口封装自测失败：跨层相对直达 src/index 未被判红（相对路径绕过 imports 的 loophole 未堵）'); process.exit(1);
  }
  if (encapsulationViolation(src, lib, 'J06', '../../J06_scripts/脚本/lib/layer-meta.mjs', t, 0)) {
    console.error('✗ 入口封装自测失败：J06 共享工具库豁免失效'); process.exit(1);
  }
  if (aliasToCode.get('#d06') !== 'D06') {
    console.error('✗ 入口封装自测失败：别名 #d06 未映射到 D06（imports 映射缺失或错误）'); process.exit(1);
  }
  // 原生预防实证：正门可解析、内部子路径被 Node 原生拒绝（更好线的核心证据）
  try {
    import.meta.resolve('#d06');
  } catch (e) {
    console.error('✗ 入口封装自测失败：正门 #d06 无法原生解析：' + e.code); process.exit(1);
  }
  let refused = false;
  try { import.meta.resolve('#d06/invariant.mjs'); } catch (e) { refused = e.code === 'ERR_PACKAGE_IMPORT_NOT_DEFINED'; }
  if (!refused) {
    console.error('✗ 入口封装自测失败：#d06/invariant.mjs 未被 Node 原生拒绝（更好线封装失效）'); process.exit(1);
  }
})();

// 字面量区间识别：字符串/模板文本/注释里的 import、IO 文本是「数据」不是「代码」，
// 不应被当成真实依赖或副作用（S22：修复模板字符串内 import 文本误判，免除 'im'+'port' 拆字畸形写法）。
// 模板的 ${...} 表达式内部是真实代码，仍参与扫描；仅模板的纯文本段计为字面量。
// 区间带 kind：import 判定只排除「模板文本/注释」里的匹配（真实 import 的 specifier 本就是普通字符串，须保留）；
// IO 判定排除一切字面量（字符串里的 IO 文本是数据；真实 import 的 node: 由 specifier 扫描负责）。
function literalRanges(text) {
  const ranges = [];
  const n = text.length;
  const add = (a, b, kind) => { if (b > a) ranges.push([a, b, kind]); };
  function scanString(i, q) {
    let j = i + 1;
    while (j < n) {
      if (text[j] === '\\') { j += 2; continue; }
      if (text[j] === q) { j++; break; }
      if (text[j] === '\n') { j++; break; }
      j++;
    }
    add(i, j, 'string'); return j;
  }
  function scanTemplate(i) {
    let j = i + 1; let litStart = i;
    while (j < n) {
      if (text[j] === '\\') { j += 2; continue; }
      if (text[j] === '`') { add(litStart, j + 1, 'template'); return j + 1; }
      if (text[j] === '$' && text[j + 1] === '{') {
        add(litStart, j, 'template'); j += 2; let bd = 1;
        while (j < n && bd > 0) {
          const ch = text[j];
          if (ch === '{') { bd++; j++; }
          else if (ch === '}') { bd--; if (bd === 0) { j++; break; } j++; }
          else if (ch === '"' || ch === "'") { j = scanString(j, ch); }
          else if (ch === '`') { j = scanTemplate(j); }
          else j++;
        }
        litStart = j; continue;
      }
      j++;
    }
    add(litStart, n, 'template'); return n;
  }
  let i = 0;
  while (i < n) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '/') { let j = i; while (j < n && text[j] !== '\n') j++; add(i, j, 'comment'); i = j; continue; }
    if (c === '/' && text[i + 1] === '*') { let j = i + 2; while (j < n && !(text[j] === '*' && text[j + 1] === '/')) j++; j = Math.min(n, j + 2); add(i, j, 'comment'); i = j; continue; }
    if (c === '"' || c === "'") { i = scanString(i, c); continue; }
    if (c === '`') { i = scanTemplate(i); continue; }
    i++;
  }
  return ranges;
}
const inLiteral = (ranges, idx) => ranges.some(([a, b]) => idx >= a && idx < b);
const inDataLiteral = (ranges, idx) => ranges.some(([a, b, k]) => idx >= a && idx < b && (k === 'template' || k === 'comment'));

// 外部依赖与纯性扫描
const BARE_FORBIDDEN_SRC = code => code[0] === 'D' || (code[0] === 'C' && code !== 'C05');
const IO_PATTERNS = [
  [/\bprocess\s*\./, 'process（运行时进程 API）'],
  [/\bfetch\s*\(/, 'fetch（网络 IO）'],
  [/\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b/, '浏览器存储（IO）'],
  [/\bdocument\s*\.|\bwindow\s*\./, 'DOM/浏览器全局对象'],
  [/\bconsole\s*\./, 'console（输出 IO）'],
  [/\bDate\s*\.now\b|\bnew\s+Date\s*\(/, '当前时间（非确定性）'],
  [/\bMath\s*\.random\b/, '随机数（非确定性）'],
  [/\brequire\s*\(|\bnode:/, 'require / node 内置模块（IO）'],
];

let fileCount = 0;
for (const layer of layers) {
  if (!fs.existsSync(layer.absDir)) continue;
  const files = walk(layer.absDir);
  for (const file of files) {
    fileCount++;
    const ext = path.extname(file);
    const text = fs.readFileSync(file, 'utf8');
    const code = layer.code;
    const letter = code[0];
    const isTest = /\.test\.[mc]?[jt]s$/.test(path.basename(file));
    const ranges = literalRanges(text);
    const specifiers = []; // {spec, idx}

    if (['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.vue', '.svelte'].includes(ext)) {
      const pats = [
        /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g,
        /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
        /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
      ];
      for (const re of pats) for (const m of text.matchAll(re)) {
        // 关键字或 specifier 落在模板文本/注释里＝数据，跳过（普通字符串 specifier 是真实 import，保留）
        const specIdx = m.index + m[0].lastIndexOf(m[1]);
        if (inDataLiteral(ranges, m.index) || inDataLiteral(ranges, specIdx)) continue;
        specifiers.push({ spec: m[1], idx: m.index });
      }
    } else if (ext === '.py') {
      for (const m of text.matchAll(/^\s*(?:from\s+([.\w]+)\s+import|import\s+([.\w]+))/gm)) {
        const s = m[1] || m[2];
        if (s) specifiers.push({ spec: s, idx: m.index });
      }
    }

    for (const { spec, idx } of specifiers) {
      const isRelative = spec.startsWith('./') || spec.startsWith('../');
      const isAlias = spec.startsWith('#');
      if (isAlias) {
        if (spec.startsWith('#platform/')) {
          // 契约测试是系统门面的外部消费者：只有 I03 测试区的 system-entry 契约测试可导入，平台生产代码与其他测试一律禁止
          const rel = relOf(file).split(path.sep).join('/');
          if (rel === 'quality/I03_test/tests/platform-entry.test.mjs') continue;
          errors.push(`${relOf(file)}:${lineOf(text, idx)} (${code}) → 平台层禁止引用系统门面 "${spec}"（系统门面只面向项目；层间依赖必须显式经 #层码；仅 I03 的系统门面契约测试豁免，R-ARCH-05）`);
          continue;
        }
        // #层码 别名：经 imports 映射到目标层 index 正门（原生封装），按跨层依赖查方向
        const targetCode = aliasToCode.get(spec);
        if (!targetCode) {
          errors.push(`${relOf(file)}:${lineOf(text, idx)} (${code}) → 未定义的 imports 别名 "${spec}"（Node 原生会拒绝；跨层须用 "#层码" 正门，R-ARCH-05）`);
          continue;
        }
        if (targetCode === code) continue; // 同层别名
        if (targetCode === 'B07') continue; // 协议与契约共享
        if (letter === 'I' || letter === 'J' || code === 'C05') continue;
        const allowed = allowedDomains[letter];
        if (allowed && !allowed.includes(targetCode[0])) {
          errors.push(`${relOf(file)}:${lineOf(text, idx)} (${code}) → 禁止依赖 ${targetCode}（${spec}）：${letter} 环位组只允许依赖 ${allowed.join('/')} 环位组`);
        }
        continue;
      }
      if (isRelative) {
        const targetAbs = path.resolve(path.dirname(file), spec);
        const targetCode = layerCodeOfPath(targetAbs);
        if (!targetCode) continue;
        if (targetCode === code) continue;
        const encErr = encapsulationViolation(file, targetAbs, targetCode, spec, text, idx);
        if (encErr) errors.push(encErr);
        if (targetCode === 'B07') continue; // 协议与契约共享
        if (letter === 'I' || letter === 'J' || code === 'C05') continue;
        const allowed = allowedDomains[letter];
        if (allowed && !allowed.includes(targetCode[0])) {
          errors.push(`${relOf(file)}:${lineOf(text, idx)} (${code}) → 禁止依赖 ${targetCode}（${spec}）：${letter} 环位组只允许依赖 ${allowed.join('/')} 环位组`);
        }
      } else if (BARE_FORBIDDEN_SRC(code)) {
        if (isTest && spec.startsWith('node:')) continue; // 测试豁免 node 内置（node:test/assert 等），可用标准测试范式
        errors.push(`${relOf(file)}:${lineOf(text, idx)} (${code}) → 禁止外部/框架/IO 依赖 "${spec}"${code[0] === 'D' ? '（内核必须纯）' : '（内圈编排不得依赖框架/适配器）'}`);
      }
    }

    if (code[0] === 'D') {
      for (const [re, label] of IO_PATTERNS) {
        if (isTest && /node:/.test(label)) continue; // 测试豁免 node 内置
        const gre = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
        for (const m of text.matchAll(gre)) {
          if (inLiteral(ranges, m.index)) continue; // 字面量里的 IO 文本是数据，跳过
          const lineNo = lineOf(text, m.index);
          const lineText = text.split('\n')[lineNo - 1];
          if (/^\s*(\/\/|#|\*)/.test(lineText)) continue;
          errors.push(`${relOf(file)}:${lineNo} (${code}) → 内核疑似副作用/IO：${label}`);
        }
      }
    }
  }
}

if (errors.length) {
  console.error(`依赖方向检查失败（${errors.length} 项）：\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log(`依赖方向检查通过：扫描 ${fileCount} 个源文件（层目录 ${layers.length} 个），无越权依赖、内核保持纯净、跨层均用 #别名 经 imports 原生封装（正门可解析/内部子路径原生拒绝/相对跨层判红，自测通过）。`);
