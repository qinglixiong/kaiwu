#!/usr/bin/env node
// R-CN-26 组件消费与展台一致性（S41 生效）
//   1) 清单 ↔ 展台 ↔ 测试三方一致：supported 能力必须有清单预览，并在 I03 一致性测试中被显式引用
//   2) 展台生成物必须与清单/渲染源一致（component-workbench/build.mjs --check）
//   3) J10 验收台必须有组件展台目录与每个组件的单页视图
//   4) 项目手写组件类/自建同类组件：存量基线只减不增，新增即红
// 用法：node J_governance/J03_rules/门禁/检查组件消费与展台.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadManifests, scanProjectViolations, projectRuleZh, readJson } from './lib/component-registry.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../..');
const repoRoot = path.resolve(skeleton, '..');
const errors = [];
const warnings = [];

const baselineFile = path.join(skeleton, 'J_governance/J02_docs/组件门禁基线.json');
const baseline = fs.existsSync(baselineFile) ? readJson(baselineFile) : null;
if (!baseline || baseline.schema !== 'component-gate-baseline/1') {
  errors.push('缺少或非法存量基线：J_governance/J02_docs/组件门禁基线.json');
}
/* 手写组件基线按组件域分表：各域独立上限、只减不增，避免新增域挤占既有域额度。
   S41 按钮域（36 项/67 次）；S42 表格域（6 项/43 次）；均于 S44 迁移后清零并删除。 */
const BASELINE_DOMAINS = [
  { key: 'projectViolations', scan: 'button', label: '按钮域', entryCeiling: 36, totalCeiling: 67 },
  { key: 'tableViolations', scan: 'table', label: '表格域', entryCeiling: 6, totalCeiling: 43 },
];
for (const d of BASELINE_DOMAINS) {
  const entries = baseline?.[d.key] || [];
  const total = entries.reduce((n, v) => n + (v.count || 0), 0);
  if (entries.length > d.entryCeiling) errors.push(`基线 ${d.key}（${d.label}）条目 ${entries.length} 超过上限 ${d.entryCeiling}：存量基线只减不增`);
  if (total > d.totalCeiling) errors.push(`基线 ${d.key}（${d.label}）总次数 ${total} 超过上限 ${d.totalCeiling}：存量基线只减不增`);
}

const entries = loadManifests(skeleton);

/* 1) 清单 ↔ 测试 ↔ 基线 */
for (const entry of entries) {
  const m = entry.manifest;
  const testRel = `I_delivery/I03_test/tests/components/${m.component}.conformance.test.mjs`;
  const testFile = path.join(skeleton, testRel);
  if (!fs.existsSync(testFile)) {
    errors.push(`${entry.rel}: 缺组件一致性测试 ${testRel}`);
  } else {
    const testText = fs.readFileSync(testFile, 'utf8');
    for (const p of m.previews || []) {
      if (!testText.includes(`'${p.id}'`) && !testText.includes(`"${p.id}"`)) {
        errors.push(`${entry.rel}: preview ${p.id} 未在 ${testRel} 中显式引用（每个 supported 预览都必须有测试）`);
      }
    }
    for (const [key, status] of Object.entries(m.capabilityMatrix || {})) {
      if (status !== 'supported') continue;
      if (!testText.includes(`'${key}'`) && !testText.includes(`"${key}"`)) {
        errors.push(`${entry.rel}: supported 能力 ${key} 未在 ${testRel} 中显式引用`);
      }
    }
  }
  const visualRel = `I_delivery/I03_test/tests/${m.component}.visual.baseline.json`;
  if (!fs.existsSync(path.join(skeleton, visualRel))) errors.push(`${entry.rel}: 缺视觉回归基线 ${visualRel}`);
}

/* 2) 展台生成器 --check：生成物必须与清单/渲染源一致 */
const generator = path.join(skeleton, 'I_delivery/I01_build/generators/component-workbench/build.mjs');
const r = spawnSync(process.execPath, [generator, '--check'], { cwd: repoRoot, encoding: 'utf8' });
if (r.status !== 0) {
  errors.push(`组件展台生成物过期或不一致（跑 node skeleton/I_delivery/I01_build/generators/component-workbench/build.mjs 重建）：${(r.stderr || r.stdout || '').trim().split('\n')[0] || '未知错误'}`);
}

/* 3) J10 验收台入口与单组件页必须存在 */
const outFile = path.join(skeleton, 'J_governance/J10_console/out/index.html');
if (!fs.existsSync(outFile)) {
  errors.push('验收台产物缺失：J_governance/J10_console/out/index.html（需重建验收台）');
} else {
  const out = fs.readFileSync(outFile, 'utf8');
  const catalogPath = 'skeleton/A_client/A10_design_system/~组件展台';
  if (!out.includes(catalogPath)) errors.push(`J10 验收台缺组件展台目录视图：${catalogPath}`);
  for (const entry of entries) {
    const p = `skeleton/A_client/A10_design_system/components/${entry.component}/${entry.recipe}/~展台`;
    if (!out.includes(p)) errors.push(`J10 验收台缺单组件展台视图：${p}`);
  }
}

/* 4) 项目手写组件类：按域独立基线，只减不增 */
const domainStats = [];
for (const d of BASELINE_DOMAINS) {
  const baselineMap = new Map((baseline?.[d.key] || []).map((v) => [`${v.file}||${v.rule}`, v.count]));
  const current = scanProjectViolations(repoRoot, d.scan);
  const currentMap = new Map(current.map((v) => [`${v.file}||${v.rule}`, v]));
  for (const v of current) {
    const key = `${v.file}||${v.rule}`;
    const allowance = baselineMap.get(key);
    if (allowance === undefined) {
      errors.push(`新增手写组件（${d.label}·${projectRuleZh(v.rule)}）：${v.file} ×${v.count}；必须改用 A01 声明式 API，不得自建同类组件`);
    } else if (v.count > allowance) {
      errors.push(`手写组件增量（${d.label}）：${v.file} / ${v.rule} 现有 ${v.count} 次，基线只允许 ${allowance} 次`);
    }
  }
  for (const [key, allowed] of baselineMap) {
    const cur = currentMap.get(key);
    if (!cur) warnings.push(`基线项已清零，可在收紧时删除：${key}（原 ${allowed} 次）`);
    else if (cur.count < allowed) warnings.push(`基线项已收缩：${key} ${allowed}→${cur.count}，可同步收紧基线`);
  }
  domainStats.push({ ...d, entries: current.length, total: current.reduce((n, v) => n + v.count, 0) });
}

for (const w of warnings.slice(0, 8)) console.warn('· ' + w);
if (warnings.length > 8) console.warn(`· 另有 ${warnings.length - 8} 条基线收紧提示`);
if (errors.length) {
  console.error(`\n✗ R-CN-26 组件消费与展台一致性未通过（${errors.length} 项）：`);
  for (const e of errors.slice(0, 40)) console.error(' - ' + e);
  if (errors.length > 40) console.error(` ... 其余 ${errors.length - 40} 项省略`);
  process.exit(1);
}
console.log(`✓ R-CN-26 组件消费与展台：${entries.length} 个组件清单↔展台↔测试一致；${domainStats.map((d) => `${d.label}存量手写 ${d.entries} 项/${d.total} 次（上限 ${d.entryCeiling} 项/${d.totalCeiling} 次）`).join('；')}，只减不增`);