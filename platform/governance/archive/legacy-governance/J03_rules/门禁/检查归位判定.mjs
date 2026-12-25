#!/usr/bin/env node
// 门禁 R-ARCH-06：归位判定唯一源与决策树投影
//   1) 归位判定.json schema/kinds 封闭/authority 非空
//   2) 每条规则：落层在层表、kind 在封闭词表、concept/basis 非空
//   3) 层-kind 一致性（kindRules）：D06 只收原语、D01 只收内容、D09 只收策略——
//      从结构上挡住 S22 式"把业务守卫内容塞进 D06 原语层"的归位错误
//   4) composition 的 from/to 层均在层表
//   5) 决策树投影新鲜（调 placement-tree --check 逐字节比对）
//   6) 负例自测：故意造一条 D06+内容 的规则，断言本门禁必判红（证明不是 no-op）
// 口径唯一源：J02_docs/归位判定.json；权威＝层边界。用法：node J03_rules/门禁/检查归位判定.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadLayerMeta } from '../../../quality/J06_scripts/脚本/lib/layer-meta.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../../..'); // platform/
const srcPath = path.join(root, 'governance/J02_docs/归位判定.json');

function validate(src, meta) {
  const errors = [];
  if (src.schema !== 'placement-rules/1') errors.push(`schema 必须是 placement-rules/1（实际 ${src.schema || '空'}）`);
  if (!src.authority || !String(src.authority).trim()) errors.push('缺 authority（归位权威声明）');
  const kinds = Array.isArray(src.kinds) ? src.kinds : [];
  if (!kinds.length) errors.push('kinds 封闭词表为空');
  const kindRules = src.kindRules || {};
  for (const [layer, allowed] of Object.entries(kindRules)) {
    if (!meta.byCode.has(layer)) errors.push(`kindRules 层 ${layer} 不在层表`);
    for (const k of allowed) if (!kinds.includes(k)) errors.push(`kindRules[${layer}] 的 ${k} 不在 kinds 词表`);
  }
  const rules = Array.isArray(src.rules) ? src.rules : [];
  if (!rules.length) errors.push('rules 为空');
  rules.forEach((r, i) => {
    const tag = `rules[${i}]（${r.concept || '缺概念'}）`;
    if (!r.concept || !String(r.concept).trim()) errors.push(`${tag} 缺 concept`);
    if (!meta.byCode.has(r.layer)) errors.push(`${tag} 落层 ${r.layer} 不在层表`);
    if (!kinds.includes(r.kind)) errors.push(`${tag} kind ${r.kind} 不在封闭词表`);
    if (!r.basis || !String(r.basis).trim()) errors.push(`${tag} 缺 basis（层边界依据指针）`);
    const allowed = kindRules[r.layer];
    if (allowed && !allowed.includes(r.kind)) {
      errors.push(`${tag} 归位矛盾：${r.layer} 只收 ${allowed.join('/')}，却落了 ${r.kind}（机制与内容须分家，以层边界为准）`);
    }
  });
  for (const c of src.composition || []) {
    if (!meta.byCode.has(c.from)) errors.push(`composition.from ${c.from} 不在层表`);
    for (const t of c.to || []) if (!meta.byCode.has(t)) errors.push(`composition.to ${t} 不在层表`);
  }
  return errors;
}

/* 负例自测：证明 kindRules 一致性检查真的会咬人 */
function selfTest(meta) {
  const bad = {
    schema: 'placement-rules/1', authority: '层边界', kinds: ['原语', '内容'],
    kindRules: { D06: ['原语'] },
    rules: [{ concept: '业务守卫内容（故意塞 D06）', kind: '内容', layer: 'D06', basis: 'data/D06.json boundary.不管' }],
    composition: [],
  };
  const errs = validate(bad, meta);
  if (!errs.some((e) => /归位矛盾/.test(e))) {
    console.error('✗ 归位判定门禁自测失败：D06+内容 的矛盾未被检出（门禁是 no-op）');
    process.exit(1);
  }
}

const meta = loadLayerMeta(root, { fresh: true });
selfTest(meta);

let src;
try { src = JSON.parse(fs.readFileSync(srcPath, 'utf8')); } catch (e) {
  console.error(`✗ 归位判定未通过：读不到或解析失败 归位判定.json —— ${e.message}`);
  process.exit(1);
}
const errors = validate(src, meta);

/* 投影新鲜：调生成器 --check 逐字节比对 */
const gen = path.join(root, 'delivery/I01_build/generators/placement-tree/build.mjs');
const r = spawnSync(process.execPath, [gen, '--check'], { cwd: root, encoding: 'utf8' });
if (r.status !== 0) errors.push(`归位决策树投影过期或缺失：${(r.stderr || r.stdout || '').trim()}`);

if (errors.length) {
  console.error(`✗ 归位判定未通过（${errors.length} 项）：\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log(`归位判定通过：${src.rules.length} 条归位规则 / kinds ${src.kinds.length} 类封闭 / D06 只收原语·D01 只收内容·D09 只收策略 / 决策树投影新鲜 / 负例自测通过`);
