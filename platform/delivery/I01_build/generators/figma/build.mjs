#!/usr/bin/env node
/** 导出可导入设计工具（Tokens Studio / Figma Variables 兼容）的令牌文件。用法：node build-figma.mjs [--check] */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const SRC = path.join(root, 'design-system/A10_design_system/tokens');
const SEMANTIC_DIR = path.join(SRC, 'semantic');
const OUT = path.join(root, 'design-system/A10_design_system/dist/design-tokens.figma.json');
const checkOnly = process.argv.includes('--check');

const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

/** Tokens Studio 用 value/type；源文件用 $value/$type。递归转换，保留引用写法 {a.b.c} */
const convert = (node, type = null) => {
  if (node && typeof node === 'object' && !Array.isArray(node) && '$value' in node) {
    const out = { value: node.$value, type: node.$type || type || 'string' };
    if (node.$description) out.description = node.$description;
    return out;
  }
  const out = {};
  for (const [k, v] of Object.entries(node || {})) {
    if (k.startsWith('$')) continue;
    out[k] = convert(v, node.$type || type);
  }
  return out;
};

const semantic = {};
for (const f of fs.readdirSync(SEMANTIC_DIR)) {
  if (!f.endsWith('.json') || f === '_shell-legacy.json') continue;
  Object.assign(semantic, convert(read(path.join(SEMANTIC_DIR, f))));
}

const outJson = {
  $description: '自动生成：node delivery/I01_build/generators/figma/build.mjs。导入后作为两个令牌集：core / semantic（暗色由主题 context 提供，不在此导出）',
  core: convert(read(path.join(SRC, 'primitives.json'))),
  semantic,
};
const text = JSON.stringify(outJson, null, 2) + '\n';
const before = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
if (checkOnly) {
  if (before !== text) { console.error('✗ 设计工具导出物与令牌源不一致，请重跑 build-figma.mjs'); process.exit(1); }
  console.log('✓ 设计工具导出物与令牌源一致');
} else {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, text);
  const leaves = (o) => Object.values(o).reduce((n, v) => n + (v && typeof v === 'object' ? (v.value !== undefined ? 1 : leaves(v)) : 0), 0);
  console.log(`✓ 已导出 dist/design-tokens.figma.json（core ${leaves(outJson.core)} / semantic ${leaves(outJson.semantic)} 条）`);
}
