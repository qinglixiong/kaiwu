/**
 * 静态站点构建：esbuild 打包浏览器入口（React 运行时随包内联，产物零运行依赖），
 * 构建期用 react-dom/server 预渲染静态标记，产物可直接用浏览器打开，不需要 Node 服务。
 * 同时保留既有产物契约：`src` 下每个 .ts 模块在 dist 同路径编译为 .mjs（零依赖 stripTypeScriptTypes）。
 */
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import type { Dirent } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build as bundle } from 'esbuild';
import { App } from './src/app.ts';

const root = dirname(fileURLToPath(import.meta.url));
const srcDir = join(root, 'src');
const outDir = join(root, 'dist');
/** 组件资产自带外观层，令牌层是外观的唯一样式来源；构建期按顺序拼接成一份样式表。 */
const STYLESHEETS = [
  'assets/cockpit-tokens/appearance/tokens.css',
  'assets/cockpit-tokens/appearance/base.css',
  'assets/button/appearance/look.css',
  'assets/dialog/appearance/look.css',
];
const OUTLET = '<!--ssr-outlet-->';

async function listSourceFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  let entries: Dirent[];
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listSourceFiles(full)));
    else if (entry.isFile() && !entry.name.startsWith('.')) out.push(full);
  }
  return out;
}

async function compileModules(): Promise<string[]> {
  const written: string[] = [];
  for (const file of await listSourceFiles(srcDir)) {
    const rel = relative(srcDir, file);
    if (extname(file) !== '.ts' || file.endsWith('.d.ts')) continue;
    const raw = await readFile(file, 'utf8');
    const stripped = stripTypeScriptTypes(raw, { mode: 'strip', sourceUrl: rel })
      .replace(/((?:from|import)\s*['"])(\.\.?\/[^'"]+)\.ts(['"])/g, '$1$2.mjs$3');
    const target = join(outDir, rel.replace(/\.ts$/, '.mjs'));
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, stripped, 'utf8');
    written.push(relative(root, target));
  }
  return written;
}

export async function build(): Promise<string[]> {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const written: string[] = [];

  written.push(...await compileModules());

  await bundle({
    entryPoints: [join(srcDir, 'main.ts')],
    outfile: join(outDir, 'app.js'),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    jsx: 'transform',
    jsxFactory: 'React.createElement',
    jsxFragment: 'React.Fragment',
    logLevel: 'silent',
  });
  written.push(relative(root, join(outDir, 'app.js')));

  const html = await readFile(join(srcDir, 'index.html'), 'utf8');
  const markup = renderToStaticMarkup(React.createElement(App));
  if (!html.includes(OUTLET)) throw new Error(`index.html 缺少预渲染出口：${OUTLET}`);
  await writeFile(join(outDir, 'index.html'), html.replace(OUTLET, markup), 'utf8');
  written.push(relative(root, join(outDir, 'index.html')));

  const sheets = await Promise.all(STYLESHEETS.map((file) => readFile(join(root, file), 'utf8')));
  await writeFile(join(outDir, 'components.css'), sheets.join('\n'), 'utf8');
  written.push(relative(root, join(outDir, 'components.css')));

  await copyFile(join(srcDir, 'styles.css'), join(outDir, 'styles.css'));
  written.push(relative(root, join(outDir, 'styles.css')));
  return written;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const written = await build();
  console.log(`[build] 构建完成：${written.length} 个产物，零运行依赖、零平台引用。`);
}
