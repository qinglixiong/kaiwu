#!/usr/bin/env node
// 一次性迁移工具（S55）：把 83 层从 skeleton/<domain>/<layerDir> 搬到 platform/<system>/<layerDir>
// 用法（在仓库任意位置执行，脚本自行定位仓库根）：
//   node 迁移平台目录.mjs --plan    只读预演：打印 83 层映射、引用改写统计与需手工处理清单，不改盘
//   node 迁移平台目录.mjs --apply   执行搬迁与机械改写（要求工作区干净、尚无 platform/）
//   node 迁移平台目录.mjs --verify  迁移后自检：目录就位、旧层路径零残留、根 package.json 别名指向 platform
// 映射唯一来源：software-catalog/catalog.json 的 Component 实体（spec.path + spec.system），不手写 83 条。
// 规则：只替换“域/层目录”路径（含 skeleton/ 前缀与相对写法）；bare skeleton 根字面量、域级路径留给 S56 手工改造。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../../..');
const mode = process.argv.find((a) => ['--plan', '--apply', '--verify'].includes(a)) || '--plan';
const OLD_CATALOG = 'skeleton/J_governance/J02_docs/software-catalog/catalog.json';
const NEW_CATALOG = 'platform/governance/J02_docs/software-catalog/catalog.json';
const SKIP_REWRITE = ['projects/console/out/'];
const DOM_BY_LETTER = { A: 'A_client', B: 'B_edge', C: 'C_application', D: 'D_domain', E: 'E_data', F: 'F_infrastructure', G: 'G_ai', H: 'H_cross_cutting', I: 'I_delivery', J: 'J_governance' };
const WHITELIST = [/(?:^|\/)(?:J_governance|governance)\/J02_docs\/adr\/ADR-004[45]-/, /(?:^|\/)(?:J_governance|governance)\/J04_skills\/流程\/执行卡\/S5[5-8]-/];

function fail(msg) { console.error(`✗ 迁移平台目录：${msg}`); process.exit(2); }
function exists(rel) { return fs.existsSync(path.join(repoRoot, rel)); }
function git(args, opts = {}) { return spawnSync('git', args, { cwd: repoRoot, encoding: opts.encoding ?? 'utf8', maxBuffer: 64 * 1024 * 1024 }); }
function trackedFiles() { const r = git(['ls-files', '-z']); if (r.status !== 0) fail(`git ls-files 失败：${r.stderr}`); return r.stdout.split('\0').filter(Boolean); }
function readText(rel) {
  try {
    const buf = fs.readFileSync(path.join(repoRoot, rel));
    if (buf.includes(0)) return null;
    return buf.toString('utf8');
  } catch { return null; }
}

function loadCatalog(kind) {
  const rel = kind === 'new' ? NEW_CATALOG : OLD_CATALOG;
  if (!exists(rel)) fail(`读不到 catalog.json：${rel}`);
  const cat = JSON.parse(fs.readFileSync(path.join(repoRoot, rel), 'utf8'));
  if (!Array.isArray(cat.entities)) fail('catalog.json 缺 entities');
  return cat;
}

