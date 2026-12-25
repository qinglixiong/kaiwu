#!/usr/bin/env node
/**
 * 变更影响映射（L1/L2 分层验证基础）
 *   node 受影响映射.mjs                 工作树未提交改动（默认）
 *   node 受影响映射.mjs --staged        仅暂存区（提交钩子/PR 用）
 *   node 受影响映射.mjs --since REF     与某 ref 的差异（PR 用，支持 --pr 读 GITHUB_BASE_REF）
 *   node 受影响映射.mjs --json          机器可读（schema kaiwu.affected-map/2）
 *
 * 分类（不再把所有层外文件统一判 global）：
 *   platform-layer      平台具体模块（按 A-J 层码定位）
 *   shared-contract     公共契约（platform/contracts、contract.d.ts、准入定义等）
 *   tooling             开发工具与脚本（platform/tools、J06）
 *   governance-doc      治理文档（*.md）
 *   governance-rule     治理规则（J03_rules 非文档）
 *   project-local       单个项目（projects/<id>/**）
 *   ci-workflow         CI / 钩子 / 流水线模板
 *   root-config         根配置（platform.lock.json / package.json / shell.config.mjs）
 *   security-sensitive  安全敏感资产（密钥、认证、权限、加密、CSRF、审计）
 *
 * 反向依赖以 dependency-graph.json 的 layerEdges（由 检查依赖图.mjs 校验与源码实况一致）为权威，
 * 辅以对「本次变更文件」的真实 import 静态解析（相对路径 + 根 package.json imports 别名），
 * 不以粗糙正则扫描全仓造出虚假依赖边。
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
const filesArg = argv.includes('--files') ? argv[argv.indexOf('--files') + 1] : null;
const mode = filesArg ? 'explicit' : argv.includes('--staged') ? 'staged' : (argv.includes('--since') || argv.includes('--pr')) ? 'since' : 'worktree';
const sinceRef = argv.includes('--since')
  ? argv[argv.indexOf('--since') + 1]
  : (process.env.GITHUB_BASE_REF ? `origin/${process.env.GITHUB_BASE_REF}` : 'HEAD~1');

const git = (args) => (spawnSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: repo, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).stdout || '');
let changed = [];
if (mode === 'explicit') changed = filesArg.split(',').map((s) => s.trim()).filter(Boolean);
else if (mode === 'staged') changed = git(['diff', '--cached', '--name-only', '--diff-filter=ACMR']).split('\n');
else if (mode === 'since') changed = git(['diff', '--name-only', '--diff-filter=ACMR', `${sinceRef}...HEAD`]).split('\n');
else changed = git(['status', '--porcelain']).split('\n').map((l) => l.slice(3));
changed = [...new Set(changed.map((s) => s.trim().replace(/^"|"$/g, '')).filter(Boolean))];

/* 根 package.json imports 别名 → 真实层目录（用于解析 #a01 / #platform/app-shell 等） */
const ROOT_IMPORTS = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')).imports || {};
  } catch { return {}; }
})();

const LAYER_RE = /^platform\/(?:[^/]+\/)?([A-J]\d{2})_([a-z0-9_]+)/i;
const COMPONENT_RE = /^platform\/frontend\/components\/([a-z0-9-]+)\//;
const PROJECT_RE = /^projects\/([^/]+)(?:\/|$)/;
const SECURITY_RE = /(?:^|\/)(?:检查密钥|检查安全|检查业务装配套|检查原生控件残留|H04_security|security-projection|security\.test|http-policy\.test|csrf|crypto|secret|auth|policy|permission|audit)(?:\/|\.|$)/i;
const CONTRACT_RE = /(?:^|\/)(?:contracts|contract\.d\.ts|准入定义\.json|schema\.json|dependency-graph\.json|software-catalog\/catalog\.json)(?:\/|$)/i;
const CI_RE = /^(?:\.github\/workflows\/|\.githooks\/|platform\/delivery\/I08_pipeline\/)/;
const ROOT_CONFIG_RE = /^(?:platform\.lock\.json|package\.json|shell\.config\.mjs|kaiwu\.mjs|启动\.mjs)$/;
const TOOLING_RE = /^(?:platform\/tools\/|platform\/quality\/J06_scripts\/)/;
const CAPABILITY_ASSET_RE = /^(?:platform\/public\/|platform\/tools\/(?:copy-asset|kaiwu-core)\.mjs$|platform\/tools\/templates\/standalone\/assets\/|platform\/delivery\/I01_build\/tools\/fixtures\/developer-platform\/assets\/|platform\/governance\/J02_docs\/(?:能力资产目录|资产版本清单)\.json$|(?:projects|examples)\/[^/]+\/assets\/)/;
const GOV_RULE_RE = /^platform\/governance\/J03_rules\//;

