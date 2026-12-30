/**
 * 静态站点构建：esbuild 打包浏览器入口（React 运行时随包内联，产物零运行依赖），
 * 构建期按页面声明求值并用平台宿主生成文档，产物可直接用浏览器打开，不需要 Node 服务。
 *
 * 产物怎么来的逻辑统一在 `build-support.ts`；本形态的差异是 index.html 由页面声明生成，而不是拷模板。
 */
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderProductDocument } from '#kaiwu/product-host';
import { createPageResolver } from '#kaiwu/page-definition';
import { DEFAULT_RENDERER } from '#kaiwu/renderers';
import { PRODUCT_STYLESHEETS, assetFile, bundleBrowserEntry, compileModules } from '#kaiwu/build-support';
import { pages } from './src/pages.ts';

const root = dirname(fileURLToPath(import.meta.url));
const srcDir = join(root, 'src');
const outDir = join(root, 'dist');

const resolvePage = createPageResolver(pages, {
  render: DEFAULT_RENDERER,
  fallbackTitle: '{{title}}',
});

export async function build(): Promise<string[]> {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const written: string[] = [...await compileModules({ root, srcDir, outDir })];

  await bundleBrowserEntry({ entry: join(srcDir, 'main.ts'), outfile: join(outDir, 'app.js'), react: true });
  written.push(relative(root, join(outDir, 'app.js')));

  const document = await resolvePage(new URL('/', 'https://static.kaiwu.local'));
  if (document === null) throw new Error('站点首页没有对应的页面声明：/');
  const client = await readFile(join(outDir, 'app.js'), 'utf8');
  await writeFile(join(outDir, 'index.html'), renderProductDocument(document, { base: './', inlineClient: client }), 'utf8');
  written.push(relative(root, join(outDir, 'index.html')));

  const sheets = await Promise.all(PRODUCT_STYLESHEETS.map(([id, file]) => readFile(assetFile(root, id, file), 'utf8')));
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
