#!/usr/bin/env node
// R-ARCH-16 构建与交付模型门禁：
//   1) 平台依赖锁 platform.lock.json 存在且与 catalog.json / 项目声明一致（调 I04 锁校验 CLI）；
//   2) 裁剪边界：禁止新增整系统/整层 `export *` barrel 重导出（存量登记在 裁剪边界基线.json，只减不增），
//      避免平台代码模块级可达性裁剪被新 barrel 重新拖成全系统携带。
// 用法：node governance/J03_rules/门禁/检查构建交付模型.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../..');
const root = path.resolve(platformRoot, '..');
const errors = [];

// 1) 平台依赖锁
const lockfileCli = path.join(platformRoot, 'delivery/I04_artifact/src/lockfile.mjs');
const res = spawnSync(process.execPath, [lockfileCli, '--check'], { cwd: root, encoding: 'utf8' });
if (res.status !== 0) errors.push(`平台依赖锁校验失败：${(res.stderr || res.stdout || '').trim()}`);

// 2) 裁剪边界：扫描系统门面与层 index 的 export * 重导出，只允许基线内存量
const baselineFile = path.join(here, '裁剪边界基线.json');
const baseline = fs.existsSync(baselineFile) ? JSON.parse(fs.readFileSync(baselineFile, 'utf8')) : null;
if (!baseline || baseline.schema !== 'kaiwu.pruning-barrel-baseline/1') {
  errors.push(`裁剪边界基线缺失或 schema 不符：${path.relative(root, baselineFile)}`);
} else {
  const allowed = new Set([...(baseline.systemFacadeBarrels || []), ...(baseline.layerIndexBarrels || [])]);
  const hits = [];
  const dirs = fs.readdirSync(path.join(platformRoot), { withFileTypes: true }).filter((e) => e.isDirectory());
  for (const d of dirs) {
    const facade = path.join(platformRoot, d.name, 'index.mjs');
    if (fs.existsSync(facade)) collect(facade);
  }
  for (const f of walk(path.join(platformRoot))) {
    const rel = path.relative(root, f).split(path.sep).join('/');
    if (/^platform\/[^/]+\/[^/]+\/src\/index\.mjs$/.test(rel)) collect(f);
  }
  function collect(file) {
    for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
      const line = raw.trim();
      if (line.startsWith('export *')) hits.push(`${path.relative(root, file).split(path.sep).join('/')}: ${line}`);
    }
  }
  const added = hits.filter((h) => !allowed.has(h));
  for (const h of added) {
    errors.push(`新增破坏模块裁剪的 barrel 重导出（R-ARCH-16）：${h}；请改为具名导出/按需子路径，存量基线只减不增`);
  }
  const removed = [...allowed].filter((a) => !hits.includes(a));
  console.log(`裁剪边界：系统门面+层 index 共 ${hits.length} 条 export *（基线 ${allowed.size} 条；新增 ${added.length}；基线可回收 ${removed.length} 条）`);
}

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'out', 'data'].includes(e.name)) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(abs);
    else if (e.isFile()) yield abs;
  }
}

if (errors.length) {
  console.error('✗ 构建与交付模型门禁未通过：');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log('构建与交付模型门禁通过：平台依赖锁与 catalog/声明一致；无新增破坏裁剪的 export * barrel。');
