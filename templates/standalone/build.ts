/**
 * 轻量构建：本地 TypeScript 类型检查 + Node 原生 stripTypeScriptTypes 将 frontend/backend 的 .ts 编译为 dist/*.mjs。
 * 只处理本目录内源码与契约声明，不读取仓库根或平台文件。
 */
import { readFile, writeFile, mkdir, readdir, rename, copyFile } from 'node:fs/promises';
import type { Dirent } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createRequire, stripTypeScriptTypes } from 'node:module';

const root = dirname(fileURLToPath(import.meta.url));
const targets = ['frontend', 'backend'];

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

function rewriteSpecifiers(code: string, outDir: string, target: string): string {
  const contractsDir = join(root, 'contracts');
  return code.replace(
    /((?:from|import)\s*['"])(\.\.?\/[^'"]+)(['"])/g,
    (full: string, prefix: string, spec: string, quote: string): string => {
      const jsonMatch = /^\.\.\/contracts\/(.+\.json)$/.exec(spec);
      if (jsonMatch) {
        const contractRel = jsonMatch[1];
        if (contractRel === undefined) return full;
        const rel = toPosix(relative(outDir, join(contractsDir, contractRel)));
        const mapped = target === 'frontend' ? `./contracts/${contractRel}` : (rel.startsWith('.') ? rel : `./${rel}`);
        return `${prefix}${mapped}${quote}`;
      }
      if (spec.endsWith('.ts')) return `${prefix}${spec.slice(0, -3)}.mjs${quote}`;
      return full;
    },
  );
}

export async function resolveTsc(): Promise<string> {
  try {
    const requireFromTemplate = createRequire(join(root, 'package.json'));
    const pkgPath = requireFromTemplate.resolve('typescript/package.json');
    const pkg = JSON.parse(await readFile(pkgPath, 'utf8')) as { bin?: string | Record<string, string> };
    const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.tsc;
    if (!bin) throw new Error('typescript 包未声明 tsc 入口');
    return join(dirname(pkgPath), bin);
  } catch (error) {
    throw new Error(`未找到 TypeScript 编译器：请在项目目录执行 npm install 后重试（${error instanceof Error ? error.message : String(error)}）`);
  }
}

export async function build(): Promise<string[]> {
  const tsc = await resolveTsc();
  for (const config of ['frontend/tsconfig.json', 'backend/tsconfig.json']) {
    const typecheck = spawnSync(process.execPath, [tsc, '--noEmit', '-p', join(root, config)], { cwd: root, encoding: 'utf8' });
    if (typecheck.status !== 0) {
      throw new Error(`TypeScript typecheck failed for ${config} (exit ${typecheck.status ?? 'unknown'}):\n${typecheck.stdout ?? ''}${typecheck.stderr ?? ''}`);
    }
  }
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
  return written;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const written = await build();
  console.log(`[build] TS -> .mjs 完成：${written.length} 个产物更新，零第三方依赖、零平台引用。`);
}