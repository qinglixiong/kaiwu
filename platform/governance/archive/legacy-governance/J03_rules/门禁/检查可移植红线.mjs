#!/usr/bin/env node
// R-PORT-01 开发期可移植静态门禁（基线只减不增）
// 口径正本：platform/contracts/D08_port/contracts/runtime-portability.md
// 扫描范围（形态分轨，派生自 准入定义.json）：
//   旧形态（project.json）：server.mjs、shared/**、modules/**；排除 tests/docs/assets/data/out/node_modules
//   新形态（package.json + frontend/backend/contracts，无 project.json）：frontend/**、backend/** 源码与登记入口文件；
//     排除 build.mjs 生成的 dist/** 与 data/generated 分区；契约声明集由 检查准入定义.mjs 守门
// 规则：
//   R01 业务层直引 node 内置/平台模块（fs/path/child_process/net/worker_threads/http/https/os/stream/crypto/buffer/sqlite）
//   R02 业务层直读 process.env
//   R03 本地盘/同步重 IO（readFile/writeFile/readdir/exists/execSync/spawnSync 等）
//   R04 隐式定时器/后台线程（setTimeout/setInterval/setImmediate/Worker/worker_threads）
//   R05 直碰传输层（req.socket、res.end/write/writeHead）
//   R06 模块顶层可变状态（let/var；状态型命名的新 Map/Set/WeakMap/WeakSet）
//   R07 原生依赖（binding.gyp / .node / package.json 常见原生包）
//   R08 平台全局 API（Buffer / TextEncoder / TextDecoder）
// 用法：
//   node governance/J03_rules/门禁/检查可移植红线.mjs                默认检查，新增违规 exit 1
//   node governance/J03_rules/门禁/检查可移植红线.mjs --self-test    正/负例自测
//   node governance/J03_rules/门禁/检查可移植红线.mjs --write-baseline  重写基线（人工审阅；不接入统一入口）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectForm, projectDirs, newFormSourceFiles, loadAdmissionDef } from './lib/项目形态.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../../../..');
const repoRootDefault = path.dirname(platformRoot);
const baselineDefault = path.join(here, '可移植红线基线.json');

export const RULES = {
  R01: '业务层直引 node 内置/平台模块',
  R02: '业务层直读 process.env',
  R03: '本地盘/同步重 IO',
  R04: '隐式定时器/后台线程',
  R05: '直碰传输层 req.socket / res.end|write|writeHead',
  R06: '模块顶层可变状态',
  R07: '原生依赖（binding.gyp/.node/原生包）',
  R08: '平台全局 API（Buffer/TextEncoder/TextDecoder）',
};

const STATE_NAME = /(session|store|cache|lock|queue|counter|token|captcha|job|task|state|progress|idempoten|registry|connection|clients?)/i;
const NATIVE_PKGS = new Set(['better-sqlite3', 'sqlite3', 'bcrypt', 'argon2', 'sharp', 'canvas', 'node-gyp', 'prebuild-install', 'node-gyp-build']);
const SKIP_DIRS = new Set(['node_modules', '.git', 'out', 'data', 'docs', 'tests', 'assets']);

