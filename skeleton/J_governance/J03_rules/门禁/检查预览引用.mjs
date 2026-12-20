#!/usr/bin/env node
/**
 * 检查预览页引用（两件事）
 *   1) 源页 preview/*.html 的本地引用必须存在（允许 ../，供本地浏览）
 *   2) 发布包（各 site-* 目录下的 index.html）不得引用站点根之外的路径（否则上线必 404）
 * 用法：node 检查预览引用.mjs [--strict]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const strict = process.argv.includes('--strict');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const previewDir = path.join(root, '../preview');
const errors = [];

const scan = (file, baseDir, forbidUp) => {
  const html = fs.readFileSync(file, 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  for (const ref of new Set(refs)) {
    if (/^(https?:|data:|#|mailto:)/.test(ref)) continue;
    if (forbidUp && ref.startsWith('..')) errors.push(`${path.relative(previewDir, file)} 引用了站点根之外的路径：${ref}`);
    if (!fs.existsSync(path.resolve(baseDir, ref))) errors.push(`${path.relative(previewDir, file)} 引用了不存在的文件：${ref}`);
  }
};

const pages = fs.existsSync(previewDir) ? fs.readdirSync(previewDir).filter((f) => f.endsWith('.html')) : [];
pages.forEach((p) => scan(path.join(previewDir, p), previewDir, false));

const publishRoot = path.join(previewDir, 'publish');
const bundles = fs.existsSync(publishRoot)
  ? fs.readdirSync(publishRoot).filter((d) => fs.existsSync(path.join(publishRoot, d, 'index.html')))
  : [];
bundles.forEach((d) => scan(path.join(publishRoot, d, 'index.html'), path.join(publishRoot, d), true));

const deliverable = path.join(root, '../design-system.html');
if (!fs.existsSync(deliverable)) errors.push('缺少唯一交付物 design-system.html（跑 build-publish.mjs）');
else {
  const html = fs.readFileSync(deliverable, 'utf8');
  if (/\.\.\//.test(html)) errors.push('design-system.html 含越级路径，未自包含');
  if (!/data-brand="cockpit"/.test(html)) errors.push('design-system.html 未绑定默认品牌 cockpit');
  const bundle = path.join(previewDir, 'publish/site-preview/index.html');
  if (fs.existsSync(bundle) && fs.readFileSync(bundle, 'utf8') !== html) errors.push('design-system.html 与发布包不一致（跑 build-publish.mjs）');
}

console.log(`预览引用检查：源页 ${pages.length} 个 / 发布包 ${bundles.length} 个 / 交付物 1 个`);
if (errors.length) {
  errors.forEach((e) => console.log(`- ${e}`));
  if (strict) process.exit(1);
} else {
  console.log('✓ 源页引用均存在；发布包自包含，无越出站点根的路径');
}
