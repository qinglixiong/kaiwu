#!/usr/bin/env node
// R-CN-27 表格标准内化与清洁室边界（S42 生效）
//   1) 表格清单 provenance 必须是 internalized/internal，且与内化登记 table-standard 一致
//   2) A10 表格目录不得包含第三方许可/源码文件（clean-room 成品边界）
//   3) 能力矩阵三态封闭、supported 必有预览、planned/unsupported 不得有预览；首期不伪装 grid 导航
//   4) A05 表格纯内核与 A03/A02/A01/A08 表格适配不得导入第三方表格库、框架或 Node 内建
//   5) 仓库依赖清单不得出现外部表格包
// 用法：node governance/J03_rules/门禁/检查表格内化.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../../../..');
const repoRoot = path.resolve(skeleton, '..');
const errors = [];
const rel = (p) => path.relative(repoRoot, p).replaceAll(path.sep, '/');
const read = (p) => fs.readFileSync(p, 'utf8');
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const BANNED_PACKAGES = [
  'ag-grid-community',
  'ag-grid-enterprise',
  'ag-grid-angular',
  'ag-grid-react',
  'ag-grid-vue',
  'ag-grid-vue3',
  '@mui/x-data-grid',
  '@mui/x-data-grid-pro',
  '@mui/x-data-grid-premium',
  '@tanstack/table-core',
  '@tanstack/react-table',
  '@tanstack/vue-table',
  '@tanstack/solid-table',
  '@tanstack/svelte-table',
];
const BANNED_PREFIXES = ['ag-grid', '@mui/x-data-grid', '@tanstack/react-table', '@tanstack/vue-table', '@tanstack/solid-table', '@tanstack/svelte-table', '@tanstack/table'];
const FORBIDDEN_WORDS = /\b(document|window|navigator|HTMLElement|customElements|localStorage|react|react-dom|vue|preact|svelte|solid-js|@angular|lit|jquery)\b/i;
const isBannedSpec = (spec) =>
  BANNED_PACKAGES.includes(spec) || BANNED_PREFIXES.some((p) => spec === p || spec.startsWith(p + '/'));

const tableDir = path.join(skeleton, 'design-system/A10_design_system/components/table/default');
const manifestFile = path.join(tableDir, 'manifest.json');
const regFile = path.join(skeleton, 'governance/J02_docs/内化登记.json');
const contractFile = path.join(skeleton, 'client-runtime/A05_compute/contracts/table.md');
if (!fs.existsSync(manifestFile)) {
  console.error('✗ 缺少表格清单：' + rel(manifestFile));
  process.exit(1);
}
if (!fs.existsSync(contractFile)) errors.push(`缺少 A05 表格内核契约：${rel(contractFile)}`);
const manifest = JSON.parse(read(manifestFile));

/* 1) provenance 与内化登记一致 */
const prov = manifest.provenance || {};
if (prov.origin !== 'internalized') errors.push(`清单 provenance.origin 须为 internalized，实际 ${prov.origin || '（空）'}`);
if (prov.license !== 'internal') errors.push(`清单 provenance.license 须为 internal，实际 ${prov.license || '（空）'}`);
if (!prov.source || !prov.notes) errors.push('清单 provenance 缺 source/notes（需写明公开文档对标范围与许可边界）');

let regEntry = null;
if (!fs.existsSync(regFile)) errors.push('缺少内化登记：governance/J02_docs/内化登记.json');
else {
  const reg = JSON.parse(read(regFile));
  regEntry = (reg.entries || []).find((e) => e.name === 'table-standard');
  if (!regEntry) errors.push('内化登记缺少 table-standard 条目');
  else {
    if (regEntry.status !== 'active') errors.push(`内化登记 table-standard.status 须为 active，实际 ${regEntry.status}`);
    if (regEntry.depth !== 'refactor') errors.push(`内化登记 table-standard.depth 须为 refactor（clean-room），实际 ${regEntry.depth}`);
    if (!regEntry.license_spdx) errors.push('内化登记 table-standard 缺 license_spdx');
    const iso = regEntry.isolation || {};
    if (!Array.isArray(iso.kernel_layers) || !iso.kernel_layers.includes('A05')) errors.push('内化登记 table-standard.isolation.kernel_layers 须包含 A05（端侧纯计算内核）');
    if (!iso.port_contract || !fs.existsSync(path.join(skeleton, iso.port_contract))) errors.push(`内化登记 table-standard.isolation.port_contract 不存在：${iso.port_contract || '（空）'}`);
    if (!Array.isArray(iso.forbidden_imports) || !iso.forbidden_imports.length) errors.push('内化登记 table-standard.isolation.forbidden_imports 不能为空');
    else for (const p of BANNED_PACKAGES) {
      if (!iso.forbidden_imports.includes(p)) errors.push(`内化登记 table-standard.isolation.forbidden_imports 缺禁入包 ${p}`);
    }
    if (!iso.verify_command || !iso.verify_command.includes('检查表格内化.mjs')) errors.push('内化登记 table-standard.isolation.verify_command 须指向 检查依赖方向.mjs 与 检查表格内化.mjs');
    const srcText = JSON.stringify(regEntry.source || {});
    for (const kw of ['公开文档', 'APG', 'WCAG']) {
      if (!srcText.includes(kw)) errors.push(`内化登记 table-standard.source 须声明公开文档/行为对标范围（缺关键词：${kw}）`);
    }
  }
}

