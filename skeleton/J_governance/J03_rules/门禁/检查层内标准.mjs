#!/usr/bin/env node
// 门禁：层内标准（docs-as-code）结构与去向
//   1) data/<层码>.json 与层表一一对应（层码存在、文件名=层码、不重复）；
//   2) 生成物与 data 一对一，命名固定 <层码>_<层名>层内结构标准.md，且头注声明「生成器产出，勿手改」；
//   3) 旧位置不得残留：任何层的 docs/层内结构标准.md 必须不存在；J02_docs/层内结构 只允许 data/ 与 42 份生成物；
//   4) 数据形状：matrix 14 维 1..14 齐全；brief 14 行；spec 有 sections；仅 G 域带 development；
//   5) 通用范式 §一 14 维清单编号 1..14 连续。
// 用法：node J_governance/J03_rules/门禁/检查层内标准.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLayerMeta } from '../../../J_governance/J06_scripts/脚本/lib/layer-meta.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..'); // skeleton/
const docsDir = path.join(root, 'J_governance/J02_docs/层内结构');
const dataDir = path.join(docsDir, 'data');
const paradigmPath = path.join(root, 'J_governance/J02_docs/层内结构通用范式.md');
const errors = [];

if (!fs.existsSync(dataDir)) {
  console.error('✗ 层内标准门禁：缺 J02_docs/层内结构/data/');
  process.exit(1);
}

const meta = loadLayerMeta(root, { fresh: true });

/* 5) 通用范式 14 维清单 */
if (!fs.existsSync(paradigmPath)) errors.push('缺 J_governance/J02_docs/层内结构通用范式.md');
else {
  const text = fs.readFileSync(paradigmPath, 'utf8');
  const start = text.indexOf('## 一、14 维清单');
  const end = start >= 0 ? text.indexOf('\n## ', start + 1) : -1;
  if (start < 0) errors.push('通用范式.md 缺「## 一、14 维清单」节');
  else {
    const sec = text.slice(start, end > 0 ? end : undefined);
    const nums = [...sec.matchAll(/^\| (\d+) \| ([^|]+?) \|/gm)].map((m) => Number(m[1]));
    if (nums.length !== 14 || nums.some((n, i) => n !== i + 1)) errors.push(`通用范式 14 维清单应连续 1..14，现为 [${nums.join(',')}]`);
  }
  for (const k of ['## 二、三条线', '## 三、文档形态', '## 四、对业务项目开发期的通用要求']) {
    if (!text.includes(k)) errors.push(`通用范式.md 缺「${k}」节`);
  }
}

/* 1-4) data 与生成物 */
const dataFiles = fs.readdirSync(dataDir).filter((f) => f.endsWith('.json')).sort();
if (!dataFiles.length) errors.push('data/ 下没有层数据');
const expectedMd = new Set();

for (const f of dataFiles) {
  const code = f.replace(/\.json$/, '');
  const m = meta.byCode.get(code);
  if (!m) { errors.push(`data/${f}：层表里没有 ${code}`); continue; }
  let d;
  try { d = JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8')); } catch (e) { errors.push(`data/${f} 不是合法 JSON：${e.message}`); continue; }
  if (d.code !== code) errors.push(`data/${f}：code 字段应为 ${code}`);
  if (d.variant === 'matrix') {
    if (!Array.isArray(d.dims) || d.dims.length !== 14) errors.push(`data/${f}：dims 应 14 行`);
    else d.dims.forEach((r, i) => {
      if (r.n !== i + 1) errors.push(`data/${f}：dims 第 ${i + 1} 行编号应为 ${i + 1}`);
      for (const k of ['best', 'now', 'tier', 'gap', 'cost', 'act']) if (typeof r[k] !== 'string' || !r[k].trim()) errors.push(`data/${f}：dims[${i}].${k} 为空`);
    });
    if (!d.tiers) errors.push(`data/${f}：缺 tiers`);
    if (!d.structure || !d.structure.tree || !Array.isArray(d.structure.rules) || !d.structure.rules.length) errors.push(`data/${f}：缺 structure.tree/rules`);
    if (!Array.isArray(d.sources) || !d.sources.length) errors.push(`data/${f}：缺 sources`);
    if (!Array.isArray(d.completeness) || !d.completeness.length) errors.push(`data/${f}：缺 completeness`);
    if (code.startsWith('G') && (!Array.isArray(d.development) || !d.development.length)) errors.push(`data/${f}：G 域必须有 development`);
    if (!code.startsWith('G') && d.development) errors.push(`data/${f}：development 仅 G 域用，通用要求写进通用范式`);
  } else if (d.variant === 'brief') {
    if (!Array.isArray(d.dims) || d.dims.length !== 14) errors.push(`data/${f}：brief dims 应 14 行`);
    if (!d.interface || !d.testMatrix) errors.push(`data/${f}：brief 缺 interface/testMatrix`);
  } else if (d.variant === 'spec') {
    if (!Array.isArray(d.sections) || !d.sections.length) errors.push(`data/${f}：spec 缺 sections`);
  } else errors.push(`data/${f}：variant 非法（${d.variant}）`);
  expectedMd.add(`${code}_${m.name}层内结构标准.md`);
}

const actualMd = fs.readdirSync(docsDir).filter((f) => f.endsWith('.md'));
for (const name of expectedMd) {
  const abs = path.join(docsDir, name);
  if (!fs.existsSync(abs)) { errors.push(`缺生成物：层内结构/${name}`); continue; }
  const head = fs.readFileSync(abs, 'utf8').split('\n').slice(0, 4).join('\n');
  if (!/本文由生成器产出，勿手改/.test(head)) errors.push(`层内结构/${name} 缺「生成物」头注（可能被手改）`);
  if (!/层内结构通用范式\.md/.test(head)) errors.push(`层内结构/${name} 未链接通用范式`);
}
for (const name of actualMd) if (!expectedMd.has(name)) errors.push(`层内结构/${name} 不对应任何 data 源（旧文件或手写残留，应删除）`);

/* 3) 旧位置残留：任何层 docs/层内结构标准.md 都不允许存在 */
for (const r of meta.rows) {
  const m = meta.byCode.get(r.code);
  if (!m.layerDir) continue;
  const old = path.join(root, m.domDir, m.layerDir, 'docs', '层内结构标准.md');
  if (fs.existsSync(old)) errors.push(`旧位置残留：${path.relative(root, old)}（层内标准已统一迁到 J02_docs/层内结构/，此处应删除）`);
}

if (errors.length) {
  console.error(`层内标准门禁失败（${errors.length} 项）：\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log(`层内标准门禁通过：${expectedMd.size} 份生成物 ↔ ${dataFiles.length} 份源数据一一对应，旧位置零残留，通用范式 14 维连续。`);
