/**
 * 全栈客户端构建：esbuild 打包浏览器 hydration 入口（框架运行时随包内联，产物零运行依赖），
 * 页面模板、组件外观与令牌一并落到 dist，由服务端按请求做框架渲染并注入同一份数据。
 *
 * 产物怎么来的逻辑统一在 `build-support.ts`；本形态只多一件事：服务端要的那份站点样式也要随产物落地。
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

  await bundleBrowserEntry({ entry: join(srcDir, 'main.ts'), outfile: join(outDir, 'app.js'), react: true });
  written.push(relative(root, join(outDir, 'app.js')));

  const sheets = await Promise.all(PRODUCT_STYLESHEETS.map(([id, file]) => readFile(assetFile(root, id, file), 'utf8')));
  await writeFile(join(outDir, 'components.css'), sheets.join('\n'), 'utf8');
  written.push(relative(root, join(outDir, 'components.css')));

  await copyFile(join(srcDir, 'styles.css'), join(outDir, 'styles.css'));
  written.push(relative(root, join(outDir, 'styles.css')));
  return written;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const written = await build();
  console.log(`[build] 全栈客户端构建完成：${written.length} 个产物，零运行依赖、零平台引用。`);
}
