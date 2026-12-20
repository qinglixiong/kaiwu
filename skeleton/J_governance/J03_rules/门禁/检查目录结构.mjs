#!/usr/bin/env node
// 门禁：目录结构（顶层只能 10 域；层目录必须已登记层表、层码前缀与域字母匹配、带 README）
// 用法：node J_governance/J03_rules/门禁/检查目录结构.mjs [--template]
//   --template：骨架母版模式，要求 10 域 83 层全部存在
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const std = fs.readFileSync(path.join(root, 'J_governance/J02_docs/分层标准.md'), 'utf8');
const codes = [...std.matchAll(/^\| ([A-J]\d{2}) \|/gm)].map(m => m[1]);
if (codes.length !== 83) {
  console.error(`层表解析到 ${codes.length} 行，期望 83；检查 J_governance/J02_docs/分层标准.md §三`);
  process.exit(2);
}
const domDirs = { A:'A_client', B:'B_edge', C:'C_application', D:'D_domain', E:'E_data', F:'F_infrastructure', G:'G_ai', H:'H_cross_cutting', I:'I_delivery', J:'J_governance' };
const dirToLetter = Object.fromEntries(Object.entries(domDirs).map(([k, v]) => [v, k]));
const template = process.argv.includes('--template');
const errors = [];

const topDirs = fs.readdirSync(root, { withFileTypes: true })
  .filter(e => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules')
  .map(e => e.name);
for (const d of topDirs) {
  if (!dirToLetter[d]) errors.push(`顶层目录未登记：${d}/（顶层只允许 10 个域目录：${Object.values(domDirs).join('、')}）`);
}

const present = new Set();
for (const [letter, domDir] of Object.entries(domDirs)) {
  const absDom = path.join(root, domDir);
  if (!fs.existsSync(absDom)) continue;
  const layers = fs.readdirSync(absDom, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name);
  for (const l of layers) {
    const m = l.match(/^([A-J])(\d{2})_([a-z0-9_]+)$/);
    if (!m) { errors.push(`${domDir}/${l}/ 不符合层目录命名（应为 层码_英文原词，如 ${letter}01_xxx）`); continue; }
    if (m[1] !== letter) { errors.push(`${domDir}/${l}/ 层码字母 ${m[1]} 与所在域字母 ${letter} 不一致`); continue; }
    const code = m[1] + m[2];
    if (!codes.includes(code)) { errors.push(`${domDir}/${l}/ 层码 ${code} 未登记进层表（分层标准.md §三）`); continue; }
    present.add(code);
    if (!fs.existsSync(path.join(absDom, l, 'README.md'))) errors.push(`${domDir}/${l}/ 缺少 README.md（运行生成层卡.mjs 生成）`);
  }
  if (template) {
    const need = codes.filter(c => c[0] === letter);
    const missing = need.filter(c => !present.has(c));
    if (missing.length) errors.push(`${domDir}/ 缺少层目录：${missing.join('、')}`);
  }
}

if (errors.length) {
  console.error(`目录结构检查失败（${errors.length} 项）：\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log(`目录结构检查通过：10 域，已登记层目录 ${present.size}/83${template ? '（模板母版模式：83/83）' : ''}。`);
