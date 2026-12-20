#!/usr/bin/env node
/**
 * I01 构建层唯一编排入口。
 *   node build-all.mjs              重建全部产物（按 dependsOn 拓扑序；输入未变的包跳过＝增量缓存）
 *   node build-all.mjs --check      只比对，不一致退出 1（不走缓存，永远真比对）
 *   node build-all.mjs --only icons 只跑一个包（含它依赖的那些）
 *   node build-all.mjs --graph      打印依赖图
 *   node build-all.mjs --no-cache   强制全量重建（忽略缓存）
 *
 * 增量缓存（行业增量构建做法，Turborepo/Bazel 同思路的内容哈希）：
 *   键＝config.json＋build.mjs＋本编排文件＋各 inputs 目录内容哈希＋上游依赖包的键；
 *   命中且 outputs 目录内容哈希与记录一致才跳过；缓存存仓库 .local/build-cache.json（不入库）。
 *   输出被手改/删除 → 哈希不符 → 自动重建，不会拿旧产物冒充。
 *
 * 约定：本文件不认识任何具体产物名。新增产物 = 在 generators/ 下建一个包，
 * 里面放 build.mjs / config.json / README.md；编排与门禁都不用改。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..'); // skeleton/
const genDir = path.join(here, 'generators');
const args = process.argv.slice(2);
const checkOnly = args.includes('--check');
const onlyIdx = args.indexOf('--only');
const only = onlyIdx > -1 ? args[onlyIdx + 1] : null;

if (!fs.existsSync(genDir)) {
  console.error('✗ 找不到 generators/：I01 必须用"一个产物一个包"的形态');
  process.exit(2);
}

const packs = new Map();
for (const name of fs.readdirSync(genDir).sort()) {
  const dir = path.join(genDir, name);
  if (!fs.statSync(dir).isDirectory()) continue;
  const cfgFile = path.join(dir, 'config.json');
  if (!fs.existsSync(cfgFile)) {
    console.error(`✗ ${name}：缺 config.json（三件套：build.mjs / config.json / README.md）`);
    process.exit(2);
  }
  let cfg;
  try {
    cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
  } catch (e) {
    console.error(`✗ ${name}：config.json 不是合法 JSON —— ${e.message}`);
    process.exit(2);
  }
  if (cfg.name !== name) console.error(`! ${name}：config.name 应等于目录名（现为 ${cfg.name}）`);
  packs.set(name, { dir, cfg });
}

/* 拓扑排序：依赖先跑；有环直接报错，不猜顺序 */
const order = [];
const state = new Map(); // 0 未访问 / 1 在栈 / 2 完成
function visit(name, trail) {
  const st = state.get(name) || 0;
  if (st === 2) return;
  if (st === 1) {
    console.error(`✗ 依赖成环：${trail.concat(name).join(' → ')}`);
    process.exit(2);
  }
  state.set(name, 1);
  const cfg = packs.get(name).cfg;
  for (const dep of cfg.dependsOn || []) {
    if (!packs.has(dep)) {
      console.error(`✗ ${name}：dependsOn 指向不存在的包 ${dep}`);
      process.exit(2);
    }
    visit(dep, trail.concat(name));
  }
  state.set(name, 2);
  order.push(name);
}

const want = only ? [only] : [...packs.keys()];
if (only && !packs.has(only)) {
  console.error(`✗ 没有这个包：${only}（现有：${[...packs.keys()].join(', ')}）`);
  process.exit(2);
}
for (const name of packs.keys()) visit(name, []);

if (args.includes('--graph')) {
  for (const name of order) {
    const dep = packs.get(name).cfg.dependsOn || [];
    console.log(`${name}${dep.length ? ' ← ' + dep.join(', ') : ''}`);
  }
  process.exit(0);
}

/* ---- 增量缓存：内容哈希键 + 输出哈希校验 ---- */
const repoRoot = path.resolve(root, '..');
const cacheFile = path.join(repoRoot, '.local', 'build-cache.json');
const noCache = args.includes('--no-cache');
let cache = {};
if (!checkOnly && !noCache) {
  try { cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); } catch { cache = {}; }
}
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
function hashDir(dir, skipDirs = []) {
  if (!fs.existsSync(dir)) return 'missing';
  // 输入既可以是目录，也可以是单个文件（如层表、通用范式），按相对路径＋内容入哈希
  if (fs.statSync(dir).isFile()) {
    const hf = crypto.createHash('sha256');
    hf.update(path.relative(root, dir) + '\0');
    hf.update(fs.readFileSync(dir));
    return hf.digest('hex').slice(0, 16);
  }
  const h = crypto.createHash('sha256');
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(d, e.name);
      if (skipDirs.some((s) => p === s || p.startsWith(s + path.sep))) continue;
      if (e.isDirectory()) walk(p);
      else h.update(p.slice(root.length) + '\0' + fs.readFileSync(p));
    }
  };
  walk(dir);
  return h.digest('hex').slice(0, 16);
}
const selfHash = sha(fs.readFileSync(fileURLToPath(import.meta.url)));
const keys = new Map();
function keyOf(name) {
  if (keys.has(name)) return keys.get(name);
  const { dir, cfg } = packs.get(name);
  const outDirs = (cfg.outputs || []).map((o) => path.join(root, o));
  const parts = [selfHash, sha(fs.readFileSync(path.join(dir, 'config.json'))), sha(fs.readFileSync(path.join(dir, 'build.mjs')))];
  for (const dep of cfg.dependsOn || []) parts.push(keyOf(dep));
  for (const inp of cfg.inputs || []) parts.push(hashDir(path.join(root, inp), outDirs));
  const k = sha(parts.join('|'));
  keys.set(name, k);
  return k;
}
function outputsHash(name) {
  const { cfg } = packs.get(name);
  return sha((cfg.outputs || []).map((o) => hashDir(path.join(root, o))).join('|'));
}

/* --only 时只跑它自己（依赖由 --check 全量兜底；要连带依赖就跑不带 --only） */
const runList = only ? order.filter((n) => n === only) : order;
let bad = 0;
let skipped = 0;
for (const name of runList) {
  const { dir, cfg } = packs.get(name);
  if (!checkOnly && !noCache) {
    const k = keyOf(name);
    const rec = cache[name];
    if (rec && rec.key === k && (cfg.outputs || []).every((o) => fs.existsSync(path.join(root, o))) && rec.out === outputsHash(name)) {
      skipped++;
      console.log(`· ${name}：输入与输出均未变，跳过（缓存命中）`);
      continue;
    }
  }
  const argv = [path.join(dir, 'build.mjs')];
  if (checkOnly) argv.push('--check');
  const r = spawnSync(process.execPath, argv, { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) {
    bad++;
    console.error(`✗ ${name}（${(cfg.outputs || []).join(', ')}）失败`);
  } else if (!checkOnly) {
    cache[name] = { key: keyOf(name), out: outputsHash(name) };
  }
}
if (!checkOnly && !noCache) {
  fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
  fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 2) + '\n');
}
if (bad) {
  console.error(`\nI01 编排：${bad}/${runList.length} 个包未通过`);
  process.exit(1);
}
console.log(`\nI01 编排：${runList.length - skipped}/${runList.length} 个包${checkOnly ? '比对' : '重建'}完成${skipped ? `（${skipped} 个缓存命中跳过）` : ''}${order.length > runList.length ? `（依赖序：${order.join(' → ')}）` : ''}`);
