#!/usr/bin/env node
/** 发布包：门户 + 视图数据内联成一个自包含单文件（唯一线上入口） */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const srcRel = 'preview/index.html';
const outRel = 'preview/publish/site-portal';

const src = path.join(root, srcRel);
let html = fs.readFileSync(src, 'utf8');
const scriptTag = '<script src="assets/views.js"></script>';
if (!html.includes(scriptTag)) throw new Error('门户未引用 assets/views.js，先跑 build-portal.mjs');
const viewsJs = fs.readFileSync(path.join(root, 'preview/assets/views.js'), 'utf8');
html = html.replace(scriptTag, `<script>\n${viewsJs}</script>`);
if (/(?:src|href)="\.\.?\//.test(html)) throw new Error('发布包仍有相对引用，无法独立上线');
const outDir = path.join(root, outRel);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'index.html'), html);
console.log(`✓ ${outRel}/index.html（${(html.length / 1024).toFixed(0)} KB）`);
