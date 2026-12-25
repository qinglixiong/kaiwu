#!/usr/bin/env node
// R-GOV-01 规则可追溯：规则清单每条规则的「落地」列必须指向真实存在的脚本，
// 且 J03 门禁目录下每个脚本都必须被统一入口调用。防止"规则写了没人执行"。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../../..');
const rulesFile = path.join(root, 'governance/J03_rules/规则清单.md');
const entryFile = path.join(root, 'quality/J06_scripts/脚本/检查全部.mjs');
const gateDir = path.join(root, 'governance/J03_rules/门禁');
const errors = [];

/* 全仓 .mjs 名单：按文件名建索引，规则里只写脚本名也能解析 */
const byName = new Map();
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git' || e.name === 'out') continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs);
    else if (e.name.endsWith('.mjs')) {
      const list = byName.get(e.name) || [];
      list.push(abs);
      byName.set(e.name, list);
    }
  }
})(root);

const text = fs.readFileSync(rulesFile, 'utf8');
const rows = [];
const seen = new Map();
for (const line of text.split('\n')) {
  const m = line.match(/^\|\s*(R-[A-Z]+-\d+)\s*\|/);
  if (!m) continue;
  const cells = line.split('|').map((s) => s.trim());
  const id = m[1];
  if (seen.has(id)) errors.push(`规则编号重复：${id}（第 ${seen.get(id)} 行与当前行）`);
  seen.set(id, rows.length + 2);
  rows.push({ id, 规则: cells[2] || '', 落地: cells[4] || '' });
}
if (!rows.length) errors.push('规则清单里没有解析到任何 R-xxx 规则');

let withScript = 0;
for (const r of rows) {
  const names = [...r.落地.matchAll(/([\w\u4e00-\u9fa5.\/-]+\.mjs)/g)].map((m) => m[1].replace(/^[/]+/, ''));
  if (!names.length) {
    if (/LEGACY-ONLY/.test(r.规则)) console.log(`  · ${r.id} 历史兼容/迁移报告（不作为新架构机器门禁）`);
    else if (/尚待实现|待实现|平台待建|待建设|待接线/.test(r.落地)) console.log(`  · ${r.id} 计划实现（当前不宣称已有机器门禁）`);
    else if (/无|manual|人工/.test(r.落地)) console.log(`  · ${r.id} 人工执行（${r.落地.slice(0, 30)}）`);
    else errors.push(`${r.id} 落地列既无可验证脚本，也未声明 LEGACY-ONLY / manual / planned：${r.落地 || '空'}`);
    continue;
  }
  for (const n of names) {
    const byPath = n.includes('/') && fs.existsSync(path.join(root, n));
    const byBase = byName.has(n.split('/').pop());
    if (!byPath && !byBase) errors.push(`${r.id} 落地脚本不存在：${n}`);
    else withScript++;
  }
}

/* 门禁脚本必须被统一入口调用，否则等于没人跑 */
const entry = fs.readFileSync(entryFile, 'utf8');
let registered = 0;
for (const f of fs.readdirSync(gateDir).filter((n) => n.endsWith('.mjs'))) {
  if (!entry.includes(f)) errors.push(`门禁脚本未登记进统一入口：${f}（写了也不会被执行）`);
  else registered++;
}

if (errors.length) {
  console.error('✗ 规则与门禁可追溯 未通过：');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log(`规则与门禁可追溯：${rows.length} 条规则 / ${withScript} 处落地引用 / ${registered} 个门禁均已登记`);
