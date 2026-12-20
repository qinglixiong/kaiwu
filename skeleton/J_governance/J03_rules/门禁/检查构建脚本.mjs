#!/usr/bin/env node
// R-GOV-03 构建脚本登记：I01 每个生成器都必须登记进统一入口并支持 --check，
// 否则"产物与源一致"就没人验——生成器写了、产物却可能过期。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const buildDir = path.join(root, 'I_delivery/I01_build');
const entry = fs.readFileSync(path.join(root, 'J_governance/J06_scripts/脚本/检查全部.mjs'), 'utf8');
const errors = [];

const scripts = fs.readdirSync(buildDir).filter((n) => /^build-.*\.mjs$/.test(n));
let ok = 0;
for (const f of scripts) {
  const src = fs.readFileSync(path.join(buildDir, f), 'utf8');
  if (!/--check/.test(src)) errors.push(`${f} 不支持 --check：产物无法比对，过期不会被发现`);
  if (!entry.includes(f)) errors.push(`${f} 未登记进统一入口：生成器存在但产物无人验`);
  if (/--check/.test(src) && entry.includes(f)) ok++;
}
if (!scripts.length) errors.push('I01 没有任何 build-*.mjs？构建层被清空了');

if (errors.length) {
  console.error('✗ 构建脚本登记 未通过：');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log(`构建脚本登记：${ok}/${scripts.length} 个生成器均已登记且支持 --check`);