/** 单行规则（返回布尔；已去注释行）。 */
const LINE_RULES = {
  R01: (line) => /(?:from\s*|import\s*\(|require\s*\()\s*['"](node:)?(fs|path|child_process|net|worker_threads|http|https|os|stream|crypto|buffer|sqlite8?)(?:\/[^'"]*)?['"]/.test(line),
  R02: (line) => /\bprocess\.env\b/.test(line),
  R03: (line) => /\b(?:readFileSync|readFile|writeFileSync|writeFile|appendFileSync|appendFile|readdirSync|readdir|existsSync|createReadStream|createWriteStream|mkdirSync|mkdtempSync|unlinkSync|rmSync|execSync|spawnSync)\s*\(/.test(line),
  R04: (line) => /\b(?:setTimeout|setInterval|setImmediate)\s*\(|\bnew\s+Worker\s*\(|\bworker_threads\b/.test(line),
  R05: (line) => /\b(?:req|request)\.socket\b|\b(?:res|response)\.(?:end|write|writeHead)\s*\(/.test(line),
  R06: (line) => {
    if (/^(?:export\s+)?(?:let|var)\s+[A-Za-z_$]/.test(line)) return true;
    const m = line.match(/^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*new\s+(?:Map|Set|WeakMap|WeakSet)\s*\(/);
    return !!m && STATE_NAME.test(m[1]);
  },
  R08: (line) => /\bBuffer\.|\bnew\s+TextEncoder\b|\bnew\s+TextDecoder\b/.test(line),
};

const isComment = (line) => /^\s*(\/\/|\*|\/\*)/.test(line);

/** 纯函数：扫描单份源码文本，返回命中行。 */
export function scanSource(text, file = '<memory>') {
  const hits = [];
  const lines = String(text).split('\n');
  lines.forEach((line, i) => {
    if (isComment(line)) return;
    for (const [rule, fn] of Object.entries(LINE_RULES)) {
      if (fn(line)) hits.push({ rule, file, line: i + 1, text: line.trim().slice(0, 120) });
    }
  });
  return hits;
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs, out);
    else if (/\.(mjs|js|cjs)$/.test(e.name)) out.push(abs);
  }
  return out;
}

/** 枚举项目业务源码（形态分轨：旧形态维持契约 §4.6 原口径，新形态以 准入定义.json 派生判定）。 */
export function listBusinessFiles(repoRoot, def = loadAdmissionDef()) {
  const files = [];
  for (const base of projectDirs(repoRoot)) {
    const form = projectForm(base, def);
    if (form === 'new') {
      files.push(...newFormSourceFiles(base, def));
      // 登记入口中的 server.mjs 是自包含运行入口；build.mjs/check.mjs 是开发期构建/检查工具，不属业务源码
      const server = path.join(base, 'server.mjs');
      if (fs.existsSync(server)) files.push(server);
      continue;
    }
    const server = path.join(base, 'server.mjs');
    if (fs.existsSync(server)) files.push(server);
    for (const sub of ['shared', 'modules']) {
      const dir = path.join(base, sub);
      if (fs.existsSync(dir)) walk(dir, files);
    }
  }
  return files.sort();
}

/** 原生依赖/二进制检查（R07）。 */
export function scanNativeDeps(repoRoot) {
  const hits = [];
  const projectsDir = path.join(repoRoot, 'projects');
  if (!fs.existsSync(projectsDir)) return hits;
  const walkMeta = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === '.git') continue;
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) walkMeta(abs);
      else if (e.name === 'binding.gyp' || e.name.endsWith('.node')) {
        hits.push({ rule: 'R07', file: path.relative(repoRoot, abs), line: 1, text: e.name });
      }
    }
  };
  for (const d of fs.readdirSync(projectsDir, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const base = path.join(projectsDir, d.name);
    walkMeta(base);
    const pkgFile = path.join(base, 'package.json');
    if (!fs.existsSync(pkgFile)) continue;
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
      const deps = Object.keys({ ...(pkg.dependencies || {}), ...(pkg.optionalDependencies || {}) });
      for (const dep of deps) {
        if (NATIVE_PKGS.has(dep)) hits.push({ rule: 'R07', file: path.relative(repoRoot, pkgFile), line: 1, text: `dependency: ${dep}` });
      }
    } catch {
      hits.push({ rule: 'R07', file: path.relative(repoRoot, pkgFile), line: 1, text: 'package.json 解析失败（无法确认原生依赖）' });
    }
  }
  return hits;
}

/** 全量扫描：返回 hits 与按 规则|文件 聚合的计数。 */
export function scanRepo(repoRoot, def = loadAdmissionDef()) {
  const files = listBusinessFiles(repoRoot, def);
  const hits = [];
  for (const abs of files) {
    const file = path.relative(repoRoot, abs).split(path.sep).join('/');
    hits.push(...scanSource(fs.readFileSync(abs, 'utf8'), file));
  }
  hits.push(...scanNativeDeps(repoRoot));
  const counts = {};
  for (const h of hits) {
    const key = `${h.rule}|${h.file}`;
    counts[key] = (counts[key] || 0) + 1;
  }
  return { files, hits, counts };
}

/** 基线比较（只减不增）。返回 errors/improved/unchanged。 */
export function compareBaseline(current, baselineEntries) {
  const errors = [];
  const improved = [];
  let unchanged = 0;
  for (const [key, count] of Object.entries(current)) {
    const allowed = baselineEntries[key] ?? 0;
    if (count > allowed) {
      const [rule, ...rest] = key.split('|');
      errors.push(`${rule}（${RULES[rule] || '未知规则'}）${rest.join('|')}：现有 ${count} 处 > 基线 ${allowed} 处（新增违规 ${count - allowed} 处）`);
    } else if (count < allowed) {
      improved.push(`${key}: ${allowed} → ${count}`);
    } else unchanged += 1;
  }
  for (const key of Object.keys(baselineEntries)) {
    if (!Object.prototype.hasOwnProperty.call(current, key)) improved.push(`${key}: ${baselineEntries[key]} → 0`);
  }
  return { errors, improved, unchanged };
}

export function loadBaseline(file) {
  if (!fs.existsSync(file)) return { error: `缺基线文件：${path.relative(repoRootDefault, file)}（先人工审阅后 --write-baseline）` };
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (data.schema !== 'kaiwu.portability-baseline/1' || !data.entries || typeof data.entries !== 'object') {
      return { error: '基线 schema/entries 非法（应为 kaiwu.portability-baseline/1）' };
    }
    return { entries: data.entries };
  } catch (e) {
    return { error: `基线 JSON 解析失败：${e.message}` };
  }
}

export function writeBaseline(file, counts) {
  const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  const data = {
    schema: 'kaiwu.portability-baseline/1',
    note: 'S71B 开发期可移植静态门禁存量基线（只减不增）。新增文件/新增违规不得写入基线绕过；调整需人工审阅。基线口径见 contracts/D08_port/contracts/runtime-portability.md §4.6。',
    rules: RULES,
    entries: sorted,
  };
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  return Object.keys(sorted).length;
}

