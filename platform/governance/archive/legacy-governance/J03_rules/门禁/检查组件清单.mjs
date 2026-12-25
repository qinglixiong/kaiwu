#!/usr/bin/env node
// R-CN-25 组件清单单一源（S40 定义，S41 生效）
//   1) A10 组件清单符合 schema 与语义约束（标准维度↔能力矩阵、supported 能力必须有预览）
//   2) 清单 ↔ A01 结构契约（manifestRef / slots / apg / nameFrom / dataAttributes）一致
//   3) 清单 ↔ passport（版本、许可证、测试指针）一致，外观 look.css 覆盖各维度与令牌
//   4) registry/catalog.json 是清单派生投影，两处必须一致（禁止手改 catalog）
//   5) 零容忍无存量基线：任何 A10 组件目录缺清单、A01 契约缺 manifestRef 直接红（S45 删除最后一份组件基线）
// 用法：node governance/J03_rules/门禁/检查组件清单.mjs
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
const skeleton = path.resolve(here, '../../../../..');
const a10 = path.join(skeleton, 'design-system/A10_design_system');
const errors = [];

const schema = readJson(path.join(a10, 'registry/component-manifest.schema.json'));
const contracts = readJson(path.join(skeleton, 'app-shell/A01_view/contracts/components.json')).components;
const catalog = readJson(path.join(a10, 'registry/catalog.json'));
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

/* 组件体系单一源对账（P1-B）：A01 headless 清单（27）↔ A10 标准组件清单（manifest 唯一源，11）
   - 同名 headless 组件须有 A10 清单；
   - 不同名的 headless 组件必须在 registry/headless-adapters.json 登记（mapped 或 headlessOnly），未登记即红（防两套体系再次失联）；
   - mapped / headlessOnly / a10Only 条目双向无孤儿、目标真实存在。 */
let reconciliation = null;
{
  const headlessPath = path.join(skeleton, 'app-shell/A01_view/contracts/headless-components.json');
  const adaptersPath = path.join(a10, 'registry/headless-adapters.json');
  if (!fs.existsSync(headlessPath)) errors.push('缺 A01 headless 组件清单 contracts/headless-components.json');
  else if (!fs.existsSync(adaptersPath)) errors.push('缺组件体系对账表 registry/headless-adapters.json（headless 与 A10 清单必须对账）');
  else {
    const headless = Object.keys(readJson(headlessPath).components || {});
    const adapters = readJson(adaptersPath);
    const a10Names = new Set(entries.map((e) => e.component));
    const mapped = adapters.mapped || {};
    const only = adapters.headlessOnly || {};
    const a10Only = adapters.a10Only || [];
    for (const n of headless) {
      if (a10Names.has(n)) continue;
      if (mapped[n]) { if (!a10Names.has(mapped[n])) errors.push(`headless-adapters: ${n} 映射目标 ${mapped[n]} 不在 A10 清单`); continue; }
      const reg = only[n];
      if (!reg) errors.push(`headless 组件 ${n} 既无 A10 标准清单也未在 registry/headless-adapters.json 登记归类（两套组件体系失联）`);
      else if (!['headless-only', 'planned'].includes(reg.status) || !reg.reason) errors.push(`headless-adapters: ${n} 需 status=headless-only|planned 且有 reason`);
    }
    for (const n of Object.keys(mapped)) if (!headless.includes(n)) errors.push(`headless-adapters: mapped 条目 ${n} 不在 headless 清单`);
    for (const n of Object.keys(only)) if (!headless.includes(n)) errors.push(`headless-adapters: headlessOnly 条目 ${n} 不在 headless 清单`);
    for (const it of a10Only) if (!a10Names.has(it.component)) errors.push(`headless-adapters: a10Only 条目 ${it.component} 不在 A10 清单`);
    const covered = new Set([...Object.keys(mapped), ...Object.keys(only)]);
    reconciliation = { headless: headless.length, a10: a10Names.size, unmapped: headless.filter((n) => !a10Names.has(n) && !covered.has(n)).length };
  }
}

/* 零容忍：任何组件目录缺清单、A01 契约缺 manifestRef 直接红（无白名单、无存量基线） */
const missing = componentsWithoutManifest(skeleton);
for (const component of missing) {
  errors.push(`组件目录 A10/components/${component} 缺 manifest.json（零容忍：任何组件都必须登记清单与护照）`);
}
for (const [name, contract] of Object.entries(contracts)) {
  if (contract.manifestRef) continue;
  const hasManifest = entries.some((e) => e.component === name);
  errors.push(`A01 components.json 的 ${name} ${hasManifest ? '已有 A10 清单' : '缺 manifestRef'}：组件必须接入 A10 清单（零容忍）`);
}

if (errors.length) {
  console.error(`\n✗ R-CN-25 组件清单单一源未通过（${errors.length} 项）：`);
  for (const e of errors.slice(0, 40)) console.error(' - ' + e);
  if (errors.length > 40) console.error(` ... 其余 ${errors.length - 40} 项省略`);
  process.exit(1);
}
console.log(`✓ R-CN-25 组件清单单一源：${entries.length} 份清单符合 schema/契约/护照/目录投影；缺清单组件 ${missing.length}（零容忍）${reconciliation ? `；headless↔A10 对账 ${reconciliation.headless}↔${reconciliation.a10}（未登记 ${reconciliation.unmapped}）` : ''}`);
