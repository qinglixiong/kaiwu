#!/usr/bin/env node
// 门禁：层表口径一致（防"数字漂移"）
// 校验：
//   1) 层表 §三 每个环位组标题标注的层数 = 该环位组表格行数；
//   2) 文档中凡是写"总数"的地方（10 个层码环位组 N 层 / 共 N 层 / N 张层 / 要求 N 层齐全）= 层表实际总行数；
//   3) §三·二 环位表数量列之和 = 层表实际总行数。
// 文档数量不是不变量：单一承载登记由 检查承载点.mjs 看守（§十二）。
// 用法：node governance/J03_rules/门禁/检查层表口径.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../../..');
const stdPath = path.join(root, 'governance/J02_docs/历史归档/分层标准-旧版-15-System-83-Layer.md');
const std = fs.readFileSync(stdPath, 'utf8');
const errors = [];

/* ---- 1) 解析层表 §三 ---- */
const start = std.indexOf('## 三、完整层表');
const end = std.indexOf('## 三·二');
if (start < 0 || end < 0 || end <= start) {
  console.error('历史归档层表缺少「## 三、完整层表」或「## 三·二」节，无法解析层表');
  process.exit(2);
}
const table = std.slice(start, end);

const domainCounts = [];
let current = null;
for (const line of table.split('\n')) {
  const h = line.match(/^###\s+([A-J])\s+.*?（(\d+)\s*层）/);
  if (h) {
    current = { letter: h[1], declared: Number(h[2]), rows: 0, title: line.trim() };
    domainCounts.push(current);
    continue;
  }
  if (current && /^\|\s*[A-J]\d{2}\s*\|/.test(line)) current.rows++;
}

const total = domainCounts.reduce((s, d) => s + d.rows, 0);
if (total === 0) errors.push('层表未解析到任何层行（应为「| A01 | …」格式）');

for (const d of domainCounts) {
  if (d.declared !== d.rows) {
    errors.push(`${d.title} → 标题写 ${d.declared} 层，表内实际 ${d.rows} 行`);
  }
}

/* ---- 2) 总数表述必须等于实际总数 ---- */
const totalPatterns = [
  /10\s*个?层码环位组(?:\s*[（(]?[A–-]\s*J[）)]?)?\s*(\d+)\s*层/g,
  /共\s*(\d+)\s*层/g,
  /(\d+)\s*张层(?:目录|\s*`README)/g,
  /要求\s*(\d+)\s*层齐全/g,
];
const scanFiles = [
  'AGENTS.md',
  'governance/J02_docs/分层标准.md',
  'governance/J02_docs/认知地图.md',
  'governance/J03_rules/规则清单.md',
];
for (const rel of scanFiles) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) continue;
  const text = fs.readFileSync(p, 'utf8');
  for (const re of totalPatterns) {
    for (const m of text.matchAll(re)) {
      const n = Number(m[1]);
      if (n !== total) errors.push(`${rel} → 写「${m[0]}」，层表实际共 ${total} 层`);
    }
  }
}

/* ---- 3) 环位分工表数量列求和 ---- */
const ringStart = std.indexOf('## 三·二');
const ringEnd = std.indexOf('## 四、依赖规则');
if (ringStart >= 0 && ringEnd > ringStart) {
  const ring = std.slice(ringStart, ringEnd);
  let sum = 0;
  let rows = 0;
  for (const line of ring.split('\n')) {
    if (!/^\|/.test(line) || /^\|\s*-+/.test(line) || /六边形环位/.test(line)) continue;
    const cells = line.split('|').map((s) => s.trim());
    const numIdx = cells.findIndex((c, i) => i > 0 && /^\d+$/.test(c));
    if (numIdx > 0) {
      sum += Number(cells[numIdx]);
      rows++;
    }
  }
  if (rows && sum !== total) {
    errors.push(`环位分工表数量列合计 ${sum}，层表实际共 ${total} 层`);
  }
}

if (errors.length) {
  console.error(`层表口径检查失败（${errors.length} 项）：\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log(`层表口径一致：${domainCounts.length} 个层码环位组共 ${total} 层，环位组标题/总数表述/环位分工会账吻合。`);
