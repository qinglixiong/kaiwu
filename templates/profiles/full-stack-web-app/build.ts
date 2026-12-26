/** 零第三方依赖构建：将浏览器端 src/app.ts 编译到 dist/app.mjs，并复制静态资源。 */
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import type { Dirent } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';

const root = dirname(fileURLToPath(import.meta.url));
const srcDir = join(root, 'src');
const outDir = join(root, 'dist');

async function listFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  let entries: Dirent[];
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listFiles(full)));
    else if (entry.isFile() && !entry.name.startsWith('.')) out.push(full);
  }
  return out;
}

export async function build(): Promise<string[]> {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const written: string[] = [];
  for (const file of await listFiles(srcDir)) {
    const rel = relative(srcDir, file);
    if (rel === 'shared.ts') continue;
    const ext = extname(file);
    const targetRel = ext === '.ts' ? rel.replace(/\.ts$/, '.mjs') : rel;
    const target = join(outDir, targetRel);
    await mkdir(dirname(target), { recursive: true });
    if (ext === '.ts') {
      const raw = await readFile(file, 'utf8');
      const stripped = stripTypeScriptTypes(raw, { mode: 'strip', sourceUrl: rel })
        .replace(/((?:from|import)\s*['"])(\.\.?\/[^'"]+)\.ts(['"])/g, '$1$2.mjs$3');
      await writeFile(target, stripped, 'utf8');
    } else {
      await copyFile(file, target);
    }
    written.push(relative(root, target));
  }
  return written;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const written = await build();
  console.log(`[build] 全栈客户端构建完成：${written.length} 个产物，零第三方依赖、零平台引用。`);
}
