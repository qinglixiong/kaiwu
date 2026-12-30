/**
 * 浏览器应用构建：esbuild 把 React 客户端入口打成单个 IIFE（框架运行时随包内联，产物零运行依赖），
 * 静态资源与组件外观一并落到 dist，可直接静态托管或用浏览器打开。
 *
 * `index.html` 由 `pages.ts` 的页面声明（`renderMode: 'csr'`）经平台解析器与平台文档渲染函数生成，
 * 客户端脚本内联进文档，产物是一个自包含 html——双击用浏览器打开就能跑，不依赖 http 服务。
 *
 * 产物怎么来的逻辑（逐模块类型剥离、打包配置、样式按依赖入口拼接）统一在 `build-support.ts`，
 * 这里只声明本形态额外的产物：文档（由页面声明生成、客户端脚本内联）与站点样式。
 */
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderProductDocument } from '#kaiwu/product-document';
import { createPageResolver } from '#kaiwu/page-definition';
import { DEFAULT_RENDERER } from '#kaiwu/renderers';
import { PRODUCT_STYLESHEETS, assetFile, bundleBrowserEntry, compileModules } from '#kaiwu/build-support';
import { TITLE } from './src/meta.ts';
import { pages } from './src/pages.ts';

const root = dirname(fileURLToPath(import.meta.url));
const srcDir = join(root, 'src');
const outDir = join(root, 'dist');

const resolvePage = createPageResolver(pages, { render: DEFAULT_RENDERER, fallbackTitle: TITLE });

export async function build(): Promise<string[]> {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const written: string[] = [...await compileModules({ root, srcDir, outDir })];

  // 纯客户端形态：文档只有挂载点，没有首屏标记与应用载荷；客户端脚本内联，
  // 产物自包含——双击用浏览器打开就能跑，不依赖 http 服务与外部脚本加载。
  const client = await bundleBrowserEntry({ entry: join(srcDir, 'main.ts'), react: true });
  const document = await resolvePage(new URL('/', 'https://browser.kaiwu.local'));
  if (document === null) throw new Error('浏览器应用首页没有对应的页面声明：/');
  await writeFile(join(outDir, 'index.html'), renderProductDocument(document, { base: './', inlineClient: client }), 'utf8');
  written.push(relative(root, join(outDir, 'index.html')));

  const sheets = await Promise.all(PRODUCT_STYLESHEETS.map(([assetId, assetRelative]) => readFile(assetFile(root, assetId, assetRelative), 'utf8')));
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