/** 由 catalog.json 生成 83 层迁移对；kind=old 读旧 spec.path，kind=new 由层码推旧域再配对。 */
function buildMapping(kind) {
  const cat = loadCatalog(kind);
  const systems = cat.entities.filter((e) => e.kind === 'System').map((e) => e.metadata?.name);
  const comps = cat.entities.filter((e) => e.kind === 'Component');
  if (comps.length !== 83) fail(`Component 应为 83 个，实际 ${comps.length}`);
  const seenLayer = new Set();
  const rows = comps.map((e) => {
    const layerDir = path.basename(e.spec?.path || '');
    const system = e.spec?.system;
    if (!layerDir || !systems.includes(system)) fail(`Component 缺 layerDir/system：${JSON.stringify(e.spec)}`);
    if (seenLayer.has(layerDir)) fail(`layerDir 重复：${layerDir}`);
    seenLayer.add(layerDir);
    const code = e.spec.layer || layerDir.slice(0, 3);
    const oldDom = DOM_BY_LETTER[code[0]];
    if (!oldDom) fail(`无法由层码推旧域：${code}`);
    const oldPath = `skeleton/${oldDom}/${layerDir}`;
    const newPath = `platform/${system}/${layerDir}`;
    if (kind === 'old' && e.spec.path !== oldPath) fail(`catalog 旧路径与层码不符：${e.spec.path} ≠ ${oldPath}`);
    if (kind === 'new' && e.spec.path !== newPath) fail(`catalog 新路径与系统/层目录不符：${e.spec.path} ≠ ${newPath}`);
    return { code, layerDir, system, oldPath, newPath, oldRel: `${oldDom}/${layerDir}`, newRel: `${system}/${layerDir}` };
  });
  const uniq = (k) => new Set(rows.map((r) => r[k])).size === rows.length;
  if (!uniq('oldPath') || !uniq('newPath') || !uniq('oldRel') || !uniq('newRel')) fail('映射存在重复');
  return { systems, rows };
}

/** 构造单次扫描的替换器：长词优先，前后不接字母数字下划线（允许路径分隔符/引号/反引号等）。 */
function makeReplacer(rows) {
  const map = new Map();
  for (const r of rows) {
    if (map.has(r.oldPath) || map.has(r.oldRel)) fail(`替换词冲突：${r.oldPath}`);
    map.set(r.oldPath, r.newPath);
    map.set(r.oldRel, r.newRel);
  }
  const toks = [...map.keys()].sort((a, b) => b.length - a.length).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(?<![A-Za-z0-9_])(?:${toks.join('|')})(?![A-Za-z0-9_])`, 'g');
  const seen = new Map();
  const rewrite = (text, onHit) => text.replace(re, (m) => {
    const v = map.get(m);
    seen.set(m, v);
    if (onHit) onHit(m, v);
    return v;
  });
  return { rewrite, hitCounts: seen };
}

function scanFiles(rows, { statsOnly = false } = {}) {
  const { rewrite } = makeReplacer(rows);
  const files = trackedFiles().filter((f) => !SKIP_REWRITE.some((p) => f.startsWith(p)));
  const changed = [];
  let fullHits = 0, relHits = 0;
  for (const f of files) {
    const text = readText(f);
    if (text == null) continue;
    let full = 0, rel = 0;
    const next = rewrite(text, (m) => { if (m.startsWith('skeleton/')) full++; else rel++; });
    if (next !== text) {
      changed.push(f);
      fullHits += full; relHits += rel;
      if (!statsOnly) fs.writeFileSync(path.join(repoRoot, f), next);
    }
  }
  return { scanned: files.length, changed, fullHits, relHits };
}

function findResiduals(rows, { simulate = false } = {}) {
  const { rewrite } = makeReplacer(rows);
  const files = trackedFiles().filter((f) => !SKIP_REWRITE.some((p) => f.startsWith(p)));
  const oldFull = rows.map((r) => r.oldPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|');
  const oldRel = rows.map((r) => r.oldRel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|');
  const re = new RegExp(`(?<![A-Za-z0-9_])(?:${oldFull}|${oldRel})(?![A-Za-z0-9_])`);
  const domainOnly = /(?<![A-Za-z0-9_])(?:skeleton\/)?(?:A_client|B_edge|C_application|D_domain|E_data|F_infrastructure|G_ai|H_cross_cutting|I_delivery|J_governance)\//;
  const bareSkel = /(?<![A-Za-z0-9_-])skeleton(?:\/|['"`])/;
  const layerHits = [], domainHits = [], bareHits = [];
  for (const f of files) {
    const raw = readText(f);
    if (raw == null) continue;
    const text = simulate ? rewrite(raw) : raw;
    const wl = WHITELIST.some((re2) => re2.test(f));
    if (re.test(text) && !wl) layerHits.push(f);
    if (!wl && domainOnly.test(text)) domainHits.push(f);
    if (!wl && bareSkel.test(text)) bareHits.push(f);
  }
  return { layerHits, domainHits, bareHits };
}