/* 2) 组件目录清洁室文件边界 */
if (!fs.existsSync(tableDir)) errors.push(`缺少 A10 表格目录：${rel(tableDir)}`);
else {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(tableDir)) {
    const base = path.basename(f).toLowerCase();
    if (/^(license|licence|copying|notice)(\.|$)/.test(base) || /\.(license|licence)$/.test(base)) {
      errors.push(`表格组件目录含第三方许可/声明文件：${rel(f)}（clean-room 成品不得携带外部许可文件）`);
    }
    if (/vendor|third[_-]?party/i.test(rel(f))) errors.push(`表格组件目录出现 vendor/第三方命名文件：${rel(f)}`);
    if (/\.(ts|tsx|vue|svelte|jsx)$/.test(base)) errors.push(`表格组件目录出现外部宿主源码文件：${rel(f)}`);
  }
}

/* 3) 能力矩阵诚实三态与预览覆盖 */
const caps = manifest.capabilityMatrix || {};
const statuses = new Set(['supported', 'planned', 'unsupported']);
const counts = { supported: 0, planned: 0, unsupported: 0 };
for (const [key, status] of Object.entries(caps)) {
  if (!statuses.has(status)) errors.push(`能力矩阵 ${key} 状态非法：${status}（只允许 supported/planned/unsupported）`);
  else counts[status]++;
}
if (!counts.supported) errors.push('能力矩阵至少需有 supported 能力');
const previews = manifest.previews || [];
const previewIds = new Set(previews.map((p) => p.id));
if (previewIds.size !== previews.length) errors.push('清单 previews 存在重复 id');
const previewCaps = new Set(previews.map((p) => p.capability));
for (const p of previews) {
  if (!p.capability) errors.push(`preview ${p.id} 缺 capability 归属`);
  else if (caps[p.capability] !== 'supported') errors.push(`preview ${p.id} 引用了非 supported 能力：${p.capability}`);
}
for (const [key, status] of Object.entries(caps)) {
  if (status === 'supported' && !previewCaps.has(key)) errors.push(`supported 能力 ${key} 缺清单预览`);
  if ((status === 'planned' || status === 'unsupported') && previewCaps.has(key)) errors.push(`${status} 能力 ${key} 不得有预览（不得伪装已实现）`);
}
if (manifest.a11y?.apg !== 'table') errors.push(`清单 a11y.apg 应为 table（首期仅原生 table 语义），实际 ${manifest.a11y?.apg || '（空）'}`);
if (caps['a11y.grid-navigation'] !== 'planned') errors.push(`首期 APG grid 二维方向键导航须标 planned，实际 ${caps['a11y.grid-navigation'] || '（未登记）'}`);
for (const key of ['row.grouping', 'row.aggregation', 'row.pivoting', 'tree.data', 'virtualization.row', 'virtualization.column', 'editing.cell']) {
  if (caps[key] === 'supported' && !previewCaps.has(key)) errors.push(`高级能力 ${key} 标记 supported 但无预览`);
}

