/** 零第三方依赖构建：将 src 下 TypeScript 编译为可发布的 ESM 产物到 dist。 */
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import type { Dirent } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';

const root = dirname(fileURLToPath(import.meta.url));
const srcDir = join(root, 'src');
const outDir = join(root, 'dist');

async function listTs(dir: string): Promise<string[]> {
  const out: string[] = [];
  let entries: Dirent[];
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listTs(full)));
    else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) out.push(full);
  }
  return out;
}

export async function build(): Promise<string[]> {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const written: string[] = [];
  for (const file of await listTs(srcDir)) {
    const rel = relative(srcDir, file);
    const raw = await readFile(file, 'utf8');
    const stripped = stripTypeScriptTypes(raw, { mode: 'strip', sourceUrl: rel })
      .replace(/((?:from|import)\s*['"])(\.\.?\/[^'"]+)\.ts(['"])/g, '$1$2.mjs$3');
    const target = join(outDir, rel.replace(/\.ts$/, '.mjs'));
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, stripped, 'utf8');
    written.push(relative(root, target));
  }
  return written;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const written = await build();
  console.log(`[build] CLI/库构建完成：${written.length} 个产物，零第三方依赖、零平台引用。`);
}
