#!/usr/bin/env node
/**
 * 应用运行时资源打包（ADR-20261230 D6 的交付形态）。
 *
 * 产品项目要跑外壳与页面，就必须有一份「与平台同源」的运行时：宿主入口、渲染层、布局与外观、公开契约。
 * 本工具按 `platform/app/runtime.json` 的清单把这份闭包复制到指定目录，并写 `runtime-manifest.json`
 * （逐文件 sha256 + 版本），供 `project create` 交付、发布包镜像与升级比对共用。
 *
 * 只读仓库、只写 `--out`；不发布、不改仓库。
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const RUNTIME_SPEC = 'platform/app/runtime.json';
export const MANIFEST_FILE = 'runtime-manifest.json';
/** 产物目录同时是一个可直接安装的包：产品以依赖形式消费平台运行时（D6）。 */
export const PACKAGE_FILE = 'package.json';
export const RUNTIME_PACKAGE_NAME = '@kaiwu/app-runtime';
/** 产品侧稳定锚点：运行时放在项目里的固定位置，由项目文件声明，与包管理器无关（ADR-0079）。 */
export const RUNTIME_ANCHOR = 'deps/app-runtime';
/** 包对外入口：只暴露宿主、上下文、清单与客户端运行时，内部结构不对产品承诺。 */
const PACKAGE_EXPORTS: Readonly<Record<string, string>> = {
  './host': './platform/app/host.ts',
  './page-definition': './platform/app/page-definition.ts',
  './document-envelope': './platform/app/document-envelope.ts',
  './product-document': './platform/app/product-document.ts',
  './product-host': './platform/app/product-host.ts',
  './app-context': './platform/app/app-context.ts',
  './platform-modules': './platform/app/platform-modules.ts',
  './renderers': './platform/app/renderers/index.ts',
  './client': './platform/app/clients/index.ts',
  './runtime.json': './platform/app/runtime.json',
  './*': './*',
};

/** 包内源码自引用：运行时闭包内部消费的平台入口，必须写进包自己的 imports，否则产品侧解析不到。 */
const PACKAGE_IMPORTS: Readonly<Record<string, string>> = {
  '#kaiwu/view-bindings': './platform/frontend/bindings/view-bindings/index.ts',
  '#kaiwu/view-runtime': './platform/frontend/runtime/view-runtime/index.ts',
};

function runtimePackageManifest(version: string): Record<string, unknown> {
  return {
    name: RUNTIME_PACKAGE_NAME,
    version,
    type: 'module',
    description: 'Kaiwu 平台运行时：宿主入口、渲染层、布局与外观、公开契约。产品以依赖形式消费，不拷贝源码。',
    license: 'Apache-2.0',
    exports: PACKAGE_EXPORTS,
    imports: PACKAGE_IMPORTS,
    kaiwu: { schema: 'kaiwu.app-runtime-package/1', manifest: MANIFEST_FILE, anchor: RUNTIME_ANCHOR },
  };
}
const SKIP_DIRS = new Set(['node_modules', 'generated', 'dist', '.git', 'tests', 'archive', 'coverage']);

export interface RuntimeSpec {
  schema: string;
  description?: string;
  roots: readonly string[];
  exclude: readonly string[];
}

/** 落盘分层：资源层与语言无关，执行层要 JS 运行时（ADR-0079）。 */
export type RuntimeLayer = 'asset' | 'exec';

export interface RuntimeManifestEntry {
  readonly path: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly layer: RuntimeLayer;
}

const ASSET_EXTENSIONS = new Set([
  '.json', '.css', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.ico', '.woff', '.woff2', '.ttf', '.md',
]);

/** 分层由文件本身推导，清单只声明一次：谁都能算出来，不需要第二份声明。 */
export function runtimeLayer(relative: string): RuntimeLayer {
  return ASSET_EXTENSIONS.has(path.posix.extname(relative).toLowerCase()) ? 'asset' : 'exec';
}

export interface RuntimeManifest {
  readonly schema: 'kaiwu.app-runtime-manifest/1';
  readonly version: string;
  readonly spec: string;
  readonly generatedAt: string;
  readonly files: readonly RuntimeManifestEntry[];
  readonly layers: Readonly<Record<RuntimeLayer, { readonly files: number; readonly bytes: number }>>;
}

export function readRuntimeSpec(repoRoot = REPO_ROOT): RuntimeSpec {
  const raw = JSON.parse(fs.readFileSync(path.join(repoRoot, RUNTIME_SPEC), 'utf8')) as RuntimeSpec;
  if (raw.schema !== 'kaiwu.app-runtime/1') throw new Error('运行时清单 schema 必须是 kaiwu.app-runtime/1');
  if (!Array.isArray(raw.roots) || raw.roots.length === 0) throw new Error('运行时清单缺少 roots');
  return raw;
}

export function repoVersion(repoRoot = REPO_ROOT): string {
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')) as { version?: string };
  if (typeof pkg.version !== 'string' || pkg.version.trim() === '') throw new Error('package.json 缺少 version');
  return pkg.version;
}

