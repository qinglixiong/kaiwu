#!/usr/bin/env node
// 门禁：目录结构（R-DIR-01）：platform/ 顶层按 System 组织（15 个），System 内按 catalog 归位 Component（83 层），
// 层目录必须已登记层表、层码前缀与层码一致、带 README；不允许未登记目录。
// 用法：node governance/J03_rules/门禁/检查目录结构.mjs [--template]
//   --template：母版模式，要求 83 层全部存在
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..'); // platform/
const std = fs.readFileSync(path.join(root, 'governance/J02_docs/分层标准.md'), 'utf8');
const codes = [...std.matchAll(/^\| ([A-J]\d{2}) \|/gm)].map(m => m[1]);
if (codes.length !== 83) {
  console.error(`层表解析到 ${codes.length} 行，期望 83；检查 governance/J02_docs/分层标准.md §三`);
  process.exit(2);
}
const catFile = path.join(root, 'governance/J02_docs/software-catalog/catalog.json');
const catalog = JSON.parse(fs.readFileSync(catFile, 'utf8'));
const systems = new Set((catalog.entities || []).filter(e => e.kind === 'System').map(e => e.metadata?.name).filter(Boolean));
const compByLayer = new Map();
for (const e of catalog.entities || []) {
  if (e.kind !== 'Component') continue;
  const p = String(e.spec?.path || '');
  const m = p.match(/^platform\/([^/]+)\/([A-J]\d{2})_([a-z0-9_]+)$/);
  if (!m) continue;
  compByLayer.set(m[2], { system: m[1], dir: `${m[1]}/${m[2]}_${m[3]}`, path: p });
}
const template = process.argv.includes('--template');
const errors = [];

const topDirs = fs.readdirSync(root, { withFileTypes: true })
  .filter(e => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules')
  .map(e => e.name);
for (const d of topDirs) {
  if (!systems.has(d)) errors.push(`顶层目录未登记：${d}/（platform/ 顶层只允许 catalog 登记的 System 目录）`);
}
for (const s of systems) {
  if (!fs.existsSync(path.join(root, s))) errors.push(`缺少 System 目录：${s}/（catalog 已登记）`);
}

const present = new Set();
for (const sys of topDirs) {
  if (!systems.has(sys)) continue;
  const absSys = path.join(root, sys);
  for (const e of fs.readdirSync(absSys, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const l = e.name;
    const m = l.match(/^([A-J])(\d{2})_([a-z0-9_]+)$/);
    if (!m) { errors.push(`${sys}/${l}/ 不符合层目录命名（应为 层码_英文原词，如 A10_design_system）`); continue; }
    const code = m[1] + m[2];
    if (!codes.includes(code)) { errors.push(`${sys}/${l}/ 层码 ${code} 未登记进层表（分层标准.md §三）`); continue; }
    const expected = compByLayer.get(code);
    if (!expected) { errors.push(`${sys}/${l}/ 层 ${code} 未在 catalog.json 归位 Component`); continue; }
    if (expected.dir !== `${sys}/${l}`) { errors.push(`${sys}/${l}/ 与 catalog 归位不符（应为 ${expected.dir}/）`); continue; }
    present.add(code);
    if (!fs.existsSync(path.join(absSys, l, 'README.md'))) errors.push(`${sys}/${l}/ 缺少 README.md（运行 生成层卡.mjs 生成）`);
  }
}
if (template || !!catalog) {
  const missing = codes.filter(c => !present.has(c));
  if (missing.length && template) errors.push(`缺少层目录：${missing.join('、')}`);
}

if (errors.length) {
  console.error(`目录结构检查失败（${errors.length} 项）：\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log(`目录结构检查通过：${systems.size} 个 System，已登记层目录 ${present.size}/83${template ? '（母版模式：83/83）' : ''}。`);
