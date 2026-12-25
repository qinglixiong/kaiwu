#!/usr/bin/env node
/**
 * 把 guidelines/*.md 的规则表投影成机器可读的 guidelines/rules.json。
 * markdown 是唯一真源，本脚本只做投影，不复制内容。用法：node build-guidelines.mjs [--check]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.resolve(here, '../../../../design-system/A10_design_system/guidelines');
const outFile = path.join(dir, 'rules.json');
const checkOnly = process.argv.includes('--check');

const guides = [
  ['排版.md', 'typography', '排版'],
  ['间距.md', 'spacing', '间距'],
  ['层级.md', 'hierarchy', '层级'],
  ['用法与禁忌.md', 'usage', '用法与禁忌'],
  ['动效.md', 'motion', '动效'],
  ['行容器.md', 'row', '行容器'],
];

const rules = [];
for (const [file, key, label] of guides) {
  const text = fs.readFileSync(path.join(dir, file), 'utf8');
  const source = (text.match(/\*\*出处\*\*[：:]\s*(.+)/) || [, ''])[1].trim();
  for (const line of text.split('\n')) {
    const m = line.match(/^\|\s*([A-Z]-\d{2})\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*$/);
    if (!m) continue;
    rules.push({ id: m[1], guide: key, guideLabel: label, rule: m[2], counterexample: m[3], source });
  }
}
rules.sort((a, b) => a.id.localeCompare(b.id));
const payload = { $description: '自动生成：node delivery/I01_build/generators/guidelines/build.mjs（真源是各 .md 的规则表）', count: rules.length, rules };
const text = JSON.stringify(payload, null, 2) + '\n';

if (checkOnly) {
  const now = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '';
  if (now !== text) { console.error('✗ guidelines/rules.json 与 .md 不一致，请重跑 build-guidelines.mjs'); process.exit(1); }
  console.log(`✓ 规范索引与原文一致：${rules.length} 条`);
} else {
  fs.writeFileSync(outFile, text);
  const byGuide = guides.map(([, k, l]) => `${l} ${rules.filter((r) => r.guide === k).length}`).join(' / ');
  console.log(`✓ 已投影 guidelines/rules.json：${rules.length} 条（${byGuide}）`);
}
