#!/usr/bin/env node
/**
 * 构建可独立分发的 CLI 包（ADR-20261228 CLI 独立分发与运行时解耦 · W8-D/W8-E）。
 *
 * 输入：仓库唯一源（`templates/`、`platform/scaffold-profiles/`、`platform/public/contracts/project-model/`、
 *      `tooling/workspace/manager/` 用例与端口）。
 * 输出：一个可在仓库外 `npm install` 的包目录，含编译闭包 `lib/`、只读资源 `resources/`
 *      与资源清单 `resources/manifest.json`（逐文件 sha256）。
 *
 * 构建期门禁（失败即不产出可用包）：
 * - 编译闭包完整：`lib/` 内每个相对导入都必须落在包内且文件存在；
 * - 无仓库绝对路径：产物不得包含构建机仓库路径；
 * - 资源唯一源：`resources/` 的布局与仓库相对路径一致，摘要可重算；
 * - 开发态适配器不进包：`lib/tooling/workspace/manager/adapters/platform.js` 不得存在。
 *
 * 只读源、只写 `--out`；不发布、不打 tag（npm 发布属单独授权）。
 */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAppClient } from '../../../../platform/tools/build-app-client.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../../../');
const BUILD_CONFIG = path.join(here, 'tsconfig.build.json');
const PACKAGE_SOURCE = path.join(here, 'package.json');
const RESOURCE_MANIFEST_SCHEMA = 'kaiwu.cli-resources/1';
const EXCLUDED_DIRS = new Set(['.git', 'node_modules', 'dist', '.data', '.DS_Store']);

interface PlannedFile {
  readonly source: string;
  readonly relative: string;
}

function fail(message: string): never {
  console.error('✗ ' + message);
  process.exit(1);
}

function parseOut(argv: readonly string[]): string {
  let out: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) continue;
    if (arg === '--help' || arg === '-h') {
      console.log('用法：node tooling/workspace/manager/publish/build.ts --out <dir>\n\n构建可独立分发的 kaiwu-cli 包；不发布、不改仓库、只写 --out 目录。');
      process.exit(0);
    }
    if (arg !== '--out') fail(`未知参数：${arg}`);
    const value = argv[index + 1];
    if (value === undefined || value.startsWith('--')) fail('--out 缺少目录值');
    out = value;
    index += 1;
  }
  if (out === undefined) fail('必须显式传入 --out <dir>（构建产物目录）');
  return path.resolve(process.cwd(), out);
}

async function walkFiles(root: string, prefix = ''): Promise<PlannedFile[]> {
  const entries = await fs.promises.readdir(root, { withFileTypes: true });
  const files: PlannedFile[] = [];
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    if (EXCLUDED_DIRS.has(entry.name)) continue;
    const absolute = path.join(root, entry.name);
    const relative = prefix === '' ? entry.name : path.join(prefix, entry.name);
    const stat = await fs.promises.lstat(absolute);
    if (stat.isSymbolicLink()) fail(`资源目录禁止符号链接：${relative}`);
    if (stat.isDirectory()) files.push(...await walkFiles(absolute, relative));
    else if (stat.isFile()) files.push({ source: absolute, relative });
    else fail(`资源目录包含非普通文件：${relative}`);
  }
  return files;
}

function sha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

function compile(libDir: string): void {
  const tsc = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
  if (!fs.existsSync(tsc)) fail('未找到 TypeScript 编译器：请先在仓库根执行 npm install');
  const result = spawnSync(process.execPath, [tsc, '-p', BUILD_CONFIG, '--outDir', libDir], { cwd: repoRoot, encoding: 'utf8' });
  if (result.status !== 0) {
    process.stderr.write(result.stdout ?? '');
    process.stderr.write(result.stderr ?? '');
    fail('TypeScript 编译失败');
  }
}

