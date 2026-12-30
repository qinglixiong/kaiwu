/**
 * 产品构建脚本的共享实现：产物怎么来只在这里回答一次。
 *
 * 由 Profile 的 `sharedFiles` 并入产品根，各 Profile 的 `build.ts` 只留下自己的产物清单与差异部分
 * （是否带 index.html、是否用页面声明生成文档、是否只产一个 .mjs）。
 * 全部走 Node 原生类型剥离与 esbuild，产物零运行依赖、零平台源码引用。
 */
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync, type Dirent } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';

/** 产品样式来源：按依赖入口解析版本目录，不写死副本路径；令牌层是外观的唯一样式来源。 */
export const PRODUCT_STYLESHEETS: ReadonlyArray<readonly [string, string]> = [
  ['cockpit-tokens', 'appearance/tokens.css'],
  ['cockpit-tokens', 'appearance/base.css'],
  ['button', 'appearance/look.css'],
  ['dialog', 'appearance/look.css'],
];

/** 平台仓根：从项目根向上找到带平台工具链的目录，模板源码态据此引用同仓资产。 */
function findPlatformRepoRoot(from: string): string {
  let dir = from;
  for (let depth = 0; depth < 8; depth += 1) {
    if (existsSync(join(dir, 'platform', 'tools', 'platform-deps.ts'))) return dir;
    const up = dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  throw new Error(`找不到平台仓库根：${from}`);
}

/**
 * 依赖资产里的某个文件。安装态（产品）从 `deps/assets/<id>/entry.json` 读版本；
 * 源码态（模板在本仓自测）按模板的 `kaiwu.platform-deps.json` 声明的来源取同仓资产。
 * 两态同一份构建脚本，换版本或换位置都不用改脚本。
 */
export function assetFile(projectRoot: string, assetId: string, assetRelative: string): string {
  const installed = join(projectRoot, 'deps', 'assets', assetId);
  const entryFile = join(installed, 'entry.json');
  if (existsSync(entryFile)) {
    const { version } = JSON.parse(readFileSync(entryFile, 'utf8')) as { version: string };
    return join(installed, version, assetRelative);
  }
  const declarationFile = join(projectRoot, 'kaiwu.platform-deps.json');
  if (!existsSync(declarationFile)) {
    throw new Error(`依赖未安装且没有模板声明：${assetId}（缺 ${declarationFile}）`);
  }
  const declaration = JSON.parse(readFileSync(declarationFile, 'utf8')) as {
    dependencies?: ReadonlyArray<{ name: string; kind: string; source: string }>;
  };
  const dependency = declaration.dependencies?.find((item) => item.name === assetId && item.kind === 'assets');
  if (dependency === undefined) {
    throw new Error(`模板没有声明资产依赖：${assetId}（在 kaiwu.platform-deps.json 补一条 assets 依赖）`);
  }
  return join(findPlatformRepoRoot(projectRoot), dependency.source, assetRelative);
}

/** 递归列出目录里的普通文件（跳过点文件与 node_modules），构建脚本只按这份清单干活。 */
export async function listFiles(directory: string): Promise<string[]> {
  const out: string[] = [];
  let entries: Dirent[];
  try { entries = await readdir(directory, { withFileTypes: true }); } catch { return out; }
  for (const entry of entries) {
    if (entry.name === 'node_modules') continue;
    const full = join(directory, entry.name);
    if (entry.isDirectory()) out.push(...(await listFiles(full)));
    else if (entry.isFile() && !entry.name.startsWith('.')) out.push(full);
  }
  return out;
}

/** 把 src 下每个 .ts 逐模块编译成 dist 同路径 .mjs：类型剥离 + 相对导入后缀改写，附 .d.ts 跳过。 */
export async function compileModules(options: { root: string; srcDir: string; outDir: string }): Promise<string[]> {
  const written: string[] = [];
  for (const file of await listFiles(options.srcDir)) {
    const rel = relative(options.srcDir, file);
    if (extname(file) !== '.ts' || file.endsWith('.d.ts')) continue;
    const raw = await readFile(file, 'utf8');
    const stripped = stripTypeScriptTypes(raw, { mode: 'strip', sourceUrl: rel })
      .replace(/((?:from|import)\s*['"])(\.\.?\/[^'"]+)\.ts(['"])/g, '$1$2.mjs$3');
    const target = join(options.outDir, rel.replace(/\.ts$/, '.mjs'));
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, stripped, 'utf8');
    written.push(relative(options.root, target));
  }
  return written;
}

/** 单文件版本，给只产一个 .mjs 的形态（Worker、自定义项目）。 */
export async function compileSingleModule(options: { root: string; src: string; out: string; sourceUrl: string }): Promise<string> {
  const raw = await readFile(options.src, 'utf8');
  const code = stripTypeScriptTypes(raw, { mode: 'strip', sourceUrl: options.sourceUrl });
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, code, 'utf8');
  return relative(options.root, options.out);
}

/**
 * 把浏览器入口打成单个 IIFE（框架运行时随包内联）；`react` 打开 React JSX 转换。
 * 返回打包结果文本：给 `outfile` 时同时落盘，不给时只返回（文档内联脚本的形态用）。
 * esbuild 只在真正打包的形态按需加载：纯编译的产物不因此多一条构建期依赖。
 */
export async function bundleBrowserEntry(options: { entry: string; outfile?: string; react?: boolean }): Promise<string> {
  const { build } = await import('esbuild');
  const result = await build({
    entryPoints: [options.entry],
    outfile: options.outfile ?? 'bundle.js',
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    write: false,
    ...(options.react === true ? { jsx: 'transform' as const, jsxFactory: 'React.createElement', jsxFragment: 'React.Fragment' } : {}),
    logLevel: 'silent',
  });
  const code = result.outputFiles?.[0]?.text ?? '';
  if (options.outfile !== undefined) {
    await mkdir(dirname(options.outfile), { recursive: true });
    await writeFile(options.outfile, code, 'utf8');
  }
  return code;
}
