#!/usr/bin/env node
// R-GOV-03 生成器包登记：I01 的每个产物都必须是一个自洽的包（三件套齐全），
// 并且被统一入口的编排器发现——否则"产物与源一致"没人验，产物会悄悄过期。
// 结构口径见 J02_docs/层内结构/I01_构建与打包层层内结构标准.md。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../../..'); // platform/
const genDir = path.join(root, 'delivery/I01_build/generators');
const entry = fs.readFileSync(path.join(root, 'quality/J06_scripts/脚本/检查全部.mjs'), 'utf8');
const retiredFile = path.join(here, '基线/退役产物登记.json');
const retired = new Map();
if (fs.existsSync(retiredFile)) {
  const data = JSON.parse(fs.readFileSync(retiredFile, 'utf8'));
  for (const e of data.entries ?? []) {
    if (e.path && e.reason && e.retire) retired.set(e.path, e);
  }
}
const errors = [];
const retiredHits = [];

if (!entry.includes('I01_build/build-all.mjs')) errors.push('统一入口没有登记编排器 build-all.mjs：生成器存在但没人按依赖序跑');
if (!fs.existsSync(genDir)) {
  console.error('✗ 构建脚本登记 未通过：缺 I01_build/generators/（应是一个产物一个包）');
  process.exit(1);
}

const names = fs.readdirSync(genDir).filter((n) => fs.statSync(path.join(genDir, n)).isDirectory());
if (!names.length) errors.push('generators/ 下没有任何生成器包：构建层被清空了');

const graph = new Map();
for (const name of names) {
  const dir = path.join(genDir, name);
  for (const f of ['build.mjs', 'config.json', 'README.md']) {
    if (!fs.existsSync(path.join(dir, f))) errors.push(`${name}：缺 ${f}（三件套：build.mjs / config.json / README.md）`);
  }
  if (!fs.existsSync(path.join(dir, 'config.json'))) continue;
  let cfg;
  try {
    cfg = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  } catch (e) {
    errors.push(`${name}：config.json 不是合法 JSON —— ${e.message}`);
    continue;
  }
  if (cfg.name !== name) errors.push(`${name}：config.name 必须等于目录名（现为 ${cfg.name}）`);
  for (const k of ['inputs', 'outputs']) {
    if (!Array.isArray(cfg[k]) || !cfg[k].length) errors.push(`${name}：config.${k} 必须是非空数组（不声明就没法判断产物归属）`);
    else for (const p of cfg[k]) {
      if (fs.existsSync(path.join(root, p))) continue;
      const rec = k === 'outputs' ? retired.get(p) : null;
      if (rec) retiredHits.push(`${name}: ${p}（${rec.reason}；退役条件：${rec.retire}）`);
      else errors.push(`${name}：config.${k} 指向不存在的路径 ${p}`);
    }
  }
  if (!cfg.gate) errors.push(`${name}：缺 config.gate（建了产物没人看守，比不建更糟）`);
  else if (!fs.existsSync(path.join(root, cfg.gate))) errors.push(`${name}：config.gate 指向的门禁不存在 ${cfg.gate}`);
  graph.set(name, Array.isArray(cfg.dependsOn) ? cfg.dependsOn : []);
  if (fs.existsSync(path.join(dir, 'build.mjs')) && !/--check/.test(fs.readFileSync(path.join(dir, 'build.mjs'), 'utf8'))) {
    errors.push(`${name}：build.mjs 不支持 --check：产物无法比对，过期不会被发现`);
  }
}

/* 依赖必须指向存在的包，且不能成环 */
for (const [name, deps] of graph) {
  for (const d of deps) if (!graph.has(d)) errors.push(`${name}：dependsOn 指向不存在的包 ${d}`);
}
const seen = new Map();
const walk = (n, trail) => {
  const st = seen.get(n) || 0;
  if (st === 2) return;
  if (st === 1) { errors.push(`依赖成环：${trail.concat(n).join(' → ')}`); return; }
  seen.set(n, 1);
  for (const d of graph.get(n) || []) if (graph.has(d)) walk(d, trail.concat(n));
  seen.set(n, 2);
};
for (const n of graph.keys()) walk(n, []);

if (errors.length) {
  console.error('✗ 构建脚本登记 未通过：');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
for (const h of retiredHits) console.log(`  · 已登记退役产物：${h}`);
console.log(`构建脚本登记：${names.length} 个生成器包三件套齐全、依赖无环、门禁在位、由 build-all.mjs 统一编排（退役产物 ${retiredHits.length} 项见 基线/退役产物登记.json）`);
