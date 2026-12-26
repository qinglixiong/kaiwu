/**
 * 零依赖构建：Node 24 原生 stripTypeScriptTypes 将 frontend/backend 的 .ts 编译为 dist/*.mjs。
 * 不读取仓库根装配配置或任何平台文件，仅处理本目录内源码与契约声明。
 */
import { readFile, writeFile, mkdir, readdir, rename, copyFile } from 'node:fs/promises';
import type { Dirent } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';

type BuildTarget = 'frontend' | 'backend';

const root = dirname(fileURLToPath(import.meta.url));
const targets: BuildTarget[] = ['frontend', 'backend'];

async function writeIfChanged(file: string, content: string): Promise<boolean> {
  try {
    if ((await readFile(file, 'utf8')) === content) return false;
  } catch {
    // 首次生成
  }
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, content, 'utf8');
  await rename(tmp, file);
  return true;
}

async function listTs(dir: string): Promise<string[]> {
  const result: string[] = [];
  let entries: Dirent[];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return result;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'dist' || entry.name.startsWith('.')) continue;
      result.push(...(await listTs(full)));
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
      result.push(full);
    }
  }
  return result;
}

const toPosix = (p: string): string => p.split(sep).join('/');

function rewriteSpecifiers(code: string, outDir: string, target: BuildTarget): string {
  const contractsDir = join(root, 'contracts');
  return code.replace(
    /((?:from|import)\s*['"])(\.\.?\/[^'"]+)(['"])/g,
    (full: string, prefix: string, spec: string, quote: string): string => {
      const jsonMatch = /^\.\.\/contracts\/(.+\.json)$/.exec(spec);
      const jsonSpec = jsonMatch?.[1];
      if (jsonSpec) {
        const rel = toPosix(relative(outDir, join(contractsDir, jsonSpec)));
        const mapped = target === 'frontend' ? `./contracts/${jsonSpec}` : (rel.startsWith('.') ? rel : `./${rel}`);
        return `${prefix}${mapped}${quote}`;
      }
      // 项目源码对已安装能力包（assets/<cap>/src/*.ts）的相对引用，映射到编译产物 frontend/dist/assets/<cap>/src/*.mjs
      if (target === 'frontend' && spec.startsWith('../assets/')) {
        return `${prefix}./assets/${spec.slice('../assets/'.length).replace(/\.ts$/, '.mjs')}${quote}`;
      }
      if (spec.endsWith('.ts')) return `${prefix}${spec.slice(0, -3)}.mjs${quote}`;
      return full;
    },
  );
}

export async function build() {
  const written: string[] = [];
  for (const target of targets) {
    const outDir = join(root, target, 'dist');
    await mkdir(outDir, { recursive: true });
    for (const src of await listTs(join(root, target))) {
      const out = join(outDir, relative(join(root, target), src).replace(/\.ts$/, '.mjs'));
      const raw = await readFile(src, 'utf8');
      const stripped = stripTypeScriptTypes(raw, { mode: 'strip', sourceUrl: relative(root, src) });
      const code = rewriteSpecifiers(stripped, outDir, target);
      if (await writeIfChanged(out, code)) written.push(relative(root, out));
    }
    if (target === 'frontend') {
      const distContracts = join(outDir, 'contracts');
      await mkdir(distContracts, { recursive: true });
      const contractFiles = (await readdir(join(root, 'contracts'))).filter((f) => f.endsWith('.json'));
      for (const file of contractFiles) {
        const dest = join(distContracts, file);
        const src = join(root, 'contracts', file);
        if ((await readFile(src, 'utf8')) !== await readFile(dest, 'utf8').catch(() => '')) {
          await copyFile(src, dest);
          written.push(relative(root, dest));
        }
      }
    }
  }
  // 已安装能力包的随包源码：编译到 frontend/dist/assets/<cap>/，项目仅相对导入，零平台路径。
  const assetsDir = join(root, 'assets');
  const frontendDist = join(root, 'frontend', 'dist');
  for (const src of await listTs(assetsDir)) {
    const rel = relative(assetsDir, src);
    if (rel.includes('/tests/') || rel.startsWith('project-gate/')) continue;
    const out = join(frontendDist, 'assets', rel.replace(/\.ts$/, '.mjs'));
    const raw = await readFile(src, 'utf8');
    const stripped = stripTypeScriptTypes(raw, { mode: 'strip', sourceUrl: relative(root, src) });
    const code = rewriteSpecifiers(stripped, dirname(out), 'frontend');
    if (await writeIfChanged(out, code)) written.push(relative(root, out));
  }
  return written;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const written = await build();
  console.log(`[build] TS -> .mjs 完成：${written.length} 个产物更新，零第三方依赖、零平台引用。`);
}
