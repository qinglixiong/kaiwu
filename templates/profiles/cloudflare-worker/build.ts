/** 零第三方依赖构建：将 src/worker.ts 转为可部署的 dist/worker.mjs。 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';

const root = dirname(fileURLToPath(import.meta.url));
const src = join(root, 'src/worker.ts');
const out = join(root, 'dist/worker.mjs');

export async function build(): Promise<string[]> {
  const raw = await readFile(src, 'utf8');
  const code = stripTypeScriptTypes(raw, { mode: 'strip', sourceUrl: 'src/worker.ts' });
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, code, 'utf8');
  return [relative(root, out)];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const written = await build();
  console.log(`[build] Worker 构建完成：${written.length} 个产物，零第三方依赖、零平台引用。`);
}
