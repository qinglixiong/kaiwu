/** 自定义项目构建：把 main.ts 编译成 dist/main.mjs（零第三方依赖）。 */
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileSingleModule } from '#kaiwu/build-support';

const root = dirname(fileURLToPath(import.meta.url));

export async function build(): Promise<string[]> {
  return [await compileSingleModule({ root, src: join(root, 'main.ts'), out: join(root, 'dist/main.mjs'), sourceUrl: 'main.ts' })];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const written = await build();
  console.log(`[build] 自定义项目构建完成：${written.length} 个产物，零第三方依赖、零平台引用。`);
}
