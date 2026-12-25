#!/usr/bin/env node
// 门禁 R-ARCH-08：系统自描述（门牌）与项目能力选用声明（项目为主体、平台系统按需选用，ADR-0047）
//   1) 15 个 System 的 platform/<system>/README.md 与 catalog-info.yaml 必须存在且与 catalog.json 投影逐字节一致（漂移即红→重跑 software-catalog 生成器）
//   2) 所有项目都必须在 project.json 声明 systems（缺字段/空数组=红，不允许静默绕过）：
//      源码（不含 tests/ 与 out/ 等）中 #层码 别名引用的层（或 #platform/<system> 系统门面），其所属 System 必须在 systems 中；
//      runtime: host（含缺省）视为项目选用 host 系统的通用宿主能力，systems 必须包含 host；
//      声明了却未被使用的 System 须在 systemReservations 写明理由，否则要求删除声明保持最小；
//   3) 实验性系统（catalog lifecycle=experimental）必须在 project.json.experimentalAcknowledgements 给出非空理由；
//      ack 每个键必须是 systems 已声明且确为 experimental 的系统，多写/写错报错（ADR-0048/R-ARCH-11）。
// 真源：governance/J02_docs/software-catalog/catalog.json；生成器：delivery/I01_build/generators/software-catalog/build.mjs
// 用法：node governance/J03_rules/门禁/检查系统装配.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { indexCatalog, consumerMap, renderSystemReadme, renderSystemCatalogInfo } from '../../../delivery/I01_build/generators/software-catalog/build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../../..'); // platform/
const repoRoot = path.dirname(root);
const catalogFile = path.join(root, 'governance/J02_docs/software-catalog/catalog.json');
const catalog = JSON.parse(fs.readFileSync(catalogFile, 'utf8'));
const idx = indexCatalog(catalog);
const rev = consumerMap(idx.systems);
const errors = [];

/* 1) 系统门牌：README.md + catalog-info.yaml 与 catalog.json 投影一致 */
const layerToSystem = new Map();
for (const c of idx.components) layerToSystem.set(c.spec.layer, c.spec.system);
for (const s of idx.systems) {
  const name = s.metadata.name;
  const sysDir = path.join(root, name);
  const wants = [
    ['README.md', renderSystemReadme(s, idx, rev)],
    ['catalog-info.yaml', renderSystemCatalogInfo(s, idx)],
  ];
  for (const [file, want] of wants) {
    /* governance/README.md 是人工编写的治理唯一入口导航（非软件目录投影），由治理文档门禁校验。 */
    if (name === 'governance' && file === 'README.md') continue;
    const abs = path.join(sysDir, file);
    if (!fs.existsSync(abs)) { errors.push(`${name}/${file} 缺失（系统门牌未生成；重跑 software-catalog 生成器）`); continue; }
    if (fs.readFileSync(abs, 'utf8') !== want) errors.push(`${name}/${file} 与 catalog.json 投影不一致（被手改或过期；重跑 software-catalog 生成器）`);
  }
}

/* 2) 项目装配声明：用到的层所属 System 必须在 project.json.systems；声明未使用须写预留理由 */
const SKIP_DIRS = new Set(['node_modules', 'out', 'dist', 'tests', 'data', 'assets', 'output', '.local', 'docs', 'absorbed']);
const LAYER_IMPORT_RE = /(?:^|[\s;])(?:import|export)\s+(?:[^'";]*?\s+from\s+)?['"]#([a-j]\d{2})(?:\/[^'"]*)?['"]|\bimport\s*\(\s*['"]#([a-j]\d{2})(?:\/[^'"]*)?['"]/gm;
// 系统门面引用：覆盖 import { view as appShellView } from '#platform/app-shell' 等命名/别名导入（含多行）与动态 import
const SYSTEM_IMPORT_RE = /(?:^|[\s;])(?:import|export)\s+(?:[^'";]*?\s+from\s+)?['"]#platform\/([a-z0-9-]+)['"]|\bimport\s*\(\s*['"]#platform\/([a-z0-9-]+)['"]/gm;
function scanProjectUsage(projectDir) {
  const used = new Map(); // system -> Set(layer)
  const unknown = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!e.name.endsWith('.mjs') || e.name.endsWith('.test.mjs')) continue;
      const text = fs.readFileSync(p, 'utf8');
      for (const m of text.matchAll(LAYER_IMPORT_RE)) {
        const code = '#' + (m[1] || m[2]).toUpperCase();
        const layer = code.slice(1);
        const sys = layerToSystem.get(layer);
        if (!sys) { unknown.push(`${path.relative(repoRoot, p)} 引入未知层别名 ${code}`); continue; }
        if (!used.has(sys)) used.set(sys, new Set());
        used.get(sys).add(layer);
      }
      for (const m of text.matchAll(SYSTEM_IMPORT_RE)) {
        const sys = m[1] || m[2];
        if (!systemNames.has(sys)) { unknown.push(`${path.relative(repoRoot, p)} 引入未知系统门面 #platform/${sys}`); continue; }
        if (!used.has(sys)) used.set(sys, new Set());
        used.get(sys).add(`#platform/${sys}`);
      }
    }
  })(projectDir);
  return { used, unknown };
}

