#!/usr/bin/env node
/**
 * J05 资产与模板层内门禁（R-CN-10 声明落地）
 *
 * 用法：
 *   node 检查J05层内.mjs                    检查默认路径 governance/J05_assets
 *   node 检查J05层内.mjs --target=<目录>     指定被检查目录（供负例自测）
 *   node 检查J05层内.mjs --self-test         正例 + 负例自测
 *
 * 判定（见 governance/J05_assets/README.md 与 资产台账.yaml）：
 *   1) 层卡八字段齐全且目录与实际一致；
 *   2) 资产台账 schema/updated/note 在位，每项 id 唯一、契约/位置/负责人/状态/示例/来源许可齐全；
 *   3) 台账引用的 position/gate/decision/example 路径在仓内真实存在；
 *   4) 开发期定位：运行时模块不得 import J05 资产台账（不被运行时依赖）。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../../../..');
const repoRoot = path.resolve(platformRoot, '..');
const defaultTarget = path.join(platformRoot, 'governance/J05_assets');
const args = process.argv.slice(2);
const targetArg = args.find((a) => a.startsWith('--target='));
const target = targetArg ? path.resolve(targetArg.slice('--target='.length)) : defaultTarget;
const selfTest = args.includes('--self-test');

const FIELDS = ['目录：', '六边形环位：', '放什么：', '不放什么：', '允许依赖：', '完成检查：', '行业参考：', '详则：'];
const REQUIRED = ['id', 'name', 'type', 'position', 'contract', 'owner', 'status', 'scenarios', 'example', 'source_license'];
const STATUSES = new Set(['active', 'planned', 'deprecated', 'retired']);
const IMPORT_RE = /\b(?:import|export)\b[^;]*?\s+from\s+['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

const rel = (p) => path.relative(platformRoot, p);
const val = (s) => s.trim().replace(/^['"]|['"]$/g, '');

/** 只解析资产台账的二层缩进 YAML（顶层标量 + assets 列表 + position 映射），不引入外部依赖 */
function parseLedger(text) {
  const meta = {};
  const assets = [];
  let current = null;
  let inPosition = false;
  let inList = false;
  for (const raw of text.split('\n')) {
    if (!raw.trim() || /^\s*#/.test(raw)) continue;
    const top = raw.match(/^([a-zA-Z_][\w-]*):\s*(.*)$/);
    if (top) {
      meta[top[1]] = val(top[2]);
      current = null;
      inPosition = false;
      inList = false;
      continue;
    }
    const item = raw.match(/^  - ([a-zA-Z_][\w-]*):\s*(.*)$/);
    if (item) {
      current = { [item[1]]: val(item[2]), position: {} };
      assets.push(current);
      inPosition = false;
      inList = false;
      continue;
    }
    const field = raw.match(/^    ([a-zA-Z_][\w-]*):\s*(.*)$/);
    if (field && current) {
      const [k, v] = [field[1], val(field[2])];
      current[k] = !v && k === 'position' ? {} : !v && k === 'scenarios' ? [] : v;
      inPosition = k === 'position' && !v;
      inList = Array.isArray(current[k]);
      continue;
    }
    const pos = raw.match(/^      ([a-zA-Z_][\w-]*):\s*(.*)$/);
    if (pos && current && inPosition) current.position[pos[1]] = val(pos[2]);
    const listItem = raw.match(/^      -\s*(.+)$/);
    if (listItem && current && inList) current.scenarios.push(val(listItem[1]));
  }
  return { meta, assets };
}

function walkMjs(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === 'out') continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walkMjs(abs, acc);
    else if (e.name.endsWith('.mjs')) acc.push(abs);
  }
  return acc;
}

function runChecks(dir, errors) {
  const check = (ok, msg) => { if (!ok) errors.push(msg); };

  /* 1) 层卡 */
  const readme = path.join(dir, 'README.md');
  check(fs.existsSync(readme), 'J05 缺 README.md 层卡');
  if (fs.existsSync(readme)) {
    const txt = fs.readFileSync(readme, 'utf8');
    const missing = FIELDS.filter((f) => !txt.includes(f));
    check(!missing.length, 'J05 层卡缺字段：' + missing.join(''));
    const m = txt.match(/- 目录：`([^`]+)`/);
    check(m && m[1] === rel(dir) + '/', `J05 层卡目录字段与实际不一致：${m ? m[1] : '缺失'} ≠ ${rel(dir)}/`);
  }

  /* 2) 资产台账结构与登记完整性 */
  const ledgerFile = path.join(dir, '资产台账.yaml');
  check(fs.existsSync(ledgerFile), 'J05 缺 资产台账.yaml');
  if (!fs.existsSync(ledgerFile)) return;
  const text = fs.readFileSync(ledgerFile, 'utf8');
  const { meta, assets } = parseLedger(text);
  check(meta.schema === 'asset-ledger/1', `资产台账 schema 非法：${meta.schema || '缺失'}`);
  check(/^\d{4}-\d{2}-\d{2}$/.test(meta.updated || ''), `资产台账 updated 非法：${meta.updated || '缺失'}`);
  check(Boolean(meta.note), '资产台账缺 note');
  check(assets.length > 0, '资产台账 assets 为空');

  const seen = new Set();
  for (const a of assets) {
    const id = a.id || '(无 id)';
    check(!seen.has(id), `资产 id 重复：${id}`);
    seen.add(id);
    for (const f of REQUIRED) check(Boolean(a[f]), `资产 ${id} 缺字段：${f}`);
    if (a.status) check(STATUSES.has(a.status), `资产 ${id} status 非法：${a.status}`);
    if (Array.isArray(a.scenarios)) check(a.scenarios.length > 0, `资产 ${id} scenarios 为空`);
    else check((a.scenarios || '').length > 0, `资产 ${id} scenarios 为空`);
    const paths = [
      ...Object.entries(a.position || {}).map(([k, v]) => [`position.${k}`, v]),
      ['contract', a.contract],
      ['gate', a.gate],
      ['example', a.example],
      ...Object.entries(a).filter(([k]) => k.startsWith('decision')).map(([k, v]) => [k, v]),
    ].filter(([, v]) => v);
    for (const [k, v] of paths) {
      if (v.startsWith('http') || v.includes('://')) continue;
      /* 台账路径以 platform/ 为基准（与 检查业务装配套.mjs 一致），projects/ 例外以仓库根为基准 */
      const inPlatform = path.resolve(platformRoot, v);
      const abs = fs.existsSync(inPlatform) ? inPlatform : path.resolve(repoRoot, v);
      check(abs.startsWith(repoRoot + path.sep), `资产 ${id} 的 ${k} 越出仓库：${v}`);
      check(fs.existsSync(abs), `资产 ${id} 的 ${k} 指向不存在的路径：${v}`);
    }
  }

  /* 3) 开发期定位：运行时模块不得 import J05 */
  if (dir === defaultTarget) {
    const runtimeRoots = [
      path.join(platformRoot, 'app-shell'), path.join(platformRoot, 'client-runtime'),
      path.join(platformRoot, 'contracts'), path.join(platformRoot, 'resource-engine'),
      path.join(platformRoot, 'data'), path.join(platformRoot, 'integration'),
      path.join(platformRoot, 'host'), path.join(platformRoot, 'iam'),
      path.join(platformRoot, 'cross-cutting'), path.join(platformRoot, 'ai-platform'),
      path.join(platformRoot, 'design-system'),
      path.join(repoRoot, 'projects'),
    ];
    for (const r of runtimeRoots) {
      for (const f of walkMjs(r)) {
        const code = fs.readFileSync(f, 'utf8');
        for (const m of code.matchAll(IMPORT_RE)) {
          const spec = m[1] || m[2];
          if (spec && (spec.includes('J05_assets') || spec.includes('资产台账.yaml'))) {
            errors.push(`${path.relative(repoRoot, f)} 运行时依赖 J05 资产台账：${spec}`);
          }
        }
      }
    }
  }
  return { meta, assets };
}

async function main() {
  const errors = [];
  const { assets } = runChecks(target, errors) || {};
  if (errors.length) {
    console.error(`✗ J05 资产与模板层内检查未通过（${errors.length} 项）：`);
    for (const e of errors) console.error(' - ' + e);
    return 1;
  }
  console.log(`✓ J05 资产与模板层内检查通过：${assets.length} 项资产登记齐全 / 路径可证 / 运行时零依赖`);
  return 0;
}

if (selfTest) {
  const okErrors = [];
  const { assets } = runChecks(defaultTarget, okErrors);
  assert.equal(okErrors.length, 0, '正例应通过：' + okErrors.join('；'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'j05-gate-selftest-'));
  try {
    const badErrors = [];
    runChecks(tmp, badErrors);
    assert.ok(badErrors.some((e) => e.includes('缺 资产台账.yaml')), '负例应检出缺失台账');
    assert.ok(badErrors.some((e) => e.includes('缺 README.md')), '负例应检出缺失层卡');
    console.log(`✓ J05 层内门禁自测通过：正例（${assets.length} 项资产）绿、负例（空层）红`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  process.exit(0);
}

process.exit(await main());