function selfTest() {
  const cases = [];
  const push = (name, ok) => cases.push({ name, ok });
  const rulesOf = (src) => new Set(scanSource(src).map((h) => h.rule));

  push('干净源码零命中', scanSource("export function run(ctx) { return ctx.ports.store.list(); }").length === 0);
  push('node 内置导入应命中 R01', rulesOf("import { readFile } from 'node:fs/promises';").has('R01'));
  push('裸 fs require 应命中 R01', rulesOf("const fs = require('fs');").has('R01'));
  push('process.env 应命中 R02', rulesOf('const x = process.env.PORT;').has('R02'));
  push('本地盘读写应命中 R03', rulesOf("fs.readFileSync('/tmp/x');").has('R03'));
  push('setInterval/Worker 应命中 R04', rulesOf('setInterval(() => {}, 10); new Worker(x);').has('R04'));
  push('req.socket/res.end 应命中 R05', rulesOf('req.socket.destroy(); res.end(ok);').has('R05'));
  push('顶层 let 与状态型 Map 应命中 R06', rulesOf('let sessions = {};\nconst cache = new Map();').has('R06'));
  push('静态常量 Map 不算状态（不误报 R06）', scanSource('const palette = new Map();').length === 0);
  push('Buffer/TextEncoder 应命中 R08', rulesOf('Buffer.from(x); new TextEncoder();').has('R08'));
  push('注释行不误报', scanSource("// import fs from 'node:fs';\n/* process.env */").length === 0);

  const cur = { 'R02|projects/a/server.mjs': 2, 'R01|projects/a/shared/x.mjs': 1 };
  const same = compareBaseline(cur, { ...cur });
  push('与基线持平应通过', same.errors.length === 0 && same.unchanged === 2);
  const more = compareBaseline(cur, { 'R02|projects/a/server.mjs': 1, 'R01|projects/a/shared/x.mjs': 1 });
  push('某文件计数高于基线应报错', more.errors.some((e) => e.includes('R02') && e.includes('新增违规 1 处')));
  const added = compareBaseline({ ...cur, 'R03|projects/a/shared/new.mjs': 1 }, cur);
  push('新文件新增违规应报错', added.errors.some((e) => e.includes('R03') && e.includes('新增违规 1 处')));
  const less = compareBaseline({ 'R02|projects/a/server.mjs': 1, 'R01|projects/a/shared/x.mjs': 1 }, { ...cur, 'R08|projects/b/server.mjs': 3 });
  push('下降/清零只提示不报错', less.errors.length === 0 && less.improved.length === 2);

  let ok = true;
  for (const c of cases) {
    if (!c.ok) ok = false;
    console.log(`${c.ok ? '✓' : '✗'} ${c.name}`);
  }
  if (!ok) {
    console.error(`✗ 可移植红线门禁自测未通过（${cases.length} 例）`);
    process.exit(1);
  }
  console.log(`可移植红线门禁自测通过：${cases.length} 例`);
}

function main() {
  if (process.argv.includes('--self-test')) {
    selfTest();
    return;
  }
  const rootArgIndex = process.argv.indexOf('--root');
  const repoRoot = rootArgIndex > -1 ? path.resolve(process.argv[rootArgIndex + 1]) : repoRootDefault;
  const baselineFile = process.argv.includes('--write-baseline')
    ? path.join(repoRoot, 'platform/governance/J03_rules/门禁/可移植红线基线.json')
    : baselineDefault;
  const { files, hits, counts } = scanRepo(repoRoot);

  if (process.argv.includes('--write-baseline')) {
    const n = writeBaseline(baselineFile, counts);
    console.log(`可移植红线基线已写入：${n} 条（${files.length} 个业务文件、${hits.length} 处存量违规）`);
    return;
  }

  const { entries, error } = loadBaseline(baselineFile);
  if (error) {
    console.error(`✗ 可移植红线检查未通过：${error}`);
    process.exit(1);
  }
  const { errors, improved, unchanged } = compareBaseline(counts, entries);
  if (errors.length) {
    console.error(`✗ 可移植红线检查未通过（${errors.length} 项新增违规）：`);
    for (const e of errors.slice(0, 60)) console.error(' - ' + e);
    const detailed = hits.filter((h) => {
      const key = `${h.rule}|${h.file}`;
      return counts[key] > (entries[key] ?? 0);
    });
    for (const h of detailed.slice(0, 30)) console.error(`   ${h.file}:${h.line} [${h.rule}] ${h.text}`);
    console.error('  口径：platform/contracts/D08_port/contracts/runtime-portability.md');
    process.exit(1);
  }
  const totalBaseline = Object.values(entries).reduce((a, b) => a + b, 0);
  const totalCurrent = Object.values(counts).reduce((a, b) => a + b, 0);
  console.log(`可移植红线检查通过：扫描 ${files.length} 个业务文件，存量违规 ${totalCurrent}/${totalBaseline} 处（无新增，${unchanged} 条持平），可收紧 ${improved.length} 条`);
  if (improved.length) console.error(`  · 可收紧基线：${improved.slice(0, 12).join('；')}${improved.length > 12 ? ' …' : ''}`);
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) main();
