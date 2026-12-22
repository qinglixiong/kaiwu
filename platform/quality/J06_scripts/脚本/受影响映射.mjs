#!/usr/bin/env node
/**
 * 受影响映射（affected，Turborepo/Nx 同思路）：改动路径 → 层码 → 反向依赖闭包 → 该跑哪些测试。
 *   node 受影响映射.mjs                 工作树未提交改动（默认）
 *   node 受影响映射.mjs --staged        仅暂存区（pre-commit 用）
 *   node 受影响映射.mjs --since REF     与某 ref 的差异
 *   node 受影响映射.mjs --json          机器可读
 * 规则：
 *   - 层码取路径中 platform/<system>/<Lnn_名>/ 段；落在层外的共享源（J02/J03/J06/I01/根文件/钩子/流水线）= global，
 *     global 时所有测试都受影响（共享源改一处全台可能动）。
 *   - 反向依赖：扫全仓 .mjs 的相对 import，建「被 import 层 → import 者层」边；受影响＝改动层＋传递依赖者。
 *   - 测试＝受影响层目录下所有 *.test.mjs（含 tests/ 与层根）。CI 仍跑全量，本映射只服务本地快检。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..'); // platform/
const repo = path.resolve(root, '..');
const argv = process.argv.slice(2);
const json = argv.includes('--json');
const mode = argv.includes('--staged') ? 'staged' : argv.includes('--since') ? 'since' : 'worktree';
const sinceRef = argv[argv.indexOf('--since') + 1];

const git = (args) => spawnSync('git', args, { cwd: repo, encoding: 'utf8' }).stdout || '';
let changed = [];
if (mode === 'staged') changed = git(['diff', '--cached', '--name-only']).split('\n');
else if (mode === 'since') changed = git(['diff', '--name-only', sinceRef || 'HEAD~1']).split('\n');
else changed = git(['status', '--porcelain']).split('\n').map((l) => l.slice(3).replace(/^"|"$/g, ''));
changed = changed.map((s) => s.trim()).filter(Boolean);

const layerOf = (rel) => {
  const m = rel.match(/skeleton\/[A-J]_[a-z_]+\/([A-J]\d{2})_/);
  return m ? m[1] : null;
};
const changedLayers = new Set();
let global = false;
for (const rel of changed) {
  const L = layerOf(rel);
  if (L) changedLayers.add(L);
  else global = true;
}

/* 反向依赖图：被 import 层 → import 者层 */
const mjsFiles = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'out' || e.name === '.local') continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.mjs')) mjsFiles.push(p);
  }
})(root);
const dependents = new Map(); // layer -> Set(layers that import it)
const resolveSpec = (fromFile, spec) => {
  const base = path.resolve(path.dirname(fromFile), spec);
  for (const cand of [base, base + '.mjs', path.join(base, 'index.mjs')]) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand;
  }
  return null;
};
for (const f of mjsFiles) {
  const src = fs.readFileSync(f, 'utf8');
  const fromLayer = layerOf(path.relative(repo, f));
  if (!fromLayer) continue;
  for (const m of src.matchAll(/(?:from|import\()\s*['"](\.[^'"]+)['"]/g)) {
    const target = resolveSpec(f, m[1]);
    if (!target) continue;
    const toLayer = layerOf(path.relative(repo, target));
    if (!toLayer || toLayer === fromLayer) continue;
    let set = dependents.get(toLayer);
    if (!set) { set = new Set(); dependents.set(toLayer, set); }
    set.add(fromLayer);
  }
}
const affected = new Set(changedLayers);
const queue = [...changedLayers];
while (queue.length) {
  const L = queue.shift();
  for (const dep of dependents.get(L) || []) {
    if (!affected.has(dep)) { affected.add(dep); queue.push(dep); }
  }
}

/* 受影响层下的测试文件 */
const tests = [];
for (const L of [...affected].sort()) {
  const m = changed.concat(mjsFiles.map((f) => path.relative(repo, f))).find((rel) => layerOf(rel) === L);
  const seg = m && m.match(/skeleton\/[A-J]_[a-z_]+\/[A-J]\d{2}_[a-z_]+/);
  const layerDir = seg ? path.join(repo, seg[0]) : null;
  if (!layerDir || !fs.existsSync(layerDir)) continue;
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.test.mjs')) tests.push(path.relative(repo, p));
    }
  })(layerDir);
}

const result = { mode, global, changed: changed.length, layers: [...affected].sort(), tests: [...new Set(tests)].sort() };
if (json) console.log(JSON.stringify(result));
else {
  console.log(`受影响映射（${mode}）：改动 ${changed.length} 处${global ? '，含共享源=global' : ''}`);
  console.log(`层：${result.layers.join(', ') || '无'}`);
  console.log(`测试：${result.tests.length ? result.tests.join(', ') : '无'}`);
}