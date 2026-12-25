#!/usr/bin/env node
// 门禁 R-ARCH-12：真实依赖图（ADR-0048 决策 4）
//   (a) 生成物一致：dependency-graph.json 与生成器导出函数现扫结果逐字节一致（等价 --check）。
//   (b) 系统边覆盖：每条 systemEdge（from→to）必须被源系统 from 的 spec.dependsOn（system:kaiwu/<to>）
//       或 spec.consumesApis 覆盖。consumesApis 按 API 实体归属解析：引用形如 api:<system>/<api>，
//       API 实体 metadata.name 即 "<system>/<api>"、spec.owner 为 "system:kaiwu/<system>"，
//       故以 API 实体 spec.owner 作为归属系统；API 实体缺失/引用无法解析时该 consumesApis 不能提供覆盖，
//       门禁如实判为未覆盖并在明细指出（不按引用前缀想当然）。
//   (c) 项目边门面边界：目标系统有门面（catalog 注解 kaiwu.dev/system-entry）时，项目别名必须是
//       #platform/<sys>，不得再用 #层码；无门面系统不得出现 #platform/<sys> 别名（只能走 #层码）。
// 用法：node platform/governance/J03_rules/门禁/检查依赖图.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDependencyGraph, renderDependencyGraph, buildIndex } from '../../../delivery/I01_build/generators/dependency-graph/build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../../../..');
const repoRoot = path.resolve(platformRoot, '..');
const catalogFile = path.join(platformRoot, 'governance/J02_docs/software-catalog/catalog.json');
const graphFile = path.join(platformRoot, 'governance/J02_docs/software-catalog/dependency-graph.json');

/* (a) 生成物文本与现扫结果不一致即红（缺文件同样红） */
export function diffArtifactText(diskText, freshText) {
  if (diskText === null || diskText === undefined) return ['缺生成物 governance/J02_docs/software-catalog/dependency-graph.json（重跑 dependency-graph 生成器）'];
  if (diskText !== freshText) return ['dependency-graph.json 与源码实况不一致（重跑 node platform/delivery/I01_build/generators/dependency-graph/build.mjs）'];
  return [];
}

/* (b) 系统边覆盖：dependsOn 直连 或 consumesApis 经 API owner 归属 */
export function evaluateSystemEdges(systemEdges, index) {
  const errors = [];
  let covered = 0;
  for (const edge of systemEdges) {
    const from = index.systemByName.get(edge.from);
    if (!from) { errors.push(`系统边 ${edge.from}→${edge.to}：源系统不在 catalog.json`); continue; }
    const declared = new Set(from.spec.dependsOn || []);
    let ok = declared.has(`system:kaiwu/${edge.to}`);
    if (!ok) ok = consumesApisCover(from, edge.to, index.apiOwner, errors);
    if (ok) covered++;
    else errors.push(`系统边 ${edge.from}→${edge.to}（${edge.count} 处 import）未被 ${edge.from} 的 dependsOn 或 consumesApis 覆盖：请在 catalog.json 补 dependsOn（system:kaiwu/${edge.to}）或可解析到该系统的 consumesApis`);
  }
  return { errors, covered };
}

function consumesApisCover(fromSystem, targetSystem, apiOwner, errors) {
  for (const ref of fromSystem.spec.consumesApis || []) {
    const apiName = String(ref).replace(/^api:/, '');
    const owner = apiOwner.get(apiName);
    if (owner === undefined) {
      errors.push(`系统边 ${fromSystem.metadata.name}→${targetSystem}：consumesApis 引用 ${ref} 无法解析到 API 实体（api:${apiName} 缺失），不能作为覆盖依据`);
      continue;
    }
    if (owner === targetSystem) return true;
  }
  return false;
}

/* (c) 项目边门面边界 */
export function evaluateProjectEdges(projectEdges, index) {
  const facadeSystems = new Set(index.systems
    .filter((s) => s.metadata.annotations?.['kaiwu.dev/system-entry'])
    .map((s) => s.metadata.name));
  const errors = [];
  let compliant = 0;
  for (const edge of projectEdges) {
    if (edge.alias.startsWith('#platform/')) {
      const sys = edge.alias.slice('#platform/'.length);
      if (!facadeSystems.has(sys)) {
        errors.push(`项目 ${edge.project} 使用 ${edge.alias}（${edge.count} 处），但 ${sys} 无系统门面（catalog 无 kaiwu.dev/system-entry）：无门面系统只能经 #层码 引用`);
        continue;
      }
      compliant++;
    } else {
      if (!edge.system) { errors.push(`项目 ${edge.project} 使用 ${edge.alias}：层码未在 catalog 归位，无法判定门面边界`); continue; }
      if (facadeSystems.has(edge.system)) {
        errors.push(`项目 ${edge.project} 对已开门面系统 ${edge.system} 使用层别名 ${edge.alias}（${edge.count} 处）：必须改用 #platform/${edge.system}（R-ARCH-10 门面边界）`);
        continue;
      }
      compliant++;
    }
  }
  return { errors, compliant, facadeCount: facadeSystems.size };
}

function main() {
  const fresh = buildDependencyGraph({ repoRoot });
  const freshText = renderDependencyGraph(fresh);
  const errors = [];
  let diskText = null;
  if (fs.existsSync(graphFile)) diskText = fs.readFileSync(graphFile, 'utf8');
  errors.push(...diffArtifactText(diskText, freshText));

  const catalog = JSON.parse(fs.readFileSync(catalogFile, 'utf8'));
  const index = buildIndex(catalog);
  const sysResult = evaluateSystemEdges(fresh.systemEdges, index);
  errors.push(...sysResult.errors);
  const projResult = evaluateProjectEdges(fresh.projectEdges, index);
  errors.push(...projResult.errors);

  if (errors.length) {
    console.error(`✗ 依赖图检查未通过（${errors.length} 项）：\n- ${errors.join('\n- ')}`);
    process.exit(1);
  }
  const s = fresh.summary;
  console.log(`✓ 依赖图检查通过：生成物与源码一致（层边 ${s.layerEdges} / 系统边 ${s.systemEdges} / 项目边 ${s.projectEdges}）；${sysResult.covered} 条系统边全部被 dependsOn/consumesApis 覆盖；${projResult.compliant} 条项目边门面边界合规（${projResult.facadeCount} 个门面系统）。`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
