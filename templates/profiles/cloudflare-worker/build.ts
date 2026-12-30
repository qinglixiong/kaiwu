/** Worker 构建：把 src/worker.ts 编译成可部署的 dist/worker.mjs（零第三方依赖）。 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileSingleModule } from '#kaiwu/build-support';

const root = dirname(fileURLToPath(import.meta.url));

export async function build(): Promise<string[]> {
  return [await compileSingleModule({ root, src: join(root, 'src/worker.ts'), out: join(root, 'dist/worker.mjs'), sourceUrl: 'src/worker.ts' })];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const written = await build();
  console.log(`[build] Worker 构建完成：${written.length} 个产物，零第三方依赖、零平台引用。`);
}
