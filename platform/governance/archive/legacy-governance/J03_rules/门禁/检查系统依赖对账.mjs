#!/usr/bin/env node
// 门禁 R-ARCH-15：系统依赖双向对账（报告型 / 基线只增判红）
//   对 catalog.json 里每个 System 声明的 dependsOn（架构意图）与平台源码里真实的
//   `#层码` 跨系统引用（实现事实）做双向核对：
//     方向 A「声明未引用」：dependsOn 声明了 T，但 S 的层源码没有任何 import 指向 T 的层。
//     方向 B「引用未声明」：S 的层源码 import 了 T 的层，但 S 的 dependsOn 没有声明 T。
//   真源：governance/J02_docs/software-catalog/catalog.json（dependsOn + Component 归位）。
//
// 用法：
//   node governance/J03_rules/门禁/检查系统依赖对账.mjs              # 默认=报告模式，退出 0
//   node governance/J03_rules/门禁/检查系统依赖对账.mjs --report     # 显式报告模式，退出 0
//   node governance/J03_rules/门禁/检查系统依赖对账.mjs --strict     # 出现基线之外的新偏差才退出 1
//
// 口径说明（为什么是基线而不是硬相等）：
//   dependsOn 是架构层的「战略依赖意图」声明，并非逐条 import 的镜像；平台里存在三类
//   结构性、已被其它规则认可的跨系统引用，它们不计入「应声明」的强约束，而是纳入基线：
//     1. 共享协议层 B07/D08（contracts）——R-ARCH-04「B07 协议与契约共享」，任何层可引用；
//     2. 装配根 C05（host）——总则「唯一允许认识所有层的地方（只接线）」；
//     3. 其余跨系统实现引用与架构意图声明的粒度差（声明为粗粒度、实现为细粒度）。
//   因此本门禁默认只出报告（供观察），--strict 下仅对「基线之外新增的系统对」判红，做到
//   已知偏差可解释、未知漂移可拦截。新增/消解偏差后，同步更新下方 BASELINE 常量。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../../../..'); // platform/
const repoRoot = path.dirname(platformRoot);
const catalogFile = path.join(platformRoot, 'governance/J02_docs/software-catalog/catalog.json');

const strict = process.argv.includes('--strict');

/* 已知偏差基线：当前 dependsOn 与真实 import 的双向差集（"source -> target"）。
   --strict 下，只有出现不在此集合中的新偏差才判红；基线内偏差只报告不判红。 */
const BASELINE = {
  declaredOnly: [
    'data -> resource-engine',
    'client-runtime -> design-system',
    'client-runtime -> contracts',
    'integration -> contracts',
    'delivery -> contracts',
    'quality -> governance',
    'developer-portal -> governance',
    'ai-platform -> cross-cutting',
  ],
  actualOnly: [
    'ai-platform -> contracts',
    'app-shell -> client-runtime',
    'app-shell -> contracts',
    'cross-cutting -> contracts',
    'design-system -> app-shell',
    'design-system -> client-runtime',
    'governance -> contracts',
    'governance -> data',
    'governance -> resource-engine',
    'host -> ai-platform',
    'host -> app-shell',
    'host -> cross-cutting',
    'host -> data',
    'host -> design-system',
    'host -> iam',
    'host -> integration',
    'host -> resource-engine',
    'iam -> host',
    'quality -> client-runtime',
    'resource-engine -> cross-cutting',
    'resource-engine -> design-system',
  ],
};
const baseA = new Set(BASELINE.declaredOnly);
const baseB = new Set(BASELINE.actualOnly);

/* 扫描口径与 R-ARCH-08 检查系统装配.mjs 一致：跳过测试/生成物/资源目录，只看源文件。 */
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'output', 'absorbed', 'out', 'tests', 'data', 'assets']);
const SOURCE_EXT = new Set(['.mjs', '.js', '.cjs', '.ts', '.tsx']);
const IMPORT_RE = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]#([a-j]\d{2})(?:\/[^'"]*)?['"]|\bimport\s*\(\s*['"]#([a-j]\d{2})(?:\/[^'"]*)?['"]/g;

