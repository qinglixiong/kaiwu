#!/usr/bin/env node
// R-CN-25 组件清单单一源（S40 定义，S41 生效）
//   1) A10 组件清单符合 schema 与语义约束（标准维度↔能力矩阵、supported 能力必须有预览）
//   2) 清单 ↔ A01 结构契约（manifestRef / slots / apg / nameFrom / dataAttributes）一致
//   3) 清单 ↔ passport（版本、许可证、测试指针）一致，外观 look.css 覆盖各维度与令牌
//   4) registry/catalog.json 是清单派生投影，两处必须一致（禁止手改 catalog）
//   5) 存量缺清单组件只能出现在基线里，只减不增；新增组件缺清单直接红
// 用法：node J_governance/J03_rules/门禁/检查组件清单.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadManifests,
  componentsWithoutManifest,
  validateManifestEntry,
  checkManifestAgainstContract,
  readJson,
} from './lib/component-registry.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../..');
const a10 = path.join(skeleton, 'A_client/A10_design_system');
const errors = [];
const warnings = [];

const schema = readJson(path.join(a10, 'registry/component-manifest.schema.json'));
const contracts = readJson(path.join(skeleton, 'A_client/A01_view/contracts/components.json')).components;
const catalog = readJson(path.join(a10, 'registry/catalog.json'));
const baselineFile = path.join(skeleton, 'J_governance/J02_docs/组件门禁基线.json');
const baseline = fs.existsSync(baselineFile) ? readJson(baselineFile) : null;
if (!baseline || baseline.schema !== 'component-gate-baseline/1') {
  errors.push('缺少或非法存量基线：J_governance/J02_docs/组件门禁基线.json（schema 须为 component-gate-baseline/1）');
}
const baselineMissing = new Set(baseline?.missingManifests?.map((x) => x.component || x) || []);
const MISSING_CEILING = 10;
if (baseline && (baseline.missingManifests || []).length > MISSING_CEILING) {
  errors.push(`组件门禁基线 missingManifests 条目 ${baseline.missingManifests.length} 超过上限 ${MISSING_CEILING}：存量基线只减不增`);
}

const entries = loadManifests(skeleton);
const tokensCss = fs.readFileSync(path.join(a10, 'tokens/generated/tokens.css'), 'utf8');
const iconsFile = path.join(a10, 'icons/index.json');
const iconNames = new Set(
  fs.existsSync(iconsFile)
    ? (readJson(iconsFile).icons || []).map((i) => (typeof i === 'string' ? i : i.name))
    : [],
);
const catalogMap = new Map((catalog.components || []).map((c) => [`${c.component}/${c.recipe}`, c]));

