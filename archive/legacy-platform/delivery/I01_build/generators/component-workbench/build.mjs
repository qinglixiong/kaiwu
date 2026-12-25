#!/usr/bin/env node
// I01 组件展台生成器：A10 组件清单 → 单壳独立导出（dist/workbench，禁止手改）
// 目录：index.html（唯一入口）+ assets/workbench.{css,js}（共享资源）+ data/chunks/*.js（按组件详情分片）
// 用法：
//   node delivery/I01_build/generators/component-workbench/build.mjs           生成
//   node delivery/I01_build/generators/component-workbench/build.mjs --check   只比对，不一致退出 1
// 契约：真实预览走 A01 声明式 API + A08 VNode 字符串渲染；不读手写 HTML，不写时间戳，产物只由受管源码决定。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  renderWorkbenchProjection,
  buildWorkbenchRoutes,
  collectWorkbenchStandaloneCss,
  composeWorkbenchStandalonePage,
  loadConfigTheme,
} from './render.mjs';
import { makeWorkbenchChunk } from './chunks.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../../..');
const skeleton = path.join(root, 'platform');
const outDir = path.join(skeleton, 'design-system/A10_design_system/dist/workbench');
const checkOnly = process.argv.includes('--check');

const projection = await renderWorkbenchProjection({ skeleton });
const workbenchTheme = await loadConfigTheme();
const chunkIdByKey = new Map();
const chunkFiles = new Map();
for (const component of projection.components) {
  const chunk = makeWorkbenchChunk(component.key, component.html);
  if (chunkFiles.has(chunk.id) && chunkFiles.get(chunk.id) !== chunk.code) {
    throw new Error(`组件展台分片 ID 冲突：${chunk.id}（${component.key}）`);
  }
  chunkIdByKey.set(component.key, chunk.id);
  chunkFiles.set(chunk.id, chunk.code);
}
const routes = buildWorkbenchRoutes(projection.components, chunkIdByKey);

const files = new Map();
files.set('index.html', composeWorkbenchStandalonePage(projection, { routes, theme: workbenchTheme }));
files.set('assets/workbench.css', collectWorkbenchStandaloneCss(skeleton, projection));
files.set('assets/workbench.js', projection.runtime);
for (const [id, code] of chunkFiles) files.set(`data/chunks/${id}.js`, code);

function walk(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(abs, acc);
    else acc.push(path.relative(outDir, abs).split(path.sep).join('/'));
  }
  return acc;
}

let drift = 0;
if (checkOnly) {
  for (const [name, content] of files) {
    const file = path.join(outDir, name);
    const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (before !== content) {
      console.error(`✗ 展台产物与清单/渲染源不一致：${path.relative(root, file)}（请重跑 component-workbench/build.mjs）`);
      drift++;
    }
  }
  for (const name of walk(outDir)) {
    if (!files.has(name)) {
      console.error(`✗ 展台目录存在多余产物：${path.relative(root, path.join(outDir, name))}`);
      drift++;
    }
  }
  if (drift) process.exit(1);
  console.log(`✓ 组件展台产物一致：单壳入口 + ${chunkFiles.size} 个详情分片 / ${projection.components.length} 个组件清单`);
} else {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  for (const [name, content] of files) {
    const file = path.join(outDir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  console.log(`✓ 已生成组件展台：单壳入口 + ${files.size - 1} 个共享/分片文件 / ${projection.components.length} 个组件清单 → ${path.relative(root, outDir)}`);
}