#!/usr/bin/env node
// shell-matrix：把 A10 壳契约与各壳能力声明投影成壳能力矩阵 Markdown。
//   node build.mjs          重建 shells/contract/capability-matrix.md
//   node build.mjs --check  只比对：缺失或过期即退出 1
// 口径：shell-contract.json 与 shells/<name>/capabilities.json 是唯一正本，矩阵是投影、不手改；
//       矩阵内容不写契约版本与生成时间，保证确定性、可 --check 字节比对。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../../..');
const shellsDir = path.join(platformRoot, 'design-system/A10_design_system/shells');
const contractFile = path.join(shellsDir, 'contract/shell-contract.json');
const matrixFile = path.join(shellsDir, 'contract/capability-matrix.md');
const check = process.argv.includes('--check');

const GENERATED_HEAD = '<!-- 自动生成：shell-matrix 生成器产出，勿手改；重源＝shells/<name>/capabilities.json + contract/shell-contract.json；重跑 node platform/delivery/I01_build/generators/shell-matrix/build.mjs -->';

export const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').trim();

const stateCell = (cap) => {
  if (!cap) return '—';
  if (cap.state === 'degraded') return `degraded → ${cell(cap.degradation?.target ?? '?')}`;
  return cap.state;
};

/* 已登记壳：shells/<name>/passport.json 存在者，按壳名排序 */
const listShells = () => {
  if (!fs.existsSync(shellsDir)) return [];
  return fs.readdirSync(shellsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(shellsDir, e.name, 'passport.json')))
    .map((e) => e.name).sort();
};

/**
 * 渲染矩阵 Markdown（纯函数，便于单测）。
 * @param {object} contract 壳契约正本
 * @param {Array<{name:string, caps:object}>} shellEntries 各壳能力声明
 */
export function renderMatrix(contract, shellEntries) {
  const slotOrder = (contract?.slots || []).map((s) => s.id);
  const slotMeta = new Map((contract?.slots || []).map((s) => [s.id, s]));
  const featureOrder = [...(contract?.features || [])];
  const baselineSlots = new Set(contract?.baseline?.slots || []);
  const baselineFeatures = new Set(contract?.baseline?.features || []);
  const names = shellEntries.map((s) => s.name);
  const capsOf = new Map(shellEntries.map((s) => [s.name, s.caps]));

  const lines = [
    GENERATED_HEAD,
    '',
    '# 壳能力矩阵（Shell Capability Matrix）',
    '',
    '> 本文件由 shell-matrix 生成器从契约与各壳能力声明投影，**勿手改**；改壳能力先改 `shells/<name>/capabilities.json`，再跑 `node platform/delivery/I01_build/generators/shell-matrix/build.mjs`。',
    '',
    '## 平台底线（Baseline）',
    '',
    '### 底线槽位',
    '',
    '| 槽位 | 标签 | 说明 |',
    '|---|---|---|',
  ];
  for (const sid of contract?.baseline?.slots || []) {
    const meta = slotMeta.get(sid) || {};
    lines.push(`| \`${cell(sid)}\` | ${cell(meta.label)} | ${cell(meta.description)} |`);
  }

  lines.push('', '### 底线能力', '', '| 能力 |', '|---|');
  for (const fid of contract?.baseline?.features || []) lines.push(`| \`${cell(fid)}\` |`);

  lines.push('', '### 壳职责（Duties）', '', '| id | 标签 | 要求 |', '|---|---|---|');
  for (const d of contract?.baseline?.duties || []) {
    lines.push(`| \`${cell(d.id)}\` | ${cell(d.label)} | ${cell(d.requirement)} |`);
  }

  /* 槽位供给矩阵 */
  lines.push('', '## 槽位供给矩阵', '');
  lines.push('| 槽位 | 分类 | 底线? | ' + names.join(' | ') + ' |');
  lines.push('|---|---|---|' + '---|'.repeat(names.length));
  for (const sid of slotOrder) {
    const meta = slotMeta.get(sid) || {};
    const row = [`\`${cell(sid)}\``, cell(meta.group), baselineSlots.has(sid) ? '是' : '—'];
    for (const name of names) row.push(stateCell(capsOf.get(name)?.slots?.[sid]));
    lines.push('| ' + row.join(' | ') + ' |');
  }

  /* 壳级能力矩阵 */
  lines.push('', '## 壳级能力矩阵', '');
  lines.push('| 能力 | 底线? | ' + names.join(' | ') + ' |');
  lines.push('|---|---|' + '---|'.repeat(names.length));
  for (const fid of featureOrder) {
    const row = [`\`${cell(fid)}\``, baselineFeatures.has(fid) ? '是' : '—'];
    for (const name of names) row.push(stateCell(capsOf.get(name)?.features?.[fid]));
    lines.push('| ' + row.join(' | ') + ' |');
  }

  /* 各壳摘要：适配器 / 契约版本 / 可选增强缺口（非 provided 的槽位与能力） */
  lines.push('', '## 各壳摘要', '');
  for (const name of names) {
    const caps = capsOf.get(name);
    lines.push(`### \`${cell(name)}\``, '');
    lines.push(`- 适配器：\`${cell(caps?.adapter ?? '—')}\``);
    lines.push(`- 契约版本：\`${cell(caps?.contractVersion ?? '—')}\``);
    const gaps = [];
    for (const sid of slotOrder) {
      const cap = caps?.slots?.[sid];
      if (cap && cap.state !== 'provided') gaps.push(`槽位 \`${sid}\`：${stateCell(cap)}`);
    }
    for (const fid of featureOrder) {
      const cap = caps?.features?.[fid];
      if (cap && cap.state !== 'provided') gaps.push(`能力 \`${fid}\`：${stateCell(cap)}`);
    }
    lines.push(`- 可选增强缺口：${gaps.length ? '' : '—'}`);
    for (const g of gaps) lines.push(`  - ${g}`);
    lines.push('');
  }

  return lines.join('\n');
}

export function buildAll() {
  const contract = JSON.parse(fs.readFileSync(contractFile, 'utf8'));
  const shellEntries = listShells().map((name) => ({
    name,
    caps: JSON.parse(fs.readFileSync(path.join(shellsDir, name, 'capabilities.json'), 'utf8')),
  }));
  const text = renderMatrix(contract, shellEntries);
  const budget = contract?.budgets?.matrixBytes;
  if (Number.isInteger(budget) && Buffer.byteLength(text, 'utf8') > budget) {
    throw new Error(`capability-matrix.md 体量预算超限（${Buffer.byteLength(text, 'utf8')} 字节 / 上限 ${budget} 字节）`);
  }
  return new Map([[matrixFile, text]]);
}

function main() {
  const files = buildAll();
  if (check) {
    const problems = [];
    for (const [f, want] of files) {
      if (!fs.existsSync(f)) problems.push(`缺生成物：${path.relative(platformRoot, f)}`);
      else if (fs.readFileSync(f, 'utf8') !== want) problems.push(`生成物过期：${path.relative(platformRoot, f)}`);
    }
    if (problems.length) {
      console.error(`✗ shell-matrix 生成物不一致（${problems.length} 项）：\n- ${problems.join('\n- ')}`);
      process.exit(1);
    }
    console.log(`shell-matrix 生成物一致：${files.size} 个文件`);
    return;
  }
  for (const [f, text] of files) {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  }
  console.log(`shell-matrix 已重建：${files.size} 个文件（${path.relative(platformRoot, matrixFile)}）`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
