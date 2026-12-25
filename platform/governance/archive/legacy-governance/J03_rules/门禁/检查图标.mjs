#!/usr/bin/env node
/** 图标门禁：结构、画布、描边、网格对齐、索引完备性。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, '../../../design-system/A10_design_system/icons');
const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
const issues = [];

if (index.grid !== 24) issues.push(`网格应为 24，现为 ${index.grid}`);
if (index.stroke !== 2) issues.push(`描边应为 2，现为 ${index.stroke}`);
if (index.fill !== 'none') issues.push(`填充应为 none，现为 ${index.fill}`);
if (index.color !== 'currentColor') issues.push(`颜色应为 currentColor，现为 ${index.color}`);

const files = fs.readdirSync(path.join(dir, 'svg')).filter((f) => f.endsWith('.svg'));
const names = new Set(index.icons.map((i) => i.name));
for (const f of files) { const n = f.replace(/\.svg$/, ''); if (!names.has(n)) issues.push(`文件 ${f} 未登记在 index.json`); }
for (const it of index.icons) {
  if (!fs.existsSync(path.join(dir, it.file))) { issues.push(`${it.name}: 缺文件 ${it.file}`); continue; }
  if (!index.categories?.[it.category]) issues.push(`${it.name}: 分类 ${it.category} 不合法`);
  if (!Array.isArray(it.keywords) || it.keywords.length === 0) issues.push(`${it.name}: 缺检索词`);
  const svg = fs.readFileSync(path.join(dir, it.file), 'utf8');
  if (!/viewBox="0 0 24 24"/.test(svg)) issues.push(`${it.name}: viewBox 不是 0 0 24 24`);
  if (!/stroke="currentColor"/.test(svg)) issues.push(`${it.name}: 未用 currentColor 描边`);
  if (!/stroke-width="2"/.test(svg)) issues.push(`${it.name}: 未声明 stroke-width 2`);
  for (const [attr, val] of [['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true']]) {
    if (!new RegExp(`${attr}="${val}"`).test(svg)) issues.push(`${it.name}: 缺 ${attr}="${val}"`);
  }
  for (const m of svg.matchAll(/fill="([^"]+)"/g)) {
    if (!['none', 'currentColor'].includes(m[1])) issues.push(`${it.name}: 填充只能是 none/currentColor，现为 ${m[1]}`);
  }
  if (/(stroke|fill)="(#[0-9a-fA-F]{3,8}|rgb)/.test(svg)) issues.push(`${it.name}: 存在硬编码颜色`);
  if (/transform=/.test(svg)) issues.push(`${it.name}: 不允许 transform，坐标直接画在 24 网格上`);
  // 绝对坐标（圆心/半径/矩形）必须落在 0.5 网格；路径里的相对偏移不参与此判定
  const abs = [...svg.matchAll(/\b(cx|cy|r|x|y|width|height)="(-?\d+(?:\.\d+)?)"/g)].map((m) => Number(m[2]));
  const offGrid = abs.filter((n) => Math.abs((n * 2) % 1) > 0.001 || n < 0 || n > 24);
  if (offGrid.length) issues.push(`${it.name}: 绝对坐标越界或未落 0.5 网格：${[...new Set(offGrid)].join(',')}`);
}

if (issues.length) { console.error(`✗ 图标检查 ${issues.length} 处问题`); issues.slice(0, 20).forEach((i) => console.error(`  - ${i}`)); process.exit(1); }
console.log(`✅ 图标 ${index.icons.length} 个：24 网格 / 2px 描边 / currentColor / 0.5 对齐 / 分类与检索词齐备`);
