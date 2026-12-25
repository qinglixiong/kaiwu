#!/usr/bin/env node
// 门禁：目录结构（R-DIR-01）
// 结构门禁随新口径同步改写（第 12 条），口径派生自 `准入定义.json`：
// platform/ 顶层白名单 = catalog 登记的 15 个 System 目录 ∪ 准入定义派生的封闭集合
//（platform.buckets 三桶 + platform.experimental + platform.inbox + governance + tools）；
// 旧 15 系统内部仍按 catalog 归位 Component（83 层）逐层校验，强度不变，新增顶层目录仍严格封闭判定。
// 用法：node governance/J03_rules/门禁/检查目录结构.mjs [--template|--self-test]
//   --template：母版模式，要求 83 层全部存在
//   --self-test：派生白名单与负例自测（任意新顶层目录判红、旧系统内部校验不降级）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../../..'); // platform/
const admissionDef = JSON.parse(fs.readFileSync(path.join(root, 'governance/J02_docs/准入定义.json'), 'utf8'));
const std = fs.readFileSync(path.join(root, 'governance/J02_docs/历史归档/分层标准-旧版-15-System-83-Layer.md'), 'utf8');
const codes = [...std.matchAll(/^\| ([A-J]\d{2}) \|/gm)].map(m => m[1]);
if (codes.length !== 83) {
  console.error(`层表解析到 ${codes.length} 行，期望 83；检查 governance/J02_docs/历史归档/分层标准-旧版-15-System-83-Layer.md §三`);
  process.exit(2);
}
const catFile = path.join(root, 'governance/J02_docs/software-catalog/catalog.json');
const catalog = JSON.parse(fs.readFileSync(catFile, 'utf8'));
const systems = new Set((catalog.entities || []).filter(e => e.kind === 'System').map(e => e.metadata?.name).filter(Boolean));
const compByLayer = new Map();
for (const e of catalog.entities || []) {
  if (e.kind !== 'Component') continue;
  const p = String(e.spec?.path || '');
  const m = p.match(/^platform\/([^/]+)\/([A-J]\d{2})_([a-z0-9_]+)$/);
  if (!m) continue;
  compByLayer.set(m[2], { system: m[1], dir: `${m[1]}/${m[2]}_${m[3]}`, path: p });
}
const baseOf = (p) => String(p).replace(/\/+$/, '').split('/').pop();
/* 新口径顶层目录封闭集合：三桶 + 两个隔离槽 + 治理目录均派生自 准入定义.json；tools 为资产拷源/校验工具位（固定封闭，不属资产桶） */
const admissionTopDirs = new Set([
  ...Object.keys(admissionDef.platform?.buckets ?? {}),
  baseOf(admissionDef.platform.experimental.path),
  baseOf(admissionDef.platform.inbox.path),
  ...(admissionDef.governance?.excluded?.paths ?? []).map(baseOf).filter((d) => d === 'governance'),
  'tools',
]);
const allowedTopDirs = new Set([...systems, ...admissionTopDirs]);

