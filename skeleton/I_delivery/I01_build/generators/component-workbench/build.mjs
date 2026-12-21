#!/usr/bin/env node
// I01 组件展台生成器：A10 组件清单 → 独立展台页（dist/workbench，禁止手改）
// 用法：
//   node I_delivery/I01_build/generators/component-workbench/build.mjs           生成
//   node I_delivery/I01_build/generators/component-workbench/build.mjs --check   只比对，不一致退出 1
// 契约：真实预览走 A01 声明式 API + A08 VNode 字符串渲染；不读手写 HTML，不写时间戳，产物只由受管源码决定。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderStandalonePages } from './render.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../../..');
const skeleton = path.join(root, 'skeleton');
const outDir = path.join(skeleton, 'A_client/A10_design_system/dist/workbench');
const checkOnly = process.argv.includes('--check');

const { pages, entries } = await renderStandalonePages({ skeleton });
const expected = new Map(pages.map((p) => [p.file, p.html]));

let drift = 0;
if (checkOnly) {
  for (const [name, html] of expected) {
    const file = path.join(outDir, name);
    const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (before !== html) {
      console.error(`✗ 展台产物与清单/渲染源不一致：${path.relative(root, file)}（请重跑 component-workbench/build.mjs）`);
      drift++;
    }
  }
  if (fs.existsSync(outDir)) {
    for (const name of fs.readdirSync(outDir)) {
      if (name.endsWith('.html') && !expected.has(name)) {
        console.error(`✗ 展台目录存在多余产物：${path.relative(root, path.join(outDir, name))}`);
        drift++;
      }
    }
  }
  if (drift) process.exit(1);
  console.log(`✓ 组件展台产物一致：${pages.length} 页 / ${entries} 个组件清单`);
} else {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  for (const [name, html] of expected) fs.writeFileSync(path.join(outDir, name), html);
  console.log(`✓ 已生成组件展台：${pages.length} 页 / ${entries} 个组件清单 → ${path.relative(root, outDir)}`);
}