/**
 * 静态站点构建：esbuild 打包浏览器入口（React 运行时随包内联，产物零运行依赖），
 * 构建期按页面声明求值并用平台宿主生成文档，产物可直接用浏览器打开，不需要 Node 服务。
 * 同时保留既有产物契约：`src` 下每个 .ts 模块在 dist 同路径编译为 .mjs（零依赖 stripTypeScriptTypes）。
 */
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { readFileSync, type Dirent } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build as bundle } from 'esbuild';
import { renderProductDocument } from '#kaiwu/app-host';
import { createPageResolver } from '#kaiwu/page-definition';
import { pages } from './src/pages.ts';

const root = dirname(fileURLToPath(import.meta.url));
const srcDir = join(root, 'src');
const outDir = join(root, 'dist');

/** 样式来源：按依赖入口解析版本目录，不写死副本路径。 */
const STYLESHEETS: ReadonlyArray<readonly [string, string]> = [
  ['cockpit-tokens', 'appearance/tokens.css'],
  ['cockpit-tokens', 'appearance/base.css'],
  ['button', 'appearance/look.css'],
  ['dialog', 'appearance/look.css'],
];

function assetFile(assetId: string, assetRelative: string): string {
  const entry = JSON.parse(readFileSync(join(root, 'deps', 'assets', assetId, 'entry.json'), 'utf8')) as { version: string };
  return join(root, 'deps', 'assets', assetId, entry.version, assetRelative);
}

const resolvePage = createPageResolver(pages, {
  render: (node) => renderToStaticMarkup(node as React.ReactElement),
  fallbackTitle: '{{title}}',
});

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

  const document = await resolvePage(new URL('/', 'https://static.kaiwu.local'));
  if (document === null) throw new Error('站点首页没有对应的页面声明：/');
  const client = await readFile(join(outDir, 'app.js'), 'utf8');
  await writeFile(join(outDir, 'index.html'), renderProductDocument(document, { base: './', inlineClient: client }), 'utf8');
  written.push(relative(root, join(outDir, 'index.html')));

  const sheets = await Promise.all(STYLESHEETS.map(([id, file]) => readFile(assetFile(id, file), 'utf8')));
  await writeFile(join(outDir, 'components.css'), sheets.join('\n'), 'utf8');
  written.push(relative(root, join(outDir, 'components.css')));

  await copyFile(join(srcDir, 'styles.css'), join(outDir, 'styles.css'));
  written.push(relative(root, join(outDir, 'styles.css')));

  // sitemap 由路由表派生：给了站点地址才产出，避免写出没有绝对地址的假地图。
  const siteUrl = process.env.KAIWU_SITE_URL;
  if (siteUrl) {
    const base = siteUrl.replace(/\/+$/, '');
    const entries = pages.map((page) => `  <url><loc>${base}${page.path === '/' ? '/' : page.path}</loc></url>`).join('\n');
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
    await writeFile(join(outDir, 'sitemap.xml'), xml, 'utf8');
    written.push(relative(root, join(outDir, 'sitemap.xml')));
  }
  return written;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const written = await build();
  console.log(`[build] 构建完成：${written.length} 个产物，零运行依赖、零平台引用。`);
}