for (const entry of entries) {
  const { manifest: m, component, recipe } = entry;
  const ref = `${component}/${recipe}`;
  errors.push(...validateManifestEntry(entry, schema));
  checkManifestAgainstContract(entry, contracts, errors);

  if (!entry.passport) errors.push(`${entry.rel}: 缺少 passport.json（不能作为正式组件）`);
  else {
    if (entry.passport.version !== m.version) errors.push(`${entry.rel}: manifest.version（${m.version}）与 passport.version（${entry.passport.version}）不一致`);
    if (!entry.passport.license) errors.push(`${entry.rel}: passport 缺 license`);
    if (entry.passport.license !== m.provenance?.license) errors.push(`${entry.rel}: passport.license（${entry.passport.license}）与 provenance.license（${m.provenance?.license}）不一致`);
    if (!entry.passport.origin) errors.push(`${entry.rel}: passport 缺 origin`);
    if (m.provenance?.origin === 'self' && !/自研|self/i.test(entry.passport.origin || '')) errors.push(`${entry.rel}: provenance.origin=self 时 passport.origin 应说明自研来源（当前：${entry.passport.origin}）`);
    if (m.provenance?.origin === 'third-party' && !/第三方|third/i.test(entry.passport.origin || '')) errors.push(`${entry.rel}: provenance.origin=third-party 时 passport.origin 应说明第三方来源`);
    for (const [kind, rel] of Object.entries(entry.passport.tests || {})) {
      if (!rel || rel.startsWith('待建')) errors.push(`${entry.rel}: passport.tests.${kind} 未落地（${rel || '空'}）`);
      else if (!fs.existsSync(path.join(skeleton, rel))) errors.push(`${entry.rel}: passport.tests.${kind} 指向不存在的文件：${rel}`);
    }
  }

  const cat = catalogMap.get(ref);
  if (!cat) errors.push(`${entry.rel}: registry/catalog.json 缺组件 ${ref}（需由 tokens 生成器从清单/护照/外观重建）`);
  else {
    if (cat.manifestRef !== ref) errors.push(`${entry.rel}: catalog.manifestRef 应为 ${ref}，实际 ${cat.manifestRef || '（空）'}（catalog 是派生投影，禁止手改）`);
    if (cat.status !== m.status) errors.push(`${entry.rel}: catalog.status（${cat.status}）与清单 status（${m.status}）不一致`);
    if (entry.passport && cat.version !== entry.passport.version) errors.push(`${entry.rel}: catalog.version（${cat.version}）与 passport.version（${entry.passport.version}）不一致`);
    if (!cat.capabilities) errors.push(`${entry.rel}: catalog 缺 capabilities 汇总，需重建 catalog`);
  }

  if (!entry.lookCss) errors.push(`${entry.rel}: 缺少 look.css（外观唯一源）`);
  else {
    const css = fs.readFileSync(entry.lookCss, 'utf8');
    for (const token of m.tokens || []) {
      if (!css.includes(token)) errors.push(`${entry.rel}: 清单声明令牌 ${token} 未在 look.css 中定义/引用`);
    }
    for (const [field, attr, defaults] of [
      ['variants', 'data-variant', ['solid']],
      ['sizes', 'data-size', ['md']],
      ['tones', 'data-tone', ['brand']],
    ]) {
      for (const v of m[field] || []) {
        if (defaults.includes(v)) continue;
        if (!css.includes(`${attr}="${v}"`) && !css.includes(`${attr}='${v}'`)) errors.push(`${entry.rel}: look.css 缺 ${attr}="${v}" 的外观实现`);
      }
    }
  }

  for (const p of m.previews || []) {
    for (const [key, val] of Object.entries(p.props || {})) {
      if (key === 'icon' && typeof val === 'string' && iconNames.size && !iconNames.has(val)) {
        errors.push(`${entry.rel}: preview ${p.id} 引用不存在的图标 ${val}（A10 icons/index.json）`);
      }
    }
  }
}

/* catalog 里声称有清单但清单不存在的残留投影 */
for (const c of catalog.components || []) {
  if (c.manifestRef && !entries.some((e) => `${e.component}/${e.recipe}` === c.manifestRef)) {
    errors.push(`catalog.json 的 ${c.component}/${c.recipe} 指向不存在的清单 ${c.manifestRef}（需重建 catalog）`);
  }
}

/* 存量缺清单组件：只减不增 */
const missing = componentsWithoutManifest(skeleton);
for (const component of missing) {
  if (!baselineMissing.has(component)) errors.push(`新增组件目录 A10/components/${component} 缺 manifest.json（S40 起新组件必须登记清单，不进基线）`);
}
for (const c of baselineMissing) {
  if (!missing.includes(c)) warnings.push(`基线 missingManifests 中 ${c} 已有清单，可在下一次收紧时从基线删除`);
}
/* A01 契约未登记 manifestRef：如果对应组件已有清单或不在基线里则红 */
for (const [name, contract] of Object.entries(contracts)) {
  if (contract.manifestRef) continue;
  const hasManifest = entries.some((e) => e.component === name);
  if (hasManifest) errors.push(`A01 components.json 的 ${name} 已有 A10 清单，但契约缺 manifestRef`);
  else if (!baselineMissing.has(name)) errors.push(`A01 components.json 的 ${name} 既无 manifestRef 也不在存量基线：新组件必须接清单（或补齐基线说明）`);
}

for (const w of warnings) console.warn('· ' + w);
if (errors.length) {
  console.error(`\n✗ R-CN-25 组件清单单一源未通过（${errors.length} 项）：`);
  for (const e of errors.slice(0, 40)) console.error(' - ' + e);
  if (errors.length > 40) console.error(` ... 其余 ${errors.length - 40} 项省略`);
  process.exit(1);
}
console.log(`✓ R-CN-25 组件清单单一源：${entries.length} 份清单符合 schema/契约/护照/目录投影；存量缺清单 ${missing.length}/${MISSING_CEILING}（只减不增）`);