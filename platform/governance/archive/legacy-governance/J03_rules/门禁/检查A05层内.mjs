#!/usr/bin/env node
/**
 * A05 端侧计算层内门禁（R-CN-10 声明落地）
 *
 * 用法：
 *   node 检查A05层内.mjs                    检查默认路径 client-runtime/A05_compute
 *   node 检查A05层内.mjs --target=<目录>     指定被检查目录（供负例自测）
 *   node 检查A05层内.mjs --self-test         正例 + 负例自测
 *
 * 判定（见 client-runtime/A05_compute/README.md 与 contracts/table.md）：
 *   1) 层卡八字段齐全且目录与实际一致；
 *   2) 契约覆盖 src/table 下每个纯计算模块与其全部导出函数；
 *   3) 公开面唯一：#a05 → src/index.mjs → src/table/index.mjs 桶导出；
 *   4) 纯计算：不 import 外部包 / Node 内建 / 跨层路径，无 DOM / IO / 随机 / 时间副作用；
 *   5) 纯函数冒烟：排序·筛选·分页确定且不修改入参，server 模式跳过本地计算。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../../../..');
const defaultTarget = path.join(platformRoot, 'client-runtime/A05_compute');
const args = process.argv.slice(2);
const targetArg = args.find((a) => a.startsWith('--target='));
const target = targetArg ? path.resolve(targetArg.slice('--target='.length)) : defaultTarget;
const selfTest = args.includes('--self-test');

const FIELDS = ['目录：', '六边形环位：', '放什么：', '不放什么：', '允许依赖：', '完成检查：', '行业参考：', '详则：'];
const FORBIDDEN_GLOBALS = /\b(?:document|window|localStorage|sessionStorage|indexedDB|navigator|XMLHttpRequest|fetch|WebSocket)\b/;
const FORBIDDEN_RUNTIME = /\b(?:node:|Math\.random|Date\.now|new Date\(|process\.|require\s*\(|globalThis)\b/;
const FORBIDDEN_PACKAGES = /\b(?:@tanstack|ag-grid|handsontable|react|vue|jquery|lodash)\b/i;
const IMPORT_RE = /\b(?:import|export)\b[^;]*?\s+from\s+['"]([^'"]+)['"]/g;

const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const walkMjs = (dir, acc = []) => {
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walkMjs(abs, acc);
    else if (e.name.endsWith('.mjs')) acc.push(abs);
  }
  return acc;
};

function runChecks(dir, errors) {
  const check = (ok, msg) => { if (!ok) errors.push(msg); };
  const rel = (p) => path.relative(platformRoot, p);

  /* 1) 层卡 */
  const readme = path.join(dir, 'README.md');
  check(fs.existsSync(readme), 'A05 缺 README.md 层卡');
  if (fs.existsSync(readme)) {
    const txt = fs.readFileSync(readme, 'utf8');
    const missing = FIELDS.filter((f) => !txt.includes(f));
    check(!missing.length, 'A05 层卡缺字段：' + missing.join(''));
    const m = txt.match(/- 目录：`([^`]+)`/);
    check(m && m[1] === rel(dir) + '/', `A05 层卡目录字段与实际不一致：${m ? m[1] : '缺失'} ≠ ${rel(dir)}/`);
  }

  const files = walkMjs(dir).sort();
  check(files.length >= 8, `A05 源码文件不足（${files.length} 个 .mjs），疑似空层或残缺`);

  /* 2) 纯计算边界：所有源码只允许相对同层导入，禁 DOM/IO/框架/随机/时间 */
  for (const f of files) {
    const code = stripComments(fs.readFileSync(f, 'utf8'));
    for (const m of code.matchAll(IMPORT_RE)) {
      const spec = m[1];
      check(spec.startsWith('./') || spec.startsWith('../'), `${rel(f)} 导入非同层相对路径：${spec}`);
      if (spec.startsWith('.')) {
        const resolved = path.resolve(path.dirname(f), spec);
        check(resolved.startsWith(dir + path.sep), `${rel(f)} 越出 A05 层导入：${spec}`);
        check(fs.existsSync(resolved), `${rel(f)} 导入目标不存在：${spec}`);
      }
    }
    check(!FORBIDDEN_GLOBALS.test(code), `${rel(f)} 含 DOM/网络全局（违反零 DOM/零 IO）`);
    check(!FORBIDDEN_RUNTIME.test(code), `${rel(f)} 含 Node 内建/随机/时间源（违反纯函数）`);
    check(!FORBIDDEN_PACKAGES.test(code), `${rel(f)} 含第三方表格库或 UI 框架`);
  }

  /* 3) 公开面唯一 + 桶导出覆盖 */
  const entry = path.join(dir, 'src/index.mjs');
  const barrel = path.join(dir, 'src/table/index.mjs');
  check(fs.existsSync(entry), 'A05 缺公开面 src/index.mjs（#a05 唯一正门）');
  check(fs.existsSync(barrel), 'A05 缺桶导出 src/table/index.mjs');
  if (fs.existsSync(entry)) {
    const specs = [...stripComments(fs.readFileSync(entry, 'utf8')).matchAll(IMPORT_RE)].map((m) => m[1]);
    check(specs.length === 1 && specs[0] === './table/index.mjs', `A05 公开面不唯一：${specs.join(', ') || '无导出'}`);
  }
  const tableModules = walkMjs(path.join(dir, 'src/table')).filter((f) => path.basename(f) !== 'index.mjs');
  if (fs.existsSync(barrel)) {
    const barrelTxt = stripComments(fs.readFileSync(barrel, 'utf8'));
    for (const m of tableModules) {
      check(barrelTxt.includes(`'./${path.basename(m)}'`), `A05 桶导出漏掉模块：${path.basename(m)}`);
    }
  }

  /* 4) 契约一致性：table.md 每个模块有契约行，且行内声明的导出函数在源码中真实存在 */
  const contract = path.join(dir, 'contracts/table.md');
  check(fs.existsSync(contract), 'A05 缺 contracts/table.md 契约');
  if (fs.existsSync(contract)) {
    const txt = fs.readFileSync(contract, 'utf8');
    const rows = new Map();
    for (const line of txt.split('\n')) {
      const m = line.match(/^\|\s*`([^`]+\.mjs)`\s*\|\s*`([^`]+)`\s*\|/);
      if (m) rows.set(m[1], m[2].split('/').map((s) => s.trim()).filter(Boolean));
    }
    for (const m of tableModules) {
      const base = path.basename(m);
      const declared = rows.get(base);
      check(Array.isArray(declared) && declared.length > 0, `A05 契约未登记模块：${base}`);
      if (!declared) continue;
      const code = stripComments(fs.readFileSync(m, 'utf8'));
      const exported = new Set([...code.matchAll(/^export\s+function\s+([A-Za-z0-9_$]+)/gm)].map((x) => x[1]));
      for (const fn of declared) {
        check(exported.has(fn), `A05 契约声明的 ${base} 导出函数不存在：${fn}`);
      }
    }
    check(rows.size === tableModules.length, `A05 契约模块数与源码不一致：${rows.size} ≠ ${tableModules.length}`);
  }

  return { files, tableModules };
}

async function smoke(dir, errors) {
  if (dir !== defaultTarget) return; /* 负例夹具不跑行为冒烟 */
  let api;
  try {
    api = await import(pathToFileURL(path.join(dir, 'src/index.mjs')).href);
  } catch (e) {
    errors.push(`A05 公开面无法加载：${e.message}`);
    return;
  }
  const need = ['normalizeColumns', 'sortRows', 'filterRowsByColumns', 'paginateRows', 'emptyTableState', 'tableStateSnapshot', 'applyTableQuery'];
  for (const n of need) if (typeof api[n] !== 'function') errors.push(`A05 公开面缺函数：${n}`);
  if (errors.length) return;

  const columns = [{ field: 'name', cellType: 'text' }, { field: 'amount', cellType: 'number' }];
  const rows = [
    { id: 1, name: 'b', amount: 20 },
    { id: 2, name: 'a', amount: 5 },
    { id: 3, name: 'c', amount: null },
  ];
  const before = JSON.stringify(rows);
  const q = {
    rows, columns,
    sorting: [{ field: 'amount', dir: 'asc' }],
    columnFilters: { name: { operator: 'contains', value: '' } },
    pagination: { pageIndex: 0, pageSize: 2 },
  };
  const r1 = api.applyTableQuery(q);
  const r2 = api.applyTableQuery(q);
  if (JSON.stringify(r1) !== JSON.stringify(r2)) errors.push('A05 applyTableQuery 结果不确定');
  if (JSON.stringify(rows) !== before) errors.push('A05 计算污染了入参 rows（非纯函数）');
  if (r1.sortedRows.map((r) => r.id).join(',') !== '2,1,3') errors.push('A05 排序/空值末位语义异常');
  if (r1.pageRows.length !== 2 || r1.totalRows !== 3) errors.push('A05 分页语义异常');
  const srv = api.applyTableQuery({ ...q, dataMode: 'server', rowCount: 99 });
  if (srv.pageRows !== rows || srv.totalRows !== 99) errors.push('A05 server 模式未跳过本地计算');
  const snap = api.tableStateSnapshot(api.emptyTableState(), columns);
  if (JSON.stringify(snap) !== JSON.stringify(api.tableStateSnapshot(snap, columns))) {
    errors.push('A05 状态快照不幂等');
  }
}

async function main() {
  const errors = [];
  const { files, tableModules } = runChecks(target, errors);
  await smoke(target, errors);
  if (errors.length) {
    console.error(`✗ A05 端侧计算层内检查未通过（${errors.length} 项）：`);
    for (const e of errors) console.error(' - ' + e);
    return 1;
  }
  console.log(`✓ A05 端侧计算层内检查通过：${files.length} 个 .mjs / ${tableModules.length} 个纯计算模块 / 契约·公开面·纯性·行为冒烟齐全`);
  return 0;
}

if (selfTest) {
  const okErrors = [];
  runChecks(defaultTarget, okErrors);
  await smoke(defaultTarget, okErrors);
  assert.equal(okErrors.length, 0, '正例应通过：' + okErrors.join('；'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'a05-gate-selftest-'));
  try {
    fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'src/index.mjs'), "import fs from 'node:fs';\nexport const x = fs;\n");
    const badErrors = [];
    runChecks(tmp, badErrors);
    assert.ok(badErrors.some((e) => e.includes('导入非同层相对路径')), '负例应检出外部依赖');
    assert.ok(badErrors.some((e) => e.includes('Node 内建')), '负例应检出 Node 内建');
    console.log('✓ A05 层内门禁自测通过：正例绿、负例（node:fs 外部依赖）红');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  process.exit(0);
}

process.exit(await main());