/* 4) 分层隔离：A05 表格纯内核 + A03/A02/A01/A08 表格适配 */
const importRe = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
function scanImports(dir, { label, allowAliases = false, noDom = false }) {
  if (!fs.existsSync(dir)) { errors.push(`缺少表格实现目录：${rel(dir)}`); return; }
  const files = fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? [] : [path.join(dir, e.name)])).filter((f) => /\.(mjs|js)$/.test(f));
  if (!files.length) errors.push(`${label} 目录无实现文件：${rel(dir)}`);
  for (const f of files) {
    const src = stripComments(read(f));
    let m;
    while ((m = importRe.exec(src))) {
      const spec = m[1] ?? m[2];
      if (isBannedSpec(spec)) errors.push(`${rel(f)} 导入了禁止的第三方表格包：${spec}`);
      else if (spec.startsWith('.')) continue;
      else if (allowAliases && /^#a\d{2}$/.test(spec)) continue;
      else errors.push(`${rel(f)} 存在不允许的导入：${spec}（${label} 只允许相对路径${allowAliases ? '与 #aXX 层别名' : ''}）`);
    }
    if (src.includes('node:')) errors.push(`${rel(f)} 引用 node: 内建（${label} 不得依赖 Node）`);
    for (const pkg of ['ag-grid', '@mui/x-data-grid', '@tanstack/table', '@tanstack/react-table', '@tanstack/vue-table']) {
      if (src.includes(pkg)) errors.push(`${rel(f)} 源码出现禁止的外部表格库引用：${pkg}`);
    }
    if (FORBIDDEN_WORDS.test(src)) errors.push(`${rel(f)} 源码出现框架/DOM 全局词（${label} 不得绑定宿主）`);
    if (noDom && /\b(document|window|HTMLElement)\b/.test(src)) errors.push(`${rel(f)} 触碰 DOM 全局（${label} 应为纯计算）`);
  }
}
scanImports(path.join(skeleton, 'client-runtime/A05_compute/src/table'), { label: 'A05 表格纯内核', noDom: true });
scanImports(path.join(skeleton, 'client-runtime/A05_compute/src'), { label: 'A05 层公开面' });
for (const [p, label] of [
  ['client-runtime/A03_state/src/table-state.mjs', 'A03 表格状态 reducer'],
  ['design-system/A02_interaction/src/table.mjs', 'A02 表格无头控制器'],
  ['app-shell/A01_view/src/table.mjs', 'A01 声明式 Table'],
  ['design-system/A08_rendering/src/table-dom.mjs', 'A08 原生 DOM 绑定'],
]) {
  const file = path.join(skeleton, p);
  if (!fs.existsSync(file)) { errors.push(`缺少 ${label}：${rel(file)}`); continue; }
  const src = stripComments(read(file));
  let m;
  const re = new RegExp(importRe.source, 'g');
  while ((m = re.exec(src))) {
    const spec = m[1] ?? m[2];
    if (isBannedSpec(spec)) errors.push(`${rel(file)} 导入了禁止的第三方表格包：${spec}`);
    else if (spec.startsWith('.') || /^#a\d{2}$/.test(spec)) continue;
    else errors.push(`${rel(file)} 存在不允许的导入：${spec}（${label} 只允许相对路径与 #aXX 层别名）`);
  }
  if (src.includes('node:')) errors.push(`${rel(file)} 引用 node: 内建（${label} 不得依赖 Node）`);
  for (const pkg of ['ag-grid', '@mui/x-data-grid', '@tanstack/table', '@tanstack/react-table', '@tanstack/vue-table']) {
    if (src.includes(pkg)) errors.push(`${rel(file)} 源码出现禁止的外部表格库引用：${pkg}`);
  }
}

/* 5) 仓库依赖清单不得出现外部表格包 */
const pkgFiles = [path.join(repoRoot, 'package.json'), path.join(skeleton, 'package.json')].filter((f) => fs.existsSync(f));
for (const f of pkgFiles) {
  let pkg;
  try { pkg = JSON.parse(read(f)); } catch { errors.push(`package.json 解析失败：${rel(f)}`); continue; }
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    for (const name of Object.keys(pkg[field] || {})) {
      if (isBannedSpec(name)) errors.push(`${rel(f)} ${field} 含外部表格包：${name}（违反清洁室内化边界）`);
    }
  }
}

if (errors.length) {
  console.error(`\n✗ R-CN-27 表格标准内化与清洁室边界未通过（${errors.length} 项）：`);
  for (const e of errors.slice(0, 40)) console.error(' - ' + e);
  if (errors.length > 40) console.error(` ... 其余 ${errors.length - 40} 项省略`);
  process.exit(1);
}
console.log(`✓ R-CN-27 表格标准内化：${manifest.previews?.length || 0} 预览 / ${Object.keys(caps).length} 能力（${counts.supported} supported / ${counts.planned} planned / ${counts.unsupported} unsupported）；provenance 与内化登记一致；分层无外部依赖、组件目录无第三方许可文件`);
