#!/usr/bin/env node
// 门禁：依赖方向 + 内核纯性
// 规则：
//   1) 跨域 import 只能朝内：A/B → C → D；E/F/G → D；H 只依赖 H；I/J 开发期可读任意域
//   2) D_domain（内核）：禁止外部包 / node 内置模块 / 常见 IO 与副作用 API
//   3) C_application（内圈编排，除 C05 装配根）：禁止外部包 / node 内置模块
//   4) C05 composition_root：装配根特例，允许认识所有层
//   5) B07_contract：协议与契约，允许被任何域引用
//   6) R-ARCH-05 入口封装：跨层 import 只准经目标层 src/index 门面（tests 夹具/J06 共享 lib 豁免）
// 用法：node J_governance/J03_rules/门禁/检查依赖方向.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const std = fs.readFileSync(path.join(root, 'J_governance/J02_docs/分层标准.md'), 'utf8');
const codes = [...std.matchAll(/^\| ([A-J]\d{2}) \|/gm)].map(m => m[1]);
const domDirs = { A:'A_client', B:'B_edge', C:'C_application', D:'D_domain', E:'E_data', F:'F_infrastructure', G:'G_ai', H:'H_cross_cutting', I:'I_delivery', J:'J_governance' };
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
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'output']);

// 收集层目录与源码文件
const layers = []; // {code, letter, absDir}
for (const [letter, domDir] of Object.entries(domDirs)) {
  const absDom = path.join(root, domDir);
  if (!fs.existsSync(absDom)) continue;
  for (const l of fs.readdirSync(absDom, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name)) {
    const m = l.match(/^([A-J])(\d{2})_/);
    if (!m) continue;
    const code = m[1] + m[2];
    if (!codes.includes(code)) continue;
    layers.push({ code, letter: m[1], absDir: path.join(absDom, l) });
  }
}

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

// R-ARCH-05 入口封装：跨层 import 只准经目标层 src/index 门面，禁止直达别层 src 内部模块。
// 豁免：目标层 tests/ 夹具（共享契约测试套件，非生产公开面）；J06 脚本/lib（门禁/生成器共享工具库，非层公开 API）。
// 同层内部 import 不受此约束（层内高内聚）；src/index.* 是唯一公开入口（与层内标准"冻结公开面"一致）。
function encapsulationViolation(file, targetAbs, targetCode, spec, text, idx) {
  const tl = layers.find(l => l.code === targetCode);
  if (!tl) return null;
  const relTarget = path.relative(tl.absDir, targetAbs);
  const segs = relTarget.split(path.sep);
  if (targetCode === 'J06' && segs[0] === '脚本' && segs[1] === 'lib') return null; // 共享工具库豁免
  if (segs[0] !== 'src') return null; // tests 夹具/契约/根入口不在此列
  if (/^index\.(mjs|js|ts|cjs)$/.test(path.basename(targetAbs))) return null; // 正门
  return `${relOf(file)}:${lineOf(text, idx)} (${layerCodeOfPath(file)}) → 跨层须走 ${targetCode} 的 src/index 门面，禁止直达内部 "${spec}"（R-ARCH-05 入口封装）`;
}
// 负例自测：证明封装规则真的会咬人（内部穿透判红、正门与共享库放行）
(function selfTest() {
  const src = path.join(root, 'D_domain/D01_service/src/crud-rules.mjs');
  const internal = path.join(root, 'D_domain/D06_invariant/src/invariant.mjs');
  const index = path.join(root, 'D_domain/D06_invariant/src/index.mjs');
  const lib = path.join(root, 'J_governance/J06_scripts/脚本/lib/layer-meta.mjs');
  const t = 'import x from "y";';
  if (!encapsulationViolation(src, internal, 'D06', '../../D06_invariant/src/invariant.mjs', t, 0)) {
    console.error('✗ 入口封装自测失败：跨层直达 src 内部未被判红（门禁是 no-op）'); process.exit(1);
  }
  if (encapsulationViolation(src, index, 'D06', '../../D06_invariant/src/index.mjs', t, 0)) {
    console.error('✗ 入口封装自测失败：src/index 正门被误判'); process.exit(1);
  }
  if (encapsulationViolation(src, lib, 'J06', '../../J06_scripts/脚本/lib/layer-meta.mjs', t, 0)) {
    console.error('✗ 入口封装自测失败：J06 共享工具库豁免失效'); process.exit(1);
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
          errors.push(`${relOf(file)}:${lineOf(text, idx)} (${code}) → 禁止依赖 ${targetCode}（${spec}）：${letter} 域只允许依赖 ${allowed.join('/')} 域`);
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
console.log(`依赖方向检查通过：扫描 ${fileCount} 个源文件（层目录 ${layers.length} 个），无越权依赖、内核保持纯净、跨层均走 index 门面（入口封装自测通过）。`);
