#!/usr/bin/env node
/** 发布包：把源预览页内联成自包含单文件（CSS/SVG 不越出站点根） */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const jobs = [
  ['preview/设计系统预览.html', 'preview/publish/site-preview'],
  ['preview/暗色预览.html', 'preview/publish/site-dark'],
  ['preview/视图层预览.html', 'preview/publish/site-view'],
];

for (const [srcRel, outRel] of jobs) {
  const src = path.join(root, srcRel);
  let html = fs.readFileSync(src, 'utf8');
  html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (m, href) => {
    if (/^https?:/.test(href)) return m;
    const file = path.resolve(path.dirname(src), href);
    if (!fs.existsSync(file)) throw new Error(`缺少样式：${href}`);
    return `<style>\n/* ${path.basename(file)} */\n${fs.readFileSync(file, 'utf8')}\n</style>`;
  });
  html = html.replace(/<img([^>]*?)src="([^"]+\.svg)"([^>]*)>/g, (m, pre, href, post) => {
    const file = path.resolve(path.dirname(src), href);
    let svg = fs.readFileSync(file, 'utf8').replace(/<\?xml[^>]*>\s*/, '');
    if (!/class=/.test(svg)) svg = svg.replace('<svg', '<svg class="ico-svg"');
    return svg;
  });
  if (/\.\.\//.test(html)) throw new Error(`${srcRel} 仍有 ../ 引用`);
  const outDir = path.join(root, outRel);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
  console.log(`✓ ${outRel}/index.html（${(html.length / 1024).toFixed(0)} KB）`);
  if (outRel.endsWith('site-preview')) {
    fs.writeFileSync(path.join(root, 'design-system.html'), html);
    console.log(`✓ design-system.html（唯一交付物，${(html.length / 1024).toFixed(0)} KB）`);
  }
}