function readCatalog() {
  const cat = JSON.parse(fs.readFileSync(catalogFile, 'utf8'));
  const layerToSystem = new Map();
  for (const e of cat.entities) if (e.kind === 'Component') layerToSystem.set(e.spec.layer, e.spec.system);
  const declared = new Map();
  for (const s of cat.entities.filter((e) => e.kind === 'System')) {
    declared.set(s.metadata.name, new Set((s.spec.dependsOn || []).map((r) => String(r).replace(/^system:kaiwu\//, ''))));
  }
  return { cat, layerToSystem, declared };
}

/* 平台根下的一级目录（= 系统目录名），用于把每条 import 归属到来源系统。 */
function systemDirs() {
  const names = new Set();
  for (const e of fs.readdirSync(platformRoot, { withFileTypes: true })) {
    if (e.isDirectory() && fs.existsSync(path.join(platformRoot, e.name, 'README.md'))) names.add(e.name);
  }
  return names;
}

function sourceSystemOf(absFile, sysNames) {
  const parts = path.relative(platformRoot, absFile).split(path.sep);
  return parts.find((p) => sysNames.has(p)) || null;
}

/* 扫描 platform/** 的跨系统 #层码 引用；返回 Map<"S -> T", Set<层码>>。 */
function scanActual(layerToSystem, sysNames) {
  const edges = new Map();
  function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!SOURCE_EXT.has(path.extname(e.name))) continue;
      const srcSys = sourceSystemOf(p, sysNames);
      if (!srcSys) continue;
      const text = fs.readFileSync(p, 'utf8');
      for (const m of text.matchAll(IMPORT_RE)) {
        const code = '#' + (m[1] || m[2]).toUpperCase();
        const target = layerToSystem.get(code.slice(1));
        if (!target || target === srcSys) continue;
        const key = `${srcSys} -> ${target}`;
        if (!edges.has(key)) edges.set(key, new Set());
        edges.get(key).add(code);
      }
    }
  }
  walk(platformRoot);
  return edges;
}

function reasonForActual(key, layers) {
  const [, target] = key.split(' -> ');
  const codes = [...layers];
  if (codes.every((c) => c === '#B07' || c === '#D08')) return '共享协议层 B07/D08（R-ARCH-04：任何层可引用）';
  if (key.startsWith('host -> ')) return '装配根 C05 统一接线（总则：唯一允许认识所有层）';
  if (target === 'contracts') return '共享协议系统 contracts';
  return '跨系统实现引用（声明为粗粒度架构意图，基线接受）';
}
function reasonForDeclared() {
  return '架构意图声明：该依赖由上层编排/接口消费表达，源码无直接 #层码 引用（基线接受）';
}

function main() {
  const { layerToSystem, declared } = readCatalog();
  const sysNames = systemDirs();
  const actual = scanActual(layerToSystem, sysNames);

  const declaredEdges = new Set();
  for (const [s, targets] of declared) for (const t of targets) declaredEdges.add(`${s} -> ${t}`);

  const aligned = [...declaredEdges].filter((k) => actual.has(k)).sort();
  const declaredOnly = [...declaredEdges].filter((k) => !actual.has(k)).sort(); // 方向 A
  const actualOnly = [...actual.keys()].filter((k) => !declaredEdges.has(k)).sort(); // 方向 B

  const out = [];
  out.push('R-ARCH-15 系统依赖双向对账报告');
  out.push(`- 声明依赖（dependsOn）${declaredEdges.size} 条 / 实际跨系统引用 ${actual.size} 条 / 双向一致 ${aligned.length} 条`);
  out.push(`- 方向 A 声明未引用 ${declaredOnly.length} 条 / 方向 B 引用未声明 ${actualOnly.length} 条`);
  out.push('');
  out.push('【双向一致】');
  out.push(aligned.length ? aligned.map((k) => `  ✓ ${k}`).join('\n') : '  （无）');
  out.push('');
  out.push('【方向 A · 声明未引用】（dependsOn 有、源码无直接 import）');
  out.push(declaredOnly.length ? declaredOnly.map((k) => `  · ${k} — ${reasonForDeclared()}`).join('\n') : '  （无）');
  out.push('');
  out.push('【方向 B · 引用未声明】（源码 import、dependsOn 未列）');
  out.push(actualOnly.length ? actualOnly.map((k) => `  · ${k} [${[...actual.get(k)].sort().join(',')}] — ${reasonForActual(k, actual.get(k))}`).join('\n') : '  （无）');
  out.push('');
  out.push(`【基线】方向 A ${baseA.size} 条 / 方向 B ${baseB.size} 条（详见脚本 BASELINE 常量；已知偏差，可解释、不判红）`);

  const newA = declaredOnly.filter((k) => !baseA.has(k));
  const newB = actualOnly.filter((k) => !baseB.has(k));
  const resolvedA = [...baseA].filter((k) => !declaredOnly.includes(k));
  const resolvedB = [...baseB].filter((k) => !actualOnly.includes(k));

  if (newA.length || newB.length) {
    out.push('');
    out.push(`基线之外的新偏差：方向 A ${newA.length} 条 / 方向 B ${newB.length} 条`);
    for (const k of newA) out.push(`  ✗ [A] ${k}`);
    for (const k of newB) out.push(`  ✗ [B] ${k}`);
    out.push('处理：确认是合理依赖则把它加入 dependsOn，或核实为已知偏差后同步 BASELINE 常量。');
  } else {
    out.push('');
    out.push('基线之外无新偏差。' + (resolvedA.length || resolvedB.length
      ? ` 已消解基线项 ${resolvedA.length + resolvedB.length} 条，可从 BASELINE 常量移除。`
      : ''));
  }

  console.log(out.join('\n'));

  if (strict && (newA.length || newB.length)) {
    console.error(`\n✗ 系统依赖对账失败：基线之外新增 ${newA.length + newB.length} 条偏差（R-ARCH-15 --strict）`);
    process.exit(1);
  }
  console.log(`\n系统依赖对账通过（${strict ? 'strict' : 'report'} 模式）：declared ${declaredEdges.size} / actual ${actual.size} / aligned ${aligned.length} / A ${declaredOnly.length} / B ${actualOnly.length} / 新偏差 ${newA.length + newB.length}。`);
}

main();
