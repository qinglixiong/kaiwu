#!/usr/bin/env node
// 门禁：依赖方向 + 内核纯性
// 规则：
//   1) 跨域 import 只能朝内：A/B → C → D；E/F/G → D；H 只依赖 H；I/J 开发期可读任意域
//   2) D_domain（内核）：禁止外部包 / node 内置模块 / 常见 IO 与副作用 API
//   3) C_application（内圈编排，除 C05 装配根）：禁止外部包 / node 内置模块
//   4) C05 composition_root：装配根特例，允许认识所有层
//   5) B07_contract：协议与契约，允许被任何域引用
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
    const specifiers = []; // {spec, idx}

    if (['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.vue', '.svelte'].includes(ext)) {
      const pats = [
        /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g,
        /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
        /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
      ];
      for (const re of pats) for (const m of text.matchAll(re)) specifiers.push({ spec: m[1], idx: m.index });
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
        if (targetCode === 'B07') continue; // 协议与契约共享
        if (letter === 'I' || letter === 'J' || code === 'C05') continue;
        const allowed = allowedDomains[letter];
        if (allowed && !allowed.includes(targetCode[0])) {
          errors.push(`${relOf(file)}:${lineOf(text, idx)} (${code}) → 禁止依赖 ${targetCode}（${spec}）：${letter} 域只允许依赖 ${allowed.join('/')} 域`);
        }
      } else if (BARE_FORBIDDEN_SRC(code)) {
        errors.push(`${relOf(file)}:${lineOf(text, idx)} (${code}) → 禁止外部/框架/IO 依赖 "${spec}"${code[0] === 'D' ? '（内核必须纯）' : '（内圈编排不得依赖框架/适配器）'}`);
      }
    }

    if (code[0] === 'D') {
      const lines = text.split('\n');
      lines.forEach((line, i) => {
        if (/^\s*(\/\/|#|\*)/.test(line)) return;
        for (const [re, label] of IO_PATTERNS) {
          if (re.test(line)) errors.push(`${relOf(file)}:${i + 1} (${code}) → 内核疑似副作用/IO：${label}`);
        }
      });
    }
  }
}

if (errors.length) {
  console.error(`依赖方向检查失败（${errors.length} 项）：\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log(`依赖方向检查通过：扫描 ${fileCount} 个源文件（层目录 ${layers.length} 个），无越权依赖、内核保持纯净。`);
