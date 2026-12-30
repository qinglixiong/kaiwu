/** CLI/库构建：把 src 下 TypeScript 逐模块编译成可发布的 ESM 产物到 dist（零第三方依赖）。 */
import { mkdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileModules } from '#kaiwu/build-support';

const root = dirname(fileURLToPath(import.meta.url));
const srcDir = join(root, 'src');
const outDir = join(root, 'dist');

export async function build(): Promise<string[]> {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  return compileModules({ root, srcDir, outDir });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const written = await build();
  console.log(`[build] CLI/库构建完成：${written.length} 个产物，零第三方依赖、零平台引用。`);
}