function printManualHints(rows, { simulate = false } = {}) {
  const { domainHits, bareHits } = findResiduals(rows, { simulate });
  const sample = (arr, n = 12) => arr.slice(0, n).join('、') + (arr.length > n ? ` 等 ${arr.length} 个` : '');
  console.log(`\n需 S56 手工处理（工具不自动改）：`);
  console.log(`- 旧域级路径（如 skeleton/A_client/、A_client/ 未带具体层）：${domainHits.length} 个文件：${sample(domainHits)}`);
  console.log(`- bare skeleton 根目录字面量（如 path.join(root,'skeleton')、out/skeleton、skeleton/AGENTS.md）：${bareHits.length} 个文件：${sample(bareHits)}`);
}

function plan() {
  if (exists('platform')) fail('已存在 platform/：本工具只用于迁移前预演；迁移后请用 --verify');
  const { systems, rows } = buildMapping('old');
  const m = makeReplacer(rows);
  for (const f of trackedFiles()) {
    if (SKIP_REWRITE.some((p) => f.startsWith(p))) continue;
    const text = readText(f);
    if (text != null) m.rewrite(text);
  }
  const hitByToken = m.hitCounts;
  let full = 0, rel = 0;
  for (const [k, v] of hitByToken) if (k.startsWith('skeleton/')) full += v; else rel += v;
  const { scanned, changed, fullHits, relHits } = scanFiles(rows, { statsOnly: true });
  console.log(`【迁移预演 --plan】不写盘`);
  console.log(`映射来源：${OLD_CATALOG}；${systems.length} 个 System，${rows.length} 个 Component，目标冲突 0`);
  console.log(`映射样例：`);
  for (const r of rows.slice(0, 6)) console.log(`  ${r.code} ${r.oldPath} → ${r.newPath}`);
  console.log(`映射全量：${rows.length} 层；按系统计数：${Object.entries(rows.reduce((acc, r) => ((acc[r.system] = (acc[r.system] || 0) + 1), acc), {})).map(([k, v]) => `${k}:${v}`).join(' ')}`);
  console.log(`已跟踪文本文件扫描：${scanned} 个（跳过派生产物 ${SKIP_REWRITE.join('、')}*）`);
  console.log(`将被改写：${changed.length} 个文件；命中 ${fullHits + relHits} 处（skeleton/ 全路径 ${fullHits} 处，域相对路径 ${relHits} 处）`);
  const top = changed.map((f) => [f, (readText(f) || '').split('\n').reduce((n, line) => n + (line.match(/skeleton\/[A-J]|[A-J]_[a-z_]+/) ? 1 : 0), 0)]).sort((a, b) => b[1] - a[1]).slice(0, 10);
  console.log(`改写命中最多文件：${top.map(([f, n]) => `${f}(${n}行)`).join('，')}`);
  printManualHints(rows, { simulate: true });
  console.log(`\n结论：迁移工具可执行 --apply（未改盘）。`);
}