/** 定位一个仓库相对路径所属的层码与层目录（真实目录，而非正则臆造） */
function layerOf(rel) {
  const m = rel.match(LAYER_RE);
  if (m) {
    const dir = path.join(repo, m[0].split('/').slice(0, m[0].startsWith('platform/') && m[0].split('/').length >= 3 && /^[A-J]\d{2}_/i.test(m[0].split('/')[2]) ? 3 : 2).join('/'));
    if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) return { code: m[1].toUpperCase(), dir };
  }
  /* A1 组件开发真源在 platform/frontend/components/<cap>/，归属 A01 视图层 */
  if (COMPONENT_RE.test(rel)) {
    const dir = path.join(root, 'app-shell/A01_view');
    if (fs.existsSync(dir)) return { code: 'A01', dir };
  }
  return null;
}

/** 一个文件可同时命中多个分类；返回全部命中分类与项目/层信息 */
function classify(rel) {
  const tags = new Set();
  if (rel.endsWith('.md')) tags.add('governance-doc');
  if (CI_RE.test(rel)) tags.add('ci-workflow');
  if (ROOT_CONFIG_RE.test(rel)) tags.add('root-config');
  if (TOOLING_RE.test(rel)) tags.add('tooling');
  if (CAPABILITY_ASSET_RE.test(rel)) tags.add('capability-asset');
  if (GOV_RULE_RE.test(rel) && !rel.endsWith('.md')) tags.add('governance-rule');
  if (CONTRACT_RE.test(rel)) tags.add('shared-contract');
  if (SECURITY_RE.test(rel)) tags.add('security-sensitive');
  const projectM = rel.match(PROJECT_RE);
  if (projectM) tags.add('project-local');
  const layer = layerOf(rel);
  if (layer && tags.size === 0) tags.add('platform-layer');
  if (tags.size === 0) tags.add(rel.startsWith('platform/') ? 'platform-layer' : 'root-config');
  return { tags: [...tags].sort(), project: projectM?.[1] || null, layer };
}

const changes = changed.map((rel) => ({ rel, ...classify(rel) }));
const categories = [...new Set(changes.flatMap((c) => c.tags))].sort();
const projects = [...new Set(changes.map((c) => c.project).filter(Boolean))].sort();
const changedLayers = [...new Set(changes.map((c) => c.layer?.code).filter(Boolean))].sort();

/* 真正全局的只有根依赖/别名定义变更；其余一律按分类精准触发 */
const global = changes.some((c) => c.rel === 'platform.lock.json' || c.rel === 'package.json');

/* 权威反向依赖图：dependency-graph.json 的 layerEdges（from=消费者 → to=依赖） */
const graphFile = path.join(root, 'governance/J02_docs/software-catalog/dependency-graph.json');
const dependents = new Map();
let graphEdges = 0;
try {
  const graph = JSON.parse(fs.readFileSync(graphFile, 'utf8'));
  for (const e of graph.layerEdges || []) {
    graphEdges++;
    if (!dependents.has(e.to)) dependents.set(e.to, new Set());
    dependents.get(e.to).add(e.from);
  }
} catch { /* 图缺失时只依赖即时 import 解析，不伪造边 */ }

