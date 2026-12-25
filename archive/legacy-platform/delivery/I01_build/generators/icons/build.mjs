#!/usr/bin/env node
/**
 * 从 icons/source.json + icons/vendor/lucide/*.svg 生成：
 *   icons/svg/<semantic>.svg、icons/index.json
 * 用法：node build-icon-set.mjs [--check]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const dir = path.join(root, 'design-system/A10_design_system/icons');
const checkOnly = process.argv.includes('--check');
const src = JSON.parse(fs.readFileSync(path.join(dir, 'source.json'), 'utf8'));

/* 统一成单一写法：去掉 class，固定 width/height，补无障碍属性 */
const normalize = (raw) => {
  const body = raw
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<svg[\s\S]*?>/, '')
    .replace(/<\/svg>\s*$/, '')
    .trim()
    .split('\n').map((l) => l.trim()).filter(Boolean).join('\n  ');
  const attrs = [
    'xmlns="http://www.w3.org/2000/svg"',
    'width="24"', 'height="24"', 'viewBox="0 0 24 24"',
    'fill="none"', 'stroke="currentColor"', 'stroke-width="2"',
    'stroke-linecap="round"', 'stroke-linejoin="round"', 'aria-hidden="true"',
  ].join(' ');
  return `<svg ${attrs}>\n  ${body}\n</svg>\n`;
};

const outputs = new Map();
for (const it of src.icons) {
  const file = path.join(dir, 'vendor/lucide', it.from + '.svg');
  if (!fs.existsSync(file)) { console.error(`✗ 缺源文件 vendor/lucide/${it.from}.svg`); process.exit(1); }
  outputs.set(`svg/${it.name}.svg`, normalize(fs.readFileSync(file, 'utf8')));
}
const index = {
  $description: '自动生成：node delivery/I01_build/generators/icons/build.mjs（真源是 source.json + vendor）',
  source: src.source,
  grid: src.grid,
  stroke: src.stroke,
  fill: src.fill,
  color: src.color,
  sizes: src.sizes,
  naming: src.naming,
  categories: src.categories,
  icons: src.icons.map(({ name, file, category, usage, keywords }) => ({ name, file, category, usage, keywords })),
};
outputs.set('index.json', JSON.stringify(index, null, 2) + '\n');

if (checkOnly) {
  const drift = [];
  for (const [rel, text] of outputs) {
    const p = path.join(dir, rel);
    const now = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
    if (now !== text) drift.push(rel);
  }
  const extra = fs.readdirSync(path.join(dir, 'svg')).filter((f) => !outputs.has(`svg/${f}`));
  if (drift.length || extra.length) {
    console.error(`✗ 图标生成物与真源不一致：${[...drift, ...extra.map((f) => `svg/${f}（多余）`)].slice(0, 8).join('、')}`);
    process.exit(1);
  }
  console.log(`✓ 图标生成物与真源一致：${src.icons.length} 个`);
} else {
  fs.mkdirSync(path.join(dir, 'svg'), { recursive: true });
  for (const f of fs.readdirSync(path.join(dir, 'svg'))) fs.unlinkSync(path.join(dir, 'svg', f));
  for (const [rel, text] of outputs) fs.writeFileSync(path.join(dir, rel), text);
  const by = (c) => src.icons.filter((i) => i.category === c).length;
  console.log(`✓ 已生成 ${src.icons.length} 个图标（导航 ${by('nav')} / 操作 ${by('action')} / 状态 ${by('status')} / 对象 ${by('object')}）`);
}
