#!/usr/bin/env node
// R-ARCH-16 构建与交付模型门禁：
//   1) 平台依赖锁 platform.lock.json 存在且与 catalog.json / 项目声明一致（调 I04 锁校验 CLI）；
//   2) 裁剪边界：禁止新增整系统/整层 `export *` barrel 重导出（存量登记在 裁剪边界基线.json，只减不增），
//      避免平台代码模块级可达性裁剪被新 barrel 重新拖成全系统携带；
//   3) 浏览器运行时资产种子完整：runtime-assets.mjs 必须显式声明 /framework/a01/standard.mjs、/framework/a08/hydrate.mjs；
//   4) 防回退：平台运行时代码不得新增非字面量动态 import（如 fileURLToPath 拼路径），存量登记在 动态导入基线.json，只减不增。
// 用法：node governance/J03_rules/门禁/检查构建交付模型.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../../../..');
const root = path.resolve(platformRoot, '..');
const errors = [];

// 1) 平台依赖锁
const lockfileCli = path.join(platformRoot, 'delivery/I04_artifact/src/lockfile.mjs');
const res = spawnSync(process.execPath, [lockfileCli, '--check'], { cwd: root, encoding: 'utf8' });
if (res.status !== 0) errors.push(`平台依赖锁校验失败：${(res.stderr || res.stdout || '').trim()}`);

// 2) 裁剪边界：扫描系统门面与层 index 的 export * 重导出，只允许基线内存量
const baselineFile = path.join(here, '裁剪边界基线.json');
const baseline = fs.existsSync(baselineFile) ? JSON.parse(fs.readFileSync(baselineFile, 'utf8')) : null;
if (!baseline || baseline.schema !== 'kaiwu.pruning-barrel-baseline/1') {
  errors.push(`裁剪边界基线缺失或 schema 不符：${path.relative(root, baselineFile)}`);
} else {
  const allowed = new Set([...(baseline.systemFacadeBarrels || []), ...(baseline.layerIndexBarrels || [])]);
  const hits = [];
  const dirs = fs.readdirSync(path.join(platformRoot), { withFileTypes: true }).filter((e) => e.isDirectory());
  for (const d of dirs) {
    const facade = path.join(platformRoot, d.name, 'index.mjs');
    if (fs.existsSync(facade)) collect(facade);
  }
  for (const f of walk(path.join(platformRoot))) {
    const rel = path.relative(root, f).split(path.sep).join('/');
    if (/^platform\/[^/]+\/[^/]+\/src\/index\.mjs$/.test(rel)) collect(f);
  }
  function collect(file) {
    for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
      const line = raw.trim();
      if (line.startsWith('export *')) hits.push(`${path.relative(root, file).split(path.sep).join('/')}: ${line}`);
    }
  }
  const added = hits.filter((h) => !allowed.has(h));
  for (const h of added) {
    errors.push(`新增破坏模块裁剪的 barrel 重导出（R-ARCH-16）：${h}；请改为具名导出/按需子路径，存量基线只减不增`);
  }
  const removed = [...allowed].filter((a) => !hits.includes(a));
  console.log(`裁剪边界：系统门面+层 index 共 ${hits.length} 条 export *（基线 ${allowed.size} 条；新增 ${added.length}；基线可回收 ${removed.length} 条）`);
}

// 3) 浏览器运行时资产种子（不能只靠 JS import 闭包碰运气）
try {
  const { runtimeAssetEntries } = await import(pathToFileURL(path.join(platformRoot, 'host/C05_composition_root/src/app/runtime-assets.mjs')).href);
  const urls = new Set(runtimeAssetEntries(root).map((e) => e.url));
  for (const need of ['/framework/a01/standard.mjs', '/framework/a08/hydrate.mjs']) {
    if (!urls.has(need)) errors.push(`浏览器运行时资产种子缺失 ${need}（检查 host/C05_composition_root/src/app/runtime-assets.mjs）`);
  }
  console.log(`浏览器运行时资产：显式种子 ${urls.size} 项（含 standard.mjs / hydrate.mjs）`);
} catch (e) {
  errors.push(`浏览器运行时资产种子读取失败：${e.message}`);
}

