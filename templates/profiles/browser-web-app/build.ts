/**
 * 浏览器应用构建：esbuild 把 React 客户端入口打成单个 IIFE（框架运行时随包内联，产物零运行依赖），
 * 静态资源与组件外观一并落到 dist，可直接静态托管或用浏览器打开。
 *
 * 产物怎么来的逻辑（逐模块类型剥离、打包配置、样式按依赖入口拼接）统一在 `build-support.ts`，
 * 这里只声明本形态额外的产物：入口 HTML 与站点样式。
 */
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRODUCT_STYLESHEETS, assetFile, bundleBrowserEntry, compileModules } from '#kaiwu/build-support';

const root = dirname(fileURLToPath(import.meta.url));
const srcDir = join(root, 'src');
const outDir = join(root, 'dist');

export async function build(): Promise<string[]> {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const written: string[] = [...await compileModules({ root, srcDir, outDir })];

  await bundleBrowserEntry({ entry: join(srcDir, 'main.ts'), outfile: join(outDir, 'app.js') });
  written.push(relative(root, join(outDir, 'app.js')));

  await copyFile(join(srcDir, 'index.html'), join(outDir, 'index.html'));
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