const topDirs = fs.readdirSync(root, { withFileTypes: true })
  .filter(e => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules')
  .map(e => e.name);

function checkTopDirs(dirs, allowed) {
  return dirs.filter(d => !allowed.has(d))
    .map(d => `顶层目录未登记：${d}/（platform/ 顶层只允许 catalog 登记的 15 个 System 目录与准入定义派生的新口径目录：${[...allowed].sort().join('、')}）`);
}

/* 旧 15 系统内部校验：层目录命名、层表登记、catalog 归位、README，强度不变 */
function checkSystemLayers(sysList, errors, resolveSys = (sys) => path.join(root, sys)) {
  const present = new Set();
  for (const sys of sysList) {
    const absSys = resolveSys(sys);
    for (const e of fs.readdirSync(absSys, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const l = e.name;
      const m = l.match(/^([A-J])(\d{2})_([a-z0-9_]+)$/);
      if (!m) { errors.push(`${sys}/${l}/ 不符合层目录命名（应为 层码_英文原词，如 A10_design_system）`); continue; }
      const code = m[1] + m[2];
      if (!codes.includes(code)) { errors.push(`${sys}/${l}/ 层码 ${code} 未登记进层表（分层标准.md §三）`); continue; }
      const expected = compByLayer.get(code);
      if (!expected) { errors.push(`${sys}/${l}/ 层 ${code} 未在 catalog.json 归位 Component`); continue; }
      if (expected.dir !== `${sys}/${l}`) { errors.push(`${sys}/${l}/ 与 catalog 归位不符（应为 ${expected.dir}/）`); continue; }
      present.add(code);
      if (!fs.existsSync(path.join(absSys, l, 'README.md'))) errors.push(`${sys}/${l}/ 缺少 README.md（运行 生成层卡.mjs 生成）`);
    }
  }
  return present;
}

const template = process.argv.includes('--template');
if (process.argv.includes('--self-test')) {
  const cases = [];
  const test = (name, ok) => { cases.push({ name, ok }); console.log(`  ${ok ? '✓' : '✗'} ${name}`); };
  test(`正例：新口径封闭集合由 准入定义.json 派生（${[...admissionTopDirs].sort().join('、')}）`,
    Object.keys(admissionDef.platform.buckets).every((d) => admissionTopDirs.has(d))
    && ['experimental', 'inbox', 'governance', 'tools'].every((d) => admissionTopDirs.has(d))
    && admissionTopDirs.size === 7);
  test('正例：15 System ∪ 新口径目录白名单覆盖当前 platform/ 顶层',
    systems.size === 15 && checkTopDirs(topDirs, allowedTopDirs).length === 0);
  test('反例：任意新顶层目录严格判红（不得放任）',
    checkTopDirs([...topDirs, 'utils', 'random_new_dir'], allowedTopDirs).length === 2);
  test('反例：白名单外目录不得混入',
    !allowedTopDirs.has('utils') && !allowedTopDirs.has('example') && !allowedTopDirs.has('tmp'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-dir-gate-'));
  try {
    fs.mkdirSync(path.join(tmp, 'iam'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'design-system', 'A10_rogue'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'design-system', 'A99_rogue'), { recursive: true });
    const legacyErrs = [];
    checkSystemLayers(['iam', 'design-system'], legacyErrs, (s) => path.join(tmp, s));
    test('反例：旧 15 系统内部层码/归位校验强度不变',
      legacyErrs.length === 2 && legacyErrs.some(e => e.includes('与 catalog 归位不符')) && legacyErrs.some(e => e.includes('未登记进层表')));
    const cleanErrs = [];
    checkSystemLayers(['iam'], cleanErrs, (s) => path.join(tmp, s));
    test('正例：旧系统内合规目录不误报', cleanErrs.length === 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  if (cases.every(c => c.ok)) { console.log(`目录结构门禁自测通过：${cases.length}/${cases.length}`); process.exit(0); }
  console.error(`目录结构门禁自测失败：${cases.filter(c => !c.ok).length}/${cases.length}`);
  process.exit(1);
}

const errors = checkTopDirs(topDirs, allowedTopDirs);
for (const s of systems) {
  if (!fs.existsSync(path.join(root, s))) errors.push(`缺少 System 目录：${s}/（catalog 已登记）`);
}
const present = checkSystemLayers(topDirs.filter(d => systems.has(d)), errors);
if (template || !!catalog) {
  const missing = codes.filter(c => !present.has(c));
  if (missing.length && template) errors.push(`缺少层目录：${missing.join('、')}`);
}

if (errors.length) {
  console.error(`目录结构检查失败（${errors.length} 项）：\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log(`目录结构检查通过：${systems.size} 个 System，已登记层目录 ${present.size}/83${template ? '（母版模式：83/83）' : ''}。`);