// 4) 平台运行时代码非字面量动态 import 防回退（存量基线只减不增）
const dynBaselineFile = path.join(here, '动态导入基线.json');
const dynBaseline = fs.existsSync(dynBaselineFile) ? JSON.parse(fs.readFileSync(dynBaselineFile, 'utf8')) : null;
if (!dynBaseline || dynBaseline.schema !== 'kaiwu.dynamic-import-baseline/1') {
  errors.push(`动态导入基线缺失或 schema 不符：${path.relative(root, dynBaselineFile)}`);
} else {
  const catalog = JSON.parse(fs.readFileSync(path.join(platformRoot, 'governance/J02_docs/software-catalog/catalog.json'), 'utf8'));
  const devTooling = new Set(['delivery', 'quality', 'governance', 'developer-portal']);
  const runtimeSystems = (catalog.entities || [])
    .filter((e) => e.kind === 'System' && !devTooling.has(e.metadata.name))
    .map((e) => e.metadata.name);
  const allowed = new Map((dynBaseline.files || []).map((row) => [row.file, row]));
  const hits = [];
  for (const sys of runtimeSystems) {
    const sysDir = path.join(platformRoot, sys);
    if (!fs.existsSync(sysDir)) continue;
    for (const file of walk(sysDir)) {
      if (!/\.(mjs|js|cjs)$/.test(file)) continue;
      const rel = path.relative(root, file).split(path.sep).join('/');
      if (rel.split('/').some((part) => ['tests', 'docs', 'data', 'node_modules', 'out', 'dist', 'absorbed', 'evidence'].includes(part))) continue;
      if (rel.endsWith('.test.mjs')) continue;
      const found = countNonLiteralDynamicImports(fs.readFileSync(file, 'utf8'));
      if (found.length) hits.push({ file: rel, sites: found });
    }
  }
  let added = 0;
  for (const hit of hits) {
    const cap = allowed.get(hit.file);
    if (!cap) {
      added += hit.sites.length;
      for (const site of hit.sites) errors.push(`新增非字面量动态 import（R-ARCH-16）：${hit.file}:${site.line} —— 裁剪无法追踪；请改静态 import 或登记到 runtime-assets.mjs 运行时资产清单`);
    } else if (hit.sites.length > cap.max) {
      added += hit.sites.length - cap.max;
      errors.push(`非字面量动态 import 超出基线（R-ARCH-16）：${hit.file} 现有 ${hit.sites.length} 处 > 基线 ${cap.max} 处`);
    }
  }
  const hitFiles = new Set(hits.map((h) => h.file));
  const removable = (dynBaseline.files || []).filter((row) => !hitFiles.has(row.file)).length;
  console.log(`动态 import 门禁：扫描 ${runtimeSystems.length} 个运行时系统，非字面量动态 import ${hits.reduce((n, h) => n + h.sites.length, 0)} 处（基线文件 ${allowed.size} 个；新增 ${added}；基线可回收 ${removable}）`);
}

// 剥离注释与模板字符串后统计非字面量 import(...)（'...' / "..." 字面量视为可由闭包追踪）
function countNonLiteralDynamicImports(source) {
  const code = stripCommentsAndTemplates(source);
  const out = [];
  const re = /\bimport\s*\(/g;
  let m;
  while ((m = re.exec(code))) {
    const rest = code.slice(re.lastIndex);
    const literal = /^\s*(['"])(?:\\.|(?!\1)[^\n])*\1\s*(?:[,)])/.test(rest);
    if (!literal) out.push({ line: code.slice(0, m.index).split('\n').length });
  }
  return out;
}

function stripCommentsAndTemplates(source) {
  let out = '';
  let quote = null;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      out += c;
      if (c === '\\') { out += source[i + 1] ?? ''; i++; }
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '/' && source[i + 1] === '/') { while (i < source.length && source[i] !== '\n') i++; out += '\n'; continue; }
    if (c === '/' && source[i + 1] === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) { if (source[i] === '\n') out += '\n'; i++; }
      i++;
      continue;
    }
    if (c === '\'' || c === '"') { quote = c; out += c; continue; }
    if (c === '`') {
      const startLine = out.split('\n').length;
      i++;
      while (i < source.length) {
        if (source[i] === '\\') { i += 2; continue; }
        if (source[i] === '`') break;
        i++;
      }
      out += '``';
      const endLine = out.split('\n').length;
      for (let l = startLine; l < endLine; l++) out += '\n';
      continue;
    }
    out += c;
  }
  return out;
}

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'out', 'data'].includes(e.name)) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(abs);
    else if (e.isFile()) yield abs;
  }
}

if (errors.length) {
  console.error('✗ 构建与交付模型门禁未通过：');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log('构建与交付模型门禁通过：平台依赖锁与源码内容摘要一致；运行时资产种子齐备；无新增破坏裁剪的 export * barrel 或非字面量动态 import。');
