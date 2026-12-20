#!/usr/bin/env node
/**
 * 预览门户完整性门禁（R-PV-01..05）
 * 唯一入口 preview/index.html 必须覆盖全部视图，且本地与线上两种形态都能独立工作。
 * 用法：node 检查预览引用.mjs [--strict]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const previewDir = path.resolve(here, '../../../../preview');
const viewsDir = path.join(previewDir, 'views');
const strict = process.argv.includes('--strict');
const errors = [];

const read = (f) => fs.readFileSync(f, 'utf8');
const portal = path.join(previewDir, 'index.html');
const manifestFile = path.join(previewDir, 'manifest.json');
const viewsJsFile = path.join(previewDir, 'assets/views.js');

if (!fs.existsSync(portal)) errors.push('缺门户入口 preview/index.html（跑 build-portal.mjs）');
if (!fs.existsSync(manifestFile)) errors.push('缺视图清单 preview/manifest.json（跑 build-portal.mjs）');
if (!fs.existsSync(viewsJsFile)) errors.push('缺视图数据 preview/assets/views.js（跑 build-portal.mjs）');

let manifest = { views: [] };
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

if (fs.existsSync(viewsJsFile)) {
  const js = read(viewsJsFile);
  for (const v of manifest.views) {
    if (!js.includes(`"${v.id}":`)) errors.push(`views.js 缺视图数据：${v.id}`);
  }
}

const files = fs.existsSync(viewsDir) ? fs.readdirSync(viewsDir).filter((f) => f.endsWith('.html')) : [];
const listed = new Set(manifest.views.map((v) => v.file));
for (const f of files) {
  if (!listed.has(f)) errors.push(`views/${f} 未登记进门户清单，用户点不到`);
}
for (const v of manifest.views) {
  const file = path.join(viewsDir, v.file);
  if (!fs.existsSync(file)) { errors.push(`清单登记的 views/${v.file} 不存在`); continue; }
  const html = read(file);
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1])
    .filter((u) => !/^(#|https?:|data:)/.test(u));
  for (const u of refs) {
    if (!fs.existsSync(path.resolve(viewsDir, u))) errors.push(`views/${v.file} 引用了不存在的文件：${u}`);
  }
}

const bundle = path.join(previewDir, 'publish/site-portal/index.html');
if (!fs.existsSync(bundle)) errors.push('缺发布包 publish/site-portal/index.html（跑 build-publish.mjs）');
else {
  const html = read(bundle);
  if (/(?:src|href)="\.\.?\//.test(html)) errors.push('发布包含相对引用，线上会 404');
  if (!html.includes('window.__VIEWS__')) errors.push('发布包未内联视图数据');
}

console.log(`预览门户检查：清单 ${manifest.views.length} 个视图 / 视图文件 ${files.length} 个 / 发布包 ${fs.existsSync(bundle) ? 1 : 0} 个`);
if (errors.length) {
  errors.forEach((e) => console.log(`- ${e}`));
  if (strict) process.exit(1);
} else {
  console.log('✓ 唯一入口覆盖全部视图，本地与线上形态均自包含');
}
