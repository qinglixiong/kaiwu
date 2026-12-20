#!/usr/bin/env node
/**
 * I01 构建层唯一编排入口。
 *   node build-all.mjs              重建全部产物（按 dependsOn 拓扑序）
 *   node build-all.mjs --check      只比对，不一致退出 1
 *   node build-all.mjs --only icons 只跑一个包（含它依赖的那些）
 *   node build-all.mjs --graph      打印依赖图
 *
 * 约定：本文件不认识任何具体产物名。新增产物 = 在 generators/ 下建一个包，
 * 里面放 build.mjs / config.json / README.md；编排与门禁都不用改。
 */
import fs from 'node:fs';
import path from 'node:path';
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

/* --only 时只跑它自己（依赖由 --check 全量兜底；要连带依赖就跑不带 --only） */
const runList = only ? order.filter((n) => n === only) : order;
let bad = 0;
for (const name of runList) {
  const { dir, cfg } = packs.get(name);
  const argv = [path.join(dir, 'build.mjs')];
  if (checkOnly) argv.push('--check');
  const r = spawnSync(process.execPath, argv, { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) {
    bad++;
    console.error(`✗ ${name}（${(cfg.outputs || []).join(', ')}）失败`);
  }
}
if (bad) {
  console.error(`\nI01 编排：${bad}/${runList.length} 个包未通过`);
  process.exit(1);
}
console.log(`\nI01 编排：${runList.length} 个包${checkOnly ? '比对' : '重建'}完成${order.length > runList.length ? `（依赖序：${order.join(' → ')}）` : ''}`);
