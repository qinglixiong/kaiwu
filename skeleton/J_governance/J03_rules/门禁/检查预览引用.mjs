#!/usr/bin/env node
/**
 * 验收台完整性门禁（R-PV-01..06）
 *   1) 唯一入口 index.html 存在，且不引用站点根之外的路径
 *   2) 清单覆盖全部层（skeleton/A_client/A*）与全部视图文件
 *   3) 每个清单条目的内容都进了 views.js
 *   4) 视图文件里的本地引用不悬空
 *   5) 发布包内联了内容，且无相对路径
 * 用法：node 检查预览引用.mjs [--strict]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../../..');
const previewDir = path.join(repoRoot, 'preview');
const viewsDir = path.join(previewDir, 'views');
const strict = process.argv.includes('--strict');
const errors = [];

const read = (f) => fs.readFileSync(f, 'utf8');
const portal = path.join(previewDir, 'index.html');
const manifestFile = path.join(previewDir, 'manifest.json');
const viewsJsFile = path.join(previewDir, 'assets/views.js');
const portalSrc = path.join(repoRoot, 'skeleton/I_delivery/I01_build/build-portal.mjs');

if (!fs.existsSync(portal)) errors.push('缺门户入口 preview/index.html（跑 build-portal.mjs）');
if (!fs.existsSync(manifestFile)) errors.push('缺清单 preview/manifest.json（跑 build-portal.mjs）');
if (!fs.existsSync(viewsJsFile)) errors.push('缺内容包 preview/assets/views.js（跑 build-portal.mjs）');
if (!fs.existsSync(portalSrc)) errors.push('缺门户生成器 build-portal.mjs');

let manifest = { layers: [], entries: [] };
if (fs.existsSync(manifestFile)) manifest = JSON.parse(read(manifestFile));

if (fs.existsSync(portal)) {
  const html = read(portal);
  if (/(?:src|href)="\.\.?\//.test(html)) errors.push('index.html 含相对越级引用，线上会 404');
  const externals = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1])
    .filter((u) => !/^(#|https?:|data:)/.test(u));
  for (const u of externals) {
    if (!fs.existsSync(path.join(previewDir, u))) errors.push(`index.html 引用了不存在的文件：${u}`);
  }
  if (!html.includes('assets/views.js')) errors.push('index.html 未引用 assets/views.js');
}

/* 清单必须覆盖 A_client 下的每一层 */
const clientDir = path.join(repoRoot, 'skeleton/A_client');
const layerDirs = fs.existsSync(clientDir) ? fs.readdirSync(clientDir).filter((d) => /^A\d\d_/.test(d)) : [];
const layerIds = new Set((manifest.layers || []).map((l) => l.id));
for (const d of layerDirs) {
  if (!layerIds.has(d.slice(0, 3))) errors.push(`层 ${d.slice(0, 3)} 未进验收台清单`);
}

/* 生成器里登记的视图 → 文件，反过来校验目录里没有漏挂的视图 */
const viewFiles = new Map();
if (fs.existsSync(portalSrc)) {
  const src = read(portalSrc);
  for (const m of src.matchAll(/\{\s*id:\s*'([\w-]+)',\s*layer:\s*'(A\d\d)',[^}]*?file:\s*'([^']+)'\s*\}/g)) {
    viewFiles.set(m[1], m[3]);
  }
}
const files = fs.existsSync(viewsDir) ? fs.readdirSync(viewsDir).filter((f) => f.endsWith('.html')) : [];
const registeredFiles = new Set(viewFiles.values());
for (const f of files) {
  if (!registeredFiles.has(f)) errors.push(`views/${f} 未登记进 build-portal 的 VIEWS，用户点不到`);
}
for (const [id, f] of viewFiles) {
  if (!fs.existsSync(path.join(viewsDir, f))) errors.push(`VIEWS 登记的 views/${f} 不存在（id=${id}）`);
}

/* 每个条目的内容都必须进了 views.js */
if (fs.existsSync(viewsJsFile)) {
  const js = read(viewsJsFile);
  for (const e of manifest.entries || []) {
    if (!js.includes(`"${e.id}":`)) errors.push(`views.js 缺内容：${e.id}`);
  }
}

/* 视图页的本地引用不得悬空 */
for (const f of files) {
  const html = read(path.join(viewsDir, f));
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1])
    .filter((u) => !/^(#|https?:|data:)/.test(u));
  for (const u of refs) {
    if (!fs.existsSync(path.resolve(viewsDir, u))) errors.push(`views/${f} 引用了不存在的文件：${u}`);
  }
}

/* 发布包必须自包含 */
const bundle = path.join(previewDir, 'publish/site-portal/index.html');
if (!fs.existsSync(bundle)) errors.push('缺发布包 publish/site-portal/index.html（跑 build-publish.mjs）');
else {
  const html = read(bundle);
  if (/(?:src|href)="\.\.?\//.test(html)) errors.push('发布包含相对引用，线上会 404');
  if (!html.includes('window.__VIEWS__')) errors.push('发布包未内联内容包');
}

console.log(`验收台检查：${(manifest.layers || []).length} 层 / ${(manifest.entries || []).length} 个条目 / 视图文件 ${files.length} 个 / 发布包 ${fs.existsSync(bundle) ? 1 : 0} 个`);
if (errors.length) {
  errors.forEach((e) => console.log(`- ${e}`));
  if (strict) process.exit(1);
} else {
  console.log('✓ 入口、清单、内容、发布包四者一致，本地与线上均可独立打开');
}