/**
 * 运行时资源文件清单（仓库相对路径，已排序）。排除规则按前缀命中，测试与构建产物一律不进闭包：
 * 运行时只带「能跑起来的东西」，测试属于仓库维护面，不随产品交付。
 */
export function runtimeFiles(repoRoot = REPO_ROOT, spec = readRuntimeSpec(repoRoot)): string[] {
  const excluded = (relative: string): boolean => spec.exclude.some((prefix) => relative === prefix || relative.startsWith(prefix + '/'));
  const out: string[] = [];
  const walk = (relative: string): void => {
    const absolute = path.join(repoRoot, relative);
    if (!fs.existsSync(absolute) || excluded(relative)) return;
    const stat = fs.statSync(absolute);
    if (stat.isDirectory()) {
      if (SKIP_DIRS.has(path.basename(relative))) return;
      for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) walk(path.posix.join(relative, entry.name));
      return;
    }
    if (!stat.isFile()) return;
    if (relative.endsWith('.test.ts')) return;
    out.push(relative);
  };
  for (const root of spec.roots) walk(root);
  return out.sort();
}

export function buildRuntimeBundle(options: { out: string; repoRoot?: string }): { out: string; manifest: RuntimeManifest } {
  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const spec = readRuntimeSpec(repoRoot);
  const files = runtimeFiles(repoRoot, spec);
  const out = path.resolve(options.out);
  if (out === repoRoot || out.startsWith(repoRoot + path.sep)) throw new Error('运行时产物不能写进平台仓库：' + out);
  fs.mkdirSync(out, { recursive: true });
  const entries: RuntimeManifestEntry[] = [];
  const layers = { asset: { files: 0, bytes: 0 }, exec: { files: 0, bytes: 0 } };
  for (const relative of files) {
    const raw = fs.readFileSync(path.join(repoRoot, relative));
    const target = path.join(out, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, raw);
    const layer = runtimeLayer(relative);
    entries.push({ path: relative, sha256: createHash('sha256').update(raw).digest('hex'), bytes: raw.length, layer });
    layers[layer].files += 1;
    layers[layer].bytes += raw.length;
  }
  const manifest: RuntimeManifest = {
    schema: 'kaiwu.app-runtime-manifest/1',
    version: repoVersion(repoRoot),
    spec: RUNTIME_SPEC,
    generatedAt: new Date().toISOString(),
    files: entries,
    layers,
  };
  fs.writeFileSync(path.join(out, MANIFEST_FILE), JSON.stringify(manifest, null, 2) + '\n');
  fs.writeFileSync(path.join(out, PACKAGE_FILE), JSON.stringify(runtimePackageManifest(manifest.version), null, 2) + '\n');
  return { out, manifest };
}

/** 清单一致性：产物里每个文件都在、摘要对得上；多出来的文件视为不干净（避免夹带仓库垃圾）。 */
export function verifyRuntimeBundle(out: string): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  const manifestPath = path.join(out, MANIFEST_FILE);
  if (!fs.existsSync(manifestPath)) return { ok: false, problems: ['缺少 ' + MANIFEST_FILE] };
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as RuntimeManifest;
  const expected = new Set<string>([MANIFEST_FILE, PACKAGE_FILE]);
  for (const entry of manifest.files) {
    expected.add(entry.path);
    const target = path.join(out, entry.path);
    if (!fs.existsSync(target)) { problems.push('缺文件：' + entry.path); continue; }
    const digest = createHash('sha256').update(fs.readFileSync(target)).digest('hex');
    if (digest !== entry.sha256) problems.push('摘要不一致：' + entry.path);
  }
  const walk = (relative: string): void => {
    const absolute = path.join(out, relative || '.');
    for (const name of fs.readdirSync(absolute)) {
      const child = relative === '' ? name : path.posix.join(relative, name);
      if (fs.statSync(path.join(out, child)).isDirectory()) { walk(child); continue; }
      if (!expected.has(child)) problems.push('多出文件：' + child);
    }
  };
  walk('');
  return { ok: problems.length === 0, problems };
}

export function main(argv: readonly string[]): number {
  let out: string | undefined;
  let check: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--out') { out = argv[index + 1]; index += 1; continue; }
    if (arg === '--check') { check = argv[index + 1]; index += 1; continue; }
    throw new Error('未知参数：' + String(arg));
  }
  if (check !== undefined) {
    const result = verifyRuntimeBundle(path.resolve(check));
    process.stdout.write(result.ok ? '运行时产物与清单一致。\n' : result.problems.join('\n') + '\n');
    return result.ok ? 0 : 1;
  }
  if (out === undefined) throw new Error('必须传 --out <目录> 或 --check <目录>');
  const result = buildRuntimeBundle({ out });
  process.stdout.write(`运行时资源已打包：${result.out}（${result.manifest.files.length} 个文件，版本 ${result.manifest.version}）\n`);
  return 0;
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exit(main(process.argv.slice(2)));
  } catch (error) {
    process.stderr.write('[runtime-bundle] ' + (error instanceof Error ? error.message : String(error)) + '\n');
    process.exit(1);
  }
}