/* 即时 import 解析：只看本次变更文件 + 已受影响层的源码，验证真实边 */
const resolveSpec = (fromFile, spec) => {
  let base = null;
  if (spec.startsWith('#')) {
    const target = ROOT_IMPORTS[spec];
    if (!target) return null;
    base = path.resolve(repo, target);
  } else if (spec.startsWith('.')) {
    base = path.resolve(path.dirname(fromFile), spec);
  } else return null;
  for (const cand of [base, base + '.mjs', base + '.ts', path.join(base, 'index.mjs')]) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand;
  }
  return null;
};
let scannedImports = 0;
let unresolved = 0;
const sourceExt = /\.(mjs|js|ts|tsx)$/;
for (const c of changes) {
  if (!sourceExt.test(c.rel)) continue;
  const abs = path.join(repo, c.rel);
  if (!fs.existsSync(abs)) continue;
  const src = fs.readFileSync(abs, 'utf8');
  for (const m of src.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g)) {
    scannedImports++;
    const target = resolveSpec(abs, m[1]);
    if (!target) { unresolved++; continue; }
    const to = layerOf(path.relative(repo, target));
    const from = c.layer;
    if (to && from && to.code !== from.code) {
      /* 本文件改的是被依赖方 from，消费者 to 受影响：边方向 to → from */
      if (!dependents.has(from.code)) dependents.set(from.code, new Set());
      dependents.get(from.code).add(to.code);
    }
  }
}

const affected = new Set(changedLayers);
const queue = [...changedLayers];
const reverseDeps = {};
while (queue.length) {
  const L = queue.shift();
  const deps = [...(dependents.get(L) || [])].sort();
  reverseDeps[L] = deps;
  for (const dep of deps) {
    if (!affected.has(dep)) { affected.add(dep); queue.push(dep); }
  }
}

/* 按分类挑选测试：文档/CI 变更不跑业务测试；项目变更只跑该项目；契约只跑受影响消费者 */
const tests = new Set();
function addTestsIn(dir, filter = () => true) {
  if (!dir || !fs.existsSync(dir)) return;
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', 'dist', 'out', '.local', 'assets'].includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.test.mjs')) {
        const rel = path.relative(repo, p).split(path.sep).join('/');
        if (filter(rel)) tests.add(rel);
      }
    }
  })(dir);
}
const layerDirs = new Map();
for (const c of changes) if (c.layer) layerDirs.set(c.layer.code, c.layer.dir);
for (const rel of changed) {
  const l = layerOf(rel);
  if (l) layerDirs.set(l.code, l.dir);
}
for (const code of affected) {
  const dir = layerDirs.get(code);
  if (dir) addTestsIn(dir, (rel) => !rel.startsWith('projects/'));
}
for (const id of projects) addTestsIn(path.join(repo, 'projects', id, 'tests'));
if (categories.includes('security-sensitive')) {
  for (const rel of ['platform/cross-cutting/H04_security/tests/security.test.mjs',
    'platform/cross-cutting/H04_security/tests/http-policy.test.mjs',
    'platform/iam/D09_policy/tests/policy-kernel.test.mjs',
    'platform/iam/F04_auth/tests/auth-contract.test.mjs',
    'platform/contracts/D08_port/tests/security-projection-contract.test.mjs']) {
    if (fs.existsSync(path.join(repo, rel))) tests.add(rel);
  }
}
if (categories.includes('tooling')) {
  addTestsIn(path.join(root, 'tools/tests'));
  addTestsIn(path.join(root, 'quality/J06_scripts/脚本'));
}
if (categories.includes('shared-contract')) {
  for (const t of [...tests]) {
    if (/contract|契约|portability|schema/i.test(t)) tests.add(t);
  }
}

const result = {
  schema: 'kaiwu.affected-map/2',
  mode, global, changed: changed.length,
  categories, projects, changedLayers,
  layers: [...affected].sort(),
  tests: [...tests].sort(),
  reverseDeps,
  validation: { graphFile: path.relative(repo, graphFile), graphEdges, scannedImports, unresolved, authoritativeGraph: graphEdges > 0 },
};
if (json) console.log(JSON.stringify(result));
else {
  console.log(`受影响映射（${mode}）：改动 ${changed.length} 处${global ? '，含根依赖定义=global' : ''}`);
  console.log(`分类：${result.categories.join(', ') || '无'}`);
  console.log(`项目：${result.projects.join(', ') || '无'}；层：${result.layers.join(', ') || '无'}`);
  console.log(`测试：${result.tests.length ? result.tests.join(', ') : '无'}`);
  console.log(`反向依赖校验：图边 ${graphEdges} · 即时解析 import ${scannedImports} · 未解析 ${unresolved}`);
}