/** 编译闭包里的 JSON 资源（Schema、versions.json）按仓库相对路径随包复制，供静态 import 直接读取。 */
async function copyJsonAssets(libDir: string): Promise<number> {
  const jsonSpecifier = /(?:from\s*|import\s*\(\s*)['"](\.[^'"]*\.json)['"]/g;
  const libFiles = await walkFiles(libDir);
  let copied = 0;
  for (const file of libFiles) {
    if (!file.relative.endsWith('.js')) continue;
    const text = await fs.promises.readFile(file.source, 'utf8');
    for (const match of text.matchAll(jsonSpecifier)) {
      const specifier = match[1];
      if (specifier === undefined) continue;
      const target = path.resolve(path.dirname(file.source), specifier);
      const relative = path.relative(libDir, target);
      if (relative.startsWith('..') || path.isAbsolute(relative)) fail(`JSON 资源越出包内：${file.relative} → ${specifier}`);
      const source = path.join(repoRoot, relative);
      if (!fs.existsSync(source)) fail(`编译闭包缺少 JSON 源文件：${relative}`);
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      await fs.promises.copyFile(source, target);
      copied += 1;
    }
  }
  return copied;
}

/**
 * 门禁一：`lib/` 内所有相对导入必须落在包内且目标存在（编译闭包完整）。
 *
 * 用 esbuild 真实解析模块图，不拿正则扫源码文本：代码生成器里的模板字符串会写出
 * `export * from '../…'` 这类文本，正则会把它们当成 import 误报。
 */
async function assertClosureComplete(libDir: string): Promise<void> {
  const entries = (await walkFiles(libDir))
    .filter((file) => file.relative.endsWith('.js'))
    .map((file) => file.source);
  if (entries.length === 0) return;
  const { build } = await import('esbuild');
  let inputs: readonly string[] = [];
  try {
    const result = await build({
      entryPoints: entries,
      outdir: libDir,
      bundle: true,
      write: false,
      metafile: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      logLevel: 'silent',
      absWorkingDir: libDir,
    });
    inputs = Object.keys(result.metafile?.inputs ?? {});
  } catch (error) {
    const errors = (error as { errors?: ReadonlyArray<{ text: string; location?: { file?: string } | null }> }).errors ?? [];
    const detail = errors
      .map((item) => `${item.location?.file === undefined ? '' : path.relative(libDir, item.location.file)}${item.text}`)
      .join('；');
    fail(`编译闭包不完整：${detail.length > 0 ? detail : String(error)}`);
  }
  for (const input of inputs) {
    const relative = path.relative(libDir, path.resolve(libDir, input));
    if (relative.startsWith('..') || path.isAbsolute(relative)) fail(`编译闭包越出包内：${input}`);
  }
}

/**
 * 包内落地平台子路径入口：平台源码以 `#kaiwu/*` 消费同仓资产（仓库内由根 package.json 的
 * `imports` 解析），分发包把平台源码一起编译进 `lib/` 后，必须把这套说明符在包内重新指到编译产物，
 * 否则仓库外一 import 就 ERR_PACKAGE_IMPORT_NOT_DEFINED。映射仍来自仓库根 `imports` 这一份事实。
 */
async function writePlatformImportMap(outDir: string, libDir: string): Promise<void> {
  const manifestFile = path.join(outDir, 'package.json');
  const manifest = JSON.parse(await fs.promises.readFile(manifestFile, 'utf8')) as {
    imports?: Record<string, string>;
  } & Record<string, unknown>;
  const declared = (JSON.parse(await fs.promises.readFile(path.join(repoRoot, 'package.json'), 'utf8')) as {
    imports?: Record<string, string>;
  }).imports ?? {};
  const used = new Set<string>();
  for (const file of await walkFiles(libDir)) {
    if (!file.relative.endsWith('.js')) continue;
    const text = await fs.promises.readFile(file.source, 'utf8');
    for (const match of text.matchAll(/['"](#kaiwu\/[a-z0-9-]+)['"]/g)) {
      const specifier = match[1];
      if (specifier !== undefined) used.add(specifier);
    }
  }
  const imports: Record<string, string> = {};
  for (const specifier of [...used].sort()) {
    const target = declared[specifier];
    if (target === undefined) fail(`包内引用了未声明的平台子路径：${specifier}（在根 package.json 的 imports 里登记）`);
    const compiled = target.replace(/\.ts$/, '.js').replace(/^\.\//, './lib/');
    if (!fs.existsSync(path.join(outDir, compiled))) fail(`平台子路径入口未随包编译：${specifier} → ${compiled}`);
    imports[specifier] = compiled;
  }
  manifest.imports = imports;
  await fs.promises.writeFile(manifestFile, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
}

/** 门禁二：产物不得包含构建机仓库绝对路径。 */
async function assertNoRepoAbsolutePaths(outDir: string): Promise<void> {
  for (const file of await walkFiles(outDir)) {
    if (!/\.(?:js|json|md|txt)$/.test(file.relative)) continue;
    const text = await fs.promises.readFile(file.source, 'utf8');
    if (text.includes(repoRoot)) fail(`产物包含构建机仓库绝对路径：${file.relative}`);
  }
}

/** 门禁三：开发态适配器（仓库 templates/ 与平台源码直连）不得进入分发包。 */
function assertNoDevAdapter(libDir: string): void {
  const devAdapter = path.join(libDir, 'tooling/workspace/manager/adapters/platform.js');
  if (fs.existsSync(devAdapter)) fail('开发态适配器（manager/adapters/platform.js）不得进入发布包');
}

/** 资源复制 + 清单：布局镜像仓库相对路径，逐文件 sha256。 */
async function copyResources(resourcesRoot: string): Promise<{ files: number; digest: string }> {
  const plans: Array<{ from: string; to: string }> = [
    { from: path.join(repoRoot, 'templates'), to: path.join(resourcesRoot, 'templates') },
    { from: path.join(repoRoot, 'platform/scaffold-profiles'), to: path.join(resourcesRoot, 'platform/scaffold-profiles') },
    // 能力资产随包：npm 分发下 `capability diff/upgrade` 的来源就是包内资源，不要求用户 clone 平台仓库。
    { from: path.join(repoRoot, 'platform/frontend'), to: path.join(resourcesRoot, 'platform/frontend') },
    { from: path.join(repoRoot, 'platform/backend'), to: path.join(resourcesRoot, 'platform/backend') },
    { from: path.join(repoRoot, 'platform/public'), to: path.join(resourcesRoot, 'platform/public') },
  ];
  // 资产登记与准入判定所需的机器可读清单：只随包这几份 JSON/YAML，不把治理文档塞进 CLI 包。
  // `platform/releases/manifest.json` 让包内 CLI 能回答「平台版本」，并在 provenance 里记录装自哪个版本。
  const registryFiles = [
    'platform/governance/standards/资产版本清单.json',
    'platform/governance/standards/能力资产目录.json',
    'platform/governance/standards/品类目录.json',
    'platform/governance/standards/公共目录准入策略.json',
    'platform/governance/standards/许可策略.yaml',
    'platform/releases/manifest.json',
  ];
  const manifestFiles: Array<{ path: string; sha256: string; bytes: number }> = [];
  const aggregate = createHash('sha256');
  for (const plan of plans) {
    for (const file of await walkFiles(plan.from)) {
      const target = path.join(plan.to, file.relative);
      const data = await fs.promises.readFile(file.source);
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      await fs.promises.writeFile(target, data);
      const relative = path.relative(resourcesRoot, target).split(path.sep).join('/');
      manifestFiles.push({ path: relative, sha256: sha256(data), bytes: data.length });
      aggregate.update(relative);
      aggregate.update('\0');
      aggregate.update(data);
      aggregate.update('\0');
    }
  }
  for (const relative of registryFiles) {
    const source = path.join(repoRoot, relative);
    if (!fs.existsSync(source)) fail(`资产登记清单缺失：${relative}`);
    const target = path.join(resourcesRoot, relative);
    const data = await fs.promises.readFile(source);
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    await fs.promises.writeFile(target, data);
    const manifestPath = relative.split(path.sep).join('/');
    manifestFiles.push({ path: manifestPath, sha256: sha256(data), bytes: data.length });
    aggregate.update(manifestPath);
    aggregate.update('\0');
    aggregate.update(data);
    aggregate.update('\0');
  }
  const manifest = {
    schema: RESOURCE_MANIFEST_SCHEMA,
    generatedAt: new Date().toISOString(),
    files: manifestFiles,
    digest: aggregate.digest('hex'),
  };
  await fs.promises.writeFile(path.join(resourcesRoot, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  return { files: manifestFiles.length, digest: manifest.digest };
}

/** 门禁四：清单与落盘资源可重算一致。 */
async function assertResourceManifest(resourcesRoot: string, expected: { files: number; digest: string }): Promise<void> {
  const manifestText = await fs.promises.readFile(path.join(resourcesRoot, 'manifest.json'), 'utf8');
  const manifest = JSON.parse(manifestText) as { digest?: string; files?: Array<{ path: string; sha256: string }> };
  if (manifest.digest !== expected.digest) fail('资源清单摘要与落盘资源不一致');
  if ((manifest.files ?? []).length !== expected.files) fail('资源清单文件数与落盘资源不一致');
  const aggregate = createHash('sha256');
  for (const entry of manifest.files ?? []) {
    const data = await fs.promises.readFile(path.join(resourcesRoot, entry.path));
    if (sha256(data) !== entry.sha256) fail(`资源摘要不匹配：${entry.path}`);
    aggregate.update(entry.path);
    aggregate.update('\0');
    aggregate.update(data);
    aggregate.update('\0');
  }
  if (aggregate.digest('hex') !== expected.digest) fail('资源清单总摘要无法重算');
}

async function main(): Promise<void> {
  const outDir = parseOut(process.argv.slice(2));
  if (fs.existsSync(outDir)) {
    const entries = await fs.promises.readdir(outDir);
    if (entries.length > 0) fail(`--out 必须是空目录或不存在：${outDir}`);
  }
  await fs.promises.mkdir(outDir, { recursive: true });
  const libDir = path.join(outDir, 'lib');
  const resourcesRoot = path.join(outDir, 'resources');

  compile(libDir);
  const jsonAssets = await copyJsonAssets(libDir);
  await assertClosureComplete(libDir);
  assertNoDevAdapter(libDir);

  // 统一应用客户端入口包：仓库里是构建物（不入库），发布包必须先构建再进资源清单。
  await buildAppClient({ outfile: path.join(resourcesRoot, 'app/client.js') });
  const resources = await copyResources(resourcesRoot);
  await assertResourceManifest(resourcesRoot, resources);

  await fs.promises.copyFile(PACKAGE_SOURCE, path.join(outDir, 'package.json'));
  await writePlatformImportMap(outDir, libDir);
  for (const name of ['README.md'] as const) {
    await fs.promises.copyFile(path.join(here, name), path.join(outDir, name));
  }
  for (const name of ['LICENSE', 'NOTICE'] as const) {
    await fs.promises.copyFile(path.join(repoRoot, name), path.join(outDir, name));
  }
  const binPath = path.join(outDir, 'lib/tooling/workspace/manager/publish/bin.js');
  if (!fs.existsSync(binPath)) fail('发布入口未编译：lib/tooling/workspace/manager/publish/bin.js');
  await fs.promises.chmod(binPath, 0o755);

  await assertNoRepoAbsolutePaths(outDir);

  console.log('[cli-package] 构建完成');
  console.log('  输出：' + outDir);
  console.log('  编译闭包：lib/（JSON 资源 ' + jsonAssets + ' 个随包）');
  console.log('  资源：resources/ ' + resources.files + ' 个文件，摘要 ' + resources.digest.slice(0, 12));
  console.log('  入口：lib/tooling/workspace/manager/publish/bin.js（bin: kaiwu）');
}

await main();
