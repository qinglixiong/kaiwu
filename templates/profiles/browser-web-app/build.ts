/** 零第三方依赖构建：用 Node 原生 stripTypeScriptTypes 将 src 下 .ts 转为 ESM，并复制静态资源到 dist。 */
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
    const ext = extname(file);
    if (ext === '.ts' && !file.endsWith('.d.ts')) {
      const raw = await readFile(file, 'utf8');
      const stripped = stripTypeScriptTypes(raw, { mode: 'strip', sourceUrl: rel })
        .replace(/((?:from|import)\s*['"])(\.\.?\/[^'"]+)\.ts(['"])/g, '$1$2.mjs$3');
      const target = join(outDir, rel.replace(/\.ts$/, '.mjs'));
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, stripped, 'utf8');
      written.push(relative(root, target));
    } else {
      const target = join(outDir, rel);
      await mkdir(dirname(target), { recursive: true });
      await copyFile(file, target);
      written.push(relative(root, target));
    }
  }
  return written;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const written = await build();
  console.log(`[build] 构建完成：${written.length} 个产物，零第三方依赖、零平台引用。`);
}