const projectsDir = path.join(repoRoot, 'projects');
const projects = fs.existsSync(projectsDir)
  ? fs.readdirSync(projectsDir, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(projectsDir, e.name, 'project.json'))).map((e) => e.name).sort()
  : [];
const systemNames = new Set(idx.systems.map((s) => s.metadata.name));
const systemByName = new Map(idx.systems.map((s) => [s.metadata.name, s]));
const enforced = [];
for (const id of projects) {
  const pjFile = path.join(projectsDir, id, 'project.json');
  let pj;
  try { pj = JSON.parse(fs.readFileSync(pjFile, 'utf8')); } catch { errors.push(`projects/${id}/project.json 不是合法 JSON`); continue; }
  enforced.push(id);
  if (!Array.isArray(pj.systems) || pj.systems.some((x) => typeof x !== 'string' || !x)) { errors.push(`projects/${id}/project.json 缺少合法的 systems 数组（所有项目必须声明实际使用的 System，禁止静默绕过）`); continue; }
  const declared = pj.systems;
  const declSet = new Set(declared);
  if (declSet.size !== declared.length) errors.push(`projects/${id}/project.json 的 systems 有重复项`);
  for (const s of declared) if (!systemNames.has(s)) errors.push(`projects/${id}/project.json 声明了未登记 System：${s}`);
  const reservations = pj.systemReservations && typeof pj.systemReservations === 'object' && !Array.isArray(pj.systemReservations) ? pj.systemReservations : {};
  for (const k of Object.keys(reservations)) if (!declSet.has(k)) errors.push(`projects/${id}/project.json 的 systemReservations 含未声明 System：${k}`);

  /* 实验性系统选用确认（ADR-0048/R-ARCH-11）：声明的 experimental 系统须有非空理由；ack 键须为已声明且确为 experimental，多写/写错报错 */
  const ack = pj.experimentalAcknowledgements;
  const ackObj = ack && typeof ack === 'object' && !Array.isArray(ack) ? ack : null;
  if (ack !== undefined && !ackObj) errors.push(`projects/${id}/project.json experimentalAcknowledgements 必须是对象（系统名 → 非空字符串理由）`);
  if (ackObj) {
    for (const [sys, reason] of Object.entries(ackObj)) {
      const def = systemByName.get(sys);
      if (!declSet.has(sys)) errors.push(`projects/${id}/project.json experimentalAcknowledgements.${sys} 必须对应 systems 中已声明的系统（多写/写错均不允许）`);
      else if (!def || def.spec?.lifecycle !== 'experimental') errors.push(`projects/${id}/project.json experimentalAcknowledgements.${sys} 只能确认 lifecycle=experimental 的系统（该系统当前为 ${def?.spec?.lifecycle ?? '未登记'}）`);
      if (typeof reason !== 'string' || !reason.trim()) errors.push(`projects/${id}/project.json experimentalAcknowledgements.${sys} 的理由必须是非空字符串`);
    }
  }
  for (const sys of declared) {
    const def = systemByName.get(sys);
    if (def?.spec?.lifecycle === 'experimental' && ackObj?.[sys] === undefined) {
      errors.push(`projects/${id} 声明了实验性系统 ${sys}（lifecycle=experimental），必须在 project.json.experimentalAcknowledgements.${sys} 写明非空选用理由（ADR-0048/R-ARCH-11）`);
    }
  }

  const { used, unknown } = scanProjectUsage(path.join(projectsDir, id));
  errors.push(...unknown);
  const runtime = pj.runtime ?? 'host';
  if (runtime === 'host') {
    if (!declSet.has('host')) errors.push(`projects/${id} 使用 host 运行形态（runtime 缺省即 host），即选用了 host 系统的通用宿主能力，但 project.json.systems 未声明 host`);
    if (!used.has('host')) used.set('host', new Set(['runtime:host']));
  }
  for (const [sys, layers] of used) {
    if (!declSet.has(sys)) errors.push(`projects/${id} 源码使用了 ${[...layers].sort().map((l) => (l.startsWith('#') ? l : '#' + l.toLowerCase())).join('、')}（属 ${sys}），但 project.json.systems 未声明 ${sys}`);
  }
  for (const sys of declared) {
    if (used.has(sys)) continue;
    const reason = reservations[sys];
    if (typeof reason !== 'string' || !reason.trim()) errors.push(`projects/${id}/project.json 声明了未使用的 System ${sys}：请删除声明，或在 systemReservations.${sys} 写明预留理由`);
  }
}

if (errors.length) {
  console.error(`系统装配检查失败（${errors.length} 项）：\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log(`系统装配检查通过：15 个系统门牌（README.md + catalog-info.yaml）与 catalog.json 投影一致；全部 ${enforced.length} 个项目（${enforced.join('、')}）均已声明选用的 systems（含 runtime:host ⇒ host）且与实际引用一致。`);