function apply() {
  if (exists('platform')) fail('已存在 platform/：拒绝二次迁移');
  const status = git(['status', '--porcelain']).stdout.trim();
  if (status) fail('工作区不干净：请先提交或清理再执行 --apply');
  const { rows } = buildMapping('old');
  for (const r of rows) {
    if (!fs.existsSync(path.join(repoRoot, r.oldPath))) fail(`旧层目录不存在：${r.oldPath}`);
    fs.mkdirSync(path.dirname(path.join(repoRoot, r.newPath)), { recursive: true });
    const mv = git(['mv', r.oldPath, r.newPath]);
    if (mv.status !== 0) fail(`git mv 失败：${r.oldPath} → ${r.newPath}：${mv.stderr}`);
  }
  const ag = git(['mv', 'skeleton/AGENTS.md', 'platform/AGENTS.md']);
  if (ag.status !== 0) fail(`git mv skeleton/AGENTS.md 失败：${ag.stderr}`);
  const pkg = git(['rm', '-q', 'skeleton/package.json']);
  if (pkg.status !== 0) fail(`git rm skeleton/package.json 失败：${pkg.stderr}`);
  for (const d of new Set(rows.map((r) => r.oldPath.split('/')[1]))) {
    const abs = path.join(repoRoot, 'skeleton', d);
    if (fs.existsSync(abs)) fs.rmdirSync(abs);
  }
  if (fs.existsSync(path.join(repoRoot, 'skeleton'))) {
    const left = fs.readdirSync(path.join(repoRoot, 'skeleton'));
    if (left.length) fail(`skeleton/ 仍有残留：${left.join('、')}（请手工处理后重试）`);
    fs.rmdirSync(path.join(repoRoot, 'skeleton'));
  }
  const res = scanFiles(rows, { statsOnly: false });
  console.log(`【已执行 --apply】`);
  console.log(`搬迁：${rows.length} 层 → platform/<system>/<layerDir>（${new Set(rows.map((r) => r.system)).size} 个系统目录）；skeleton/ 已移除`);
  console.log(`文本改写：${res.changed.length} 个文件，命中 ${res.fullHits + res.relHits} 处（全路径 ${res.fullHits}，相对 ${res.relHits}）`);
  printManualHints(rows);
  console.log(`下一步（S56 手工）：改单一真源与门禁、合并根 package.json imports、重建生成器与验收台、跑全量门禁，最后 --verify。`);
}

function verify() {
  if (!exists('platform') || (exists('skeleton') && fs.readdirSync(path.join(repoRoot, 'skeleton')).some((n) => /^[A-J]_/.test(n)))) {
    console.error('尚未迁移：仓库仍为 skeleton/<domain>/<layer> 结构，--verify 不通过。');
    process.exit(2);
  }
  const errors = [];
  const { systems, rows } = buildMapping('new');
  for (const r of rows) if (!fs.existsSync(path.join(repoRoot, r.newPath))) errors.push(`缺 Component 目录：${r.newPath}`);
  const top = fs.readdirSync(path.join(repoRoot, 'platform'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  const wantTop = [...systems].sort();
  if (JSON.stringify(top) !== JSON.stringify(wantTop)) errors.push(`platform/ 顶层系统目录不符：实际 ${top.join('、')}；期望 ${wantTop.join('、')}`);
  if (exists('skeleton')) errors.push('skeleton/ 仍存在（应为空并已删除）');
  if (!exists('platform/AGENTS.md')) errors.push('缺 platform/AGENTS.md');
  const pkgPath = path.join(repoRoot, 'package.json');
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    for (const [k, v] of Object.entries(pkg.imports || {})) {
      if (k === '#shell-config') continue;
      if (!String(v).startsWith('./platform/')) errors.push(`根 package.json ${k} 未指向 ./platform/：${v}`);
      else if (!fs.existsSync(path.join(repoRoot, v))) errors.push(`根 package.json ${k} 目标不存在：${v}`);
    }
  } catch (e) { errors.push(`根 package.json 解析失败：${e.message}`); }
  const { layerHits } = findResiduals(rows);
  for (const f of layerHits) errors.push(`旧层路径残留：${f}`);
  if (errors.length) {
    console.error(`✗ --verify 未通过（${errors.length} 项）：\n- ${errors.join('\n- ')}`);
    process.exit(1);
  }
  console.log(`--verify 通过：platform/ 下 ${systems.length} 个 System、${rows.length} 个 Component 就位；旧层路径零残留；根 package.json 别名指向 platform。`);
}

if (mode === '--plan') plan();
else if (mode === '--apply') apply();
else verify();
