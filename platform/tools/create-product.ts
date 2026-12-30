#!/usr/bin/env node
/**
 * Create an independent product from a portable Kaiwu template profile.
 * This tool runs at generation time only; generated products do not depend on it.
 */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { lstat, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import type { Dirent } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateUuidV7, validateProjectManifest } from '../public/contracts/project-model/src/index.ts';
import { profileKinds, profileRegistry, type TemplateProfile } from './profile-registry.ts';
import { DEPENDENCY_ROOT, LOCK_FILE, installDependency, type DependencyKind } from './platform-deps.ts';
import { buildRuntimeBundle, repoVersion } from './runtime-bundle.ts';
import { computeDigest, type Provenance } from './copy-asset.ts';
import os from 'node:os';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const textExtensions = new Set(['.md', '.tpl', '.json', '.ts', '.mjs', '.html', '.css', '.yml', '.yaml', '.txt']);
/** 模板声明它要哪些平台依赖；没有这个文件的模板不装平台运行时（例如纯后端服务）。 */
const PLATFORM_DEPS_TEMPLATE = 'kaiwu.platform-deps.json';
interface PlatformDependencyDeclaration {
  readonly schema: string;
  readonly dependencies: readonly { readonly name: string; readonly kind: DependencyKind; readonly source?: string }[];
}
/**
 * 把已安装依赖的稳定入口写成产品 `package.json` 的 imports：
 * app-runtime 按 `deps/app-runtime/entry/<name>.ts` 镜像，资产按 `deps/assets/<name>/index.ts`。
 * 入口跟着依赖走，模板不用维护映射表。
 */
async function writeDependencyImports(output: string, declaration: PlatformDependencyDeclaration): Promise<void> {
  const pkgFile = path.join(output, 'package.json');
  const pkg = JSON.parse(await readFile(pkgFile, 'utf8')) as { imports?: Record<string, string> };
  const imports: Record<string, string> = { ...(pkg.imports ?? {}) };
  for (const dependency of declaration.dependencies) {
    if (dependency.kind === 'app-runtime') {
      const mirror = path.join(output, DEPENDENCY_ROOT, 'app-runtime', 'entry');
      for (const file of await readdir(mirror)) {
        if (!file.endsWith('.ts')) continue;
        imports[`#kaiwu/${file.replace(/\.ts$/, '')}`] = `./${DEPENDENCY_ROOT}/app-runtime/entry/${file}`;
      }
      continue;
    }
    if (dependency.kind === 'assets') {
      imports[`#kaiwu/${dependency.name}`] = `./${DEPENDENCY_ROOT}/assets/${dependency.name}/index.ts`;
    }
  }
  pkg.imports = Object.fromEntries(Object.entries(imports).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(pkgFile, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  await assertAssetImportsCovered(output, imports);
}

/**
 * 资产之间也有平台入口引用（例如组件用 `#kaiwu/view-runtime` 的 VNode 协议）。
 * 生成时扫一遍已装资产源码，发现 imports 没覆盖就直接失败，免得断在构建期：
 * 缺哪个就在模板 `kaiwu.platform-deps.json` 里补同名资产声明。
 */
async function assertAssetImportsCovered(output: string, imports: Record<string, string>): Promise<void> {
  const assetsRoot = path.join(output, DEPENDENCY_ROOT, 'assets');
  const missing = new Map<string, string>();
  const walk = async (dir: string): Promise<void> => {
    let entries: Dirent[];
    try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { await walk(full); continue; }
      if (!entry.name.endsWith('.ts')) continue;
      const source = await readFile(full, 'utf8');
      for (const match of source.matchAll(/from\s+'(#kaiwu\/[a-z0-9-]+)'/g)) {
        const specifier = match[1] as string;
        if (!(specifier in imports)) missing.set(specifier, path.relative(output, full));
      }
    }
  };
  await walk(assetsRoot);
  if (missing.size > 0) {
    const detail = [...missing.entries()].map(([specifier, file]) => `${specifier}（${file}）`).join('、');
    throw new Error(`资产引用了未声明的平台入口：${detail}；在模板 kaiwu.platform-deps.json 里补对应资产声明`);
  }
}

async function readPlatformDepsDeclaration(templateRoot: string): Promise<PlatformDependencyDeclaration | undefined> {
  const file = path.join(templateRoot, PLATFORM_DEPS_TEMPLATE);
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8')) as PlatformDependencyDeclaration;
    if (parsed.schema !== 'kaiwu.template-platform-deps/1') throw new Error(`${PLATFORM_DEPS_TEMPLATE} 的 schema 必须是 kaiwu.template-platform-deps/1`);
    return parsed;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

/**
 * 资源根：默认取仓库 checkout（本文件位置上溯两级）；发布包由适配器显式注入包内只读资源目录。
 * 资源目录按仓库相对路径镜像（`templates/` 与 `platform/profiles/`），生成逻辑本身不复制。
 */
export interface TemplateResourceSource {
  /** 资源根：`templates/` 与 `platform/profiles/` 均相对它解析。 */
  readonly root: string;
  /** 覆盖 Profile 定义目录；默认 `<root>/platform/profiles`。 */
  readonly profilesRoot?: string;
}

interface GeneratorRoots {
  readonly repoRoot: string;
  readonly profilesRoot: string;
  readonly gateAssetsRoot: string;
  readonly controlPlaneAssetsRoot: string;
}

function generatorRoots(source?: TemplateResourceSource): GeneratorRoots {
  const root = source?.root ?? repoRoot;
  const templateProfilesRoot = path.join(root, 'templates');
  return {
    repoRoot: root,
    profilesRoot: source?.profilesRoot ?? path.join(root, 'platform', 'profiles'),
    // 能力资产只有一个事实源：平台公开资产目录。模板侧只留出处凭证，不再存第二份源码。
    gateAssetsRoot: path.join(root, 'platform', 'public', 'test-suites', 'project-gate'),
    controlPlaneAssetsRoot: path.join(root, 'platform', 'public', 'ai-engineering', 'ai-dev-control-plane'),
  };
}

const CONTROL_PLANE_ASSET = 'ai-dev-control-plane';
const CONTROL_PLANE_REGISTRY_FILE = 'authority-registry.json';

/** Profile 内容只存在于 platform/profiles/<id>/profile.json；本工具只消费运行时注册表。 */
function registry(source?: TemplateResourceSource) {
  if (source === undefined) return profileRegistry();
  const profilesRoot = source.profilesRoot ?? path.join(source.root, 'platform', 'profiles');
  return profileRegistry({ repoRoot: source.root, profilesRoot });
}

function kindsOf(source?: TemplateResourceSource): readonly string[] {
  return Object.keys(registry(source).kindToProfile).sort();
}

export interface ProductProfileInfo {
  readonly kind: string;
  readonly templateId: string;
  readonly templateVersion: string;
  readonly projectKind: TemplateProfile['projectKind'];
  /** 该 Profile 生成物的渲染时机（static/ssr/csr）。 */
  readonly renderMode: TemplateProfile['renderMode'];
}

/** Public catalog for CLIs and help text; templates remain owned by this generator. */
export function listProductProfiles(source?: TemplateResourceSource): readonly ProductProfileInfo[] {
  const { kindToProfile, profiles } = registry(source);
  return Object.keys(kindToProfile).sort().map((kind) => {
    const profile = profiles[kindToProfile[kind] as string] as TemplateProfile;
    return {
      kind,
      templateId: profile.templateId,
      templateVersion: profile.templateVersion,
      projectKind: profile.projectKind,
      renderMode: profile.renderMode,
    };
  });
}

function usage(source?: TemplateResourceSource): void {
  console.log([
    'Kaiwu independent product generator',
    '',
    '  node platform/tools/create-product.ts --id <kebab-id> --title "<title>" --out <path>',
    '',
    'Options:',
    '  --kind <profile>        Template profile (default: node-service)',
    `                          可选：${kindsOf(source).join(' / ')}`,
    '  --git-init              Initialize a local Git repository; does not set remote or push',
    '  --dry-run               Print planned files without writing',
    '',
    'The output must be outside the Kaiwu platform repository.',
  ].join('\n'));
}

export interface ProductOptions {
  kind: string;
  gitInit: boolean;
  dryRun: boolean;
  help?: boolean;
  id?: string;
  title?: string;
  out?: string;
}

export interface CreateProductInput {
  id: string;
  title: string;
  out: string;
  kind?: string;
  gitInit?: boolean;
  dryRun?: boolean;
  /** Stable UUIDv7 identity; generated when omitted. Never derived from id or path. */
  projectId?: string;
  /** Optional primary Workspace hint written to kaiwu.project.json. */
  workspaceRef?: { readonly workspaceId: string };
}

export interface CreateProductResult {
  output: string;
  files: string[];
  dryRun: boolean;
  gitInitialized?: boolean;
  templateId: string;
  templateVersion: string;
  kind: string;
  projectId: string;
  manifestPath: string;
}

interface ValidatedProductOptions extends ProductOptions {
  id: string;
  title: string;
  out: string;
}

function parseArgs(argv: string[]): ProductOptions {
  const options: ProductOptions = { kind: 'node-service', gitInit: false, dryRun: false };
  const valueFlags = new Set(['--id', '--title', '--out', '--kind']);
  const seen = new Set<string>();
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === undefined) continue;
    if (flag === '--git-init') { options.gitInit = true; continue; }
    if (flag === '--dry-run') { options.dryRun = true; continue; }
    if (flag === '--help' || flag === '-h') { options.help = true; continue; }
    if (!valueFlags.has(flag)) throw new Error('未知参数：' + flag);
    const value = argv[i + 1];
    if (!value || value.startsWith('--')) throw new Error('参数缺少值：' + flag);
    if (seen.has(flag)) throw new Error('参数重复：' + flag);
    seen.add(flag);
    const key = flag.slice(2) as 'id' | 'title' | 'out' | 'kind';
    options[key] = value;
    i += 1;
  }
  return options;
}

function validateOptions(options: ProductOptions, source?: TemplateResourceSource): asserts options is ValidatedProductOptions {
  if (options.help) return;
  const id = options.id ?? '';
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length < 2 || id.length > 40) {
    throw new Error('--id 必须是 2–40 位小写 kebab-case');
  }
  if (typeof options.title !== 'string' || !options.title.trim() || /[\u0000-\u001f\u007f]/.test(options.title)) {
    throw new Error('--title 必须是非空可读文本，不能包含控制字符');
  }
  if (typeof options.out !== 'string' || !options.out.trim()) throw new Error('--out 必填');
  if (!Object.prototype.hasOwnProperty.call(registry(source).kindToProfile, options.kind)) {
    throw new Error(`不支持的 --kind ${options.kind}；可选 profile：${kindsOf(source).join(' / ')}`);
  }
}

function isInside(parent: string, candidate: string): boolean {
  const relative = path.relative(parent, candidate);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

function hasErrorCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: unknown }).code === code;
}

function renderText(input: string, options: ValidatedProductOptions, relativePath: string, gateVersion: string, projectId: string, controlPlaneVersion: string, createdAt: string): string {
  const title = relativePath.endsWith('.json') || relativePath.endsWith('.json.tpl')
    ? JSON.stringify(options.title.trim()).slice(1, -1)
    : options.title.trim();
  const rendered = input
    .replaceAll('{{id}}', options.id)
    .replaceAll('{{projectId}}', projectId)
    .replaceAll('{{title}}', title)
    .replaceAll('{{kind}}', options.kind)
    .replaceAll('{{projectGateVersion}}', gateVersion)
    .replaceAll('{{createdAt}}', createdAt)
    .replaceAll('{{aiDevControlPlaneVersion}}', controlPlaneVersion);
  if (rendered.includes('{{') || rendered.includes('}}')) {
    throw new Error('模板残留未替换占位符：' + relativePath);
  }
  return rendered;
}

interface TemplateFile {
  /** 磁盘上的模板文件；生成期合成的文件（如随包资产出处凭证）只带 content。 */
  absolute?: string;
  relative: string;
  content?: Buffer;
}

async function walkTemplate(directory: string, prefix = ''): Promise<TemplateFile[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: TemplateFile[] = [];
  for (const entry of entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    if (['.git', 'node_modules', 'dist', '.data'].includes(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    const relative = prefix ? path.join(prefix, entry.name) : entry.name;
    const stat = await lstat(absolute);
    if (stat.isSymbolicLink()) throw new Error('模板禁止符号链接：' + relative);
    if (stat.isDirectory()) files.push(...await walkTemplate(absolute, relative));
    else if (stat.isFile()) files.push({ absolute, relative });
    else throw new Error('模板包含非普通文件：' + relative);
  }
  return files;
}

interface RegistryEntry {
  asset: string;
  version: string;
  date: string;
  source: string;
  side: string;
  contractSurface: boolean;
  removable: boolean;
  versioned?: boolean;
}

/** 资产版本清单是随包资产的唯一登记处：版本、发布日、来源与准入条件都从这里来。 */
async function readAssetRegistry(root: string): Promise<RegistryEntry[]> {
  const file = path.join(root, 'platform', 'governance', 'standards', '资产版本清单.json');
  return (JSON.parse(await readFile(file, 'utf8')) as { entries: RegistryEntry[] }).entries;
}

/**
 * 合成随包能力资产的出处凭证：版本、来源、发布日与准入条件取自资产版本清单，
 * 摘要在生成期按平台源现算。仓库里不再保存第二份凭证，源一改凭证自动跟着变。
 */
async function buildProvenance(
  root: string,
  assetDir: string,
  sourceFiles: readonly TemplateFile[],
  registry: readonly RegistryEntry[],
  productRelative: string,
): Promise<TemplateFile> {
  const asset = path.basename(assetDir);
  const source = path.relative(root, assetDir).split(path.sep).join('/');
  const entry = registry.find((item) => item.asset === asset && item.source === source);
  if (!entry) throw new Error(`资产版本清单未登记随包能力资产：${asset}`);
  const entries = [];
  for (const file of sourceFiles) {
    const relPath = file.relative.split(path.sep).join('/').split('/').slice(2).join('/');
    if (relPath === '.provenance.json') continue;
    entries.push({ relPath, content: file.content ?? await readFile(file.absolute as string) });
  }
  const digest = computeDigest(entries);
  const testsDirectory = path.join(assetDir, 'tests');
  const contractTests = (await readdir(testsDirectory, { withFileTypes: true }))
    .filter((item) => item.isFile() && item.name.endsWith('.test.ts'))
    .map((item) => `tests/${item.name}`)
    .sort();
  const provenance: Provenance = {
    provenanceFormat: 'kaiwu-copy-asset/1',
    asset,
    version: entry.version,
    date: entry.date,
    source: entry.source,
    sha256: digest.sha256,
    side: entry.side,
    bucket: entry.side,
    kind: entry.source.split('/')[2] ?? '',
    files: digest.files,
    contractTests,
    admission: { versioned: entry.versioned ?? true, contractSurface: entry.contractSurface, removable: entry.removable },
    upgrade: 'explicit-sync',
  };
  return { relative: path.join(productRelative, '.provenance.json'), content: Buffer.from(`${JSON.stringify(provenance, null, 2)}\n`) };
}

function outputRelativePath(relative: string): string {
  return relative.endsWith('.tpl') ? relative.slice(0, -'.tpl'.length) : relative;
}

const UUID_V7_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const PROJECT_MANIFEST_FILE = 'kaiwu.project.json';
const PROJECT_MANIFEST_TEMPLATE = 'kaiwu.project.json.tpl';

function resolveProjectId(requested: string | undefined): string {
  if (requested === undefined) return generateUuidV7();
  if (!UUID_V7_PATTERN.test(requested)) throw new Error('projectId 必须是合法的 UUIDv7');
  return requested;
}

export async function createProduct(input: CreateProductInput, source?: TemplateResourceSource): Promise<CreateProductResult> {
  const options: ValidatedProductOptions = {
    kind: input.kind ?? 'node-service',
    gitInit: input.gitInit ?? false,
    dryRun: input.dryRun ?? false,
    id: input.id,
    title: input.title,
    out: input.out,
  };
  validateOptions(options, source);
  const roots = generatorRoots(source);
  const { kindToProfile, profiles } = registry(source);
  const profileName = kindToProfile[options.kind];
  const profile = profileName ? profiles[profileName] : undefined;
  if (!profile) throw new Error('未找到模板 profile：' + options.kind);
  const projectId = resolveProjectId(input.projectId);
  // 生成时刻只取一次：项目上下文的 updatedAt 与模板出处的 generatedAt 必须是同一个事实。
  const createdAt = new Date().toISOString();
  const gateVersion = (JSON.parse(await readFile(path.join(roots.gateAssetsRoot, 'version.json'), 'utf8')) as { version: string }).version;
  const controlPlaneVersion = (JSON.parse(await readFile(path.join(roots.controlPlaneAssetsRoot, 'version.json'), 'utf8')) as { version: string }).version;
  // 项目声明只有一个事实源：模板中的 S03 声明（kaiwu.project.json.tpl）由生成器渲染后原样落盘。
  const renderedManifest = renderText(
    await readFile(path.join(profile.root, PROJECT_MANIFEST_TEMPLATE), 'utf8'),
    options,
    PROJECT_MANIFEST_TEMPLATE,
    gateVersion,
    projectId,
    controlPlaneVersion,
    createdAt,
  );
  // 产品根主题权威登记表：由控制面资产模板渲染，归产品所有（资产升级不覆盖）。
  const renderedRegistry = renderText(
    await readFile(path.join(roots.controlPlaneAssetsRoot, 'registry.template.json'), 'utf8'),
    options,
    CONTROL_PLANE_REGISTRY_FILE,
    gateVersion,
    projectId,
    controlPlaneVersion,
    createdAt,
  );
  const manifest = JSON.parse(renderedManifest) as Record<string, unknown>;
  if (input.workspaceRef !== undefined) manifest.workspaceRef = { workspaceId: input.workspaceRef.workspaceId };
  const identity = manifest.projectId;
  if (identity !== projectId) throw new Error('模板项目声明 projectId 未按生成身份渲染：' + String(identity));
  const requestedOut = path.resolve(process.cwd(), options.out);
  if (isInside(roots.repoRoot, requestedOut)) throw new Error('独立产品输出路径不能位于 Kaiwu 平台仓库内');
  try {
    await lstat(requestedOut);
    throw new Error('输出目录已存在，拒绝覆盖：' + requestedOut);
  } catch (error) {
    if (!hasErrorCode(error, 'ENOENT')) throw error;
  }
  const parent = path.dirname(requestedOut);
  let realParent: string;
  try {
    realParent = await realpath(parent);
  } catch {
    throw new Error('输出目录的父目录必须已经存在：' + parent);
  }
  const baseName = path.basename(requestedOut);
  if (!baseName || baseName === '.' || baseName === '..') throw new Error('--out 必须指向一个新目录路径');
  const output = path.join(realParent, baseName);
  const realRepo = await realpath(roots.repoRoot);
  if (isInside(realRepo, output)) throw new Error('输出路径经符号链接解析后落在平台仓库内，拒绝写入');
  try {
    await lstat(output);
    throw new Error('输出目录已存在，拒绝覆盖：' + output);
  } catch (error) {
    if (!hasErrorCode(error, 'ENOENT')) throw error;
  }
  const templateFiles = (await walkTemplate(profile.root)).filter((file) => path.basename(file.relative) !== PROJECT_MANIFEST_TEMPLATE);
  const gateFiles = profile.includeGate ? await walkTemplate(roots.gateAssetsRoot, path.join('assets', 'project-gate')) : [];
  // includeGate=false 的 profile（node-service）模板根本身就包含 assets/ 副本，不重复注入。
  const controlPlaneFiles = profile.includeGate ? await walkTemplate(roots.controlPlaneAssetsRoot, path.join('assets', CONTROL_PLANE_ASSET)) : [];
  // 随包能力资产带出处凭证：凭证与平台源逐字节对得上才允许生成，改平台资产忘了重算凭证会当场失败。
  const assetRegistry = await readAssetRegistry(roots.repoRoot);
  const provenanceFiles = profile.includeGate
    ? [
      await buildProvenance(roots.repoRoot, roots.gateAssetsRoot, gateFiles, assetRegistry, path.join('assets', 'project-gate')),
      await buildProvenance(roots.repoRoot, roots.controlPlaneAssetsRoot, controlPlaneFiles, assetRegistry, path.join('assets', CONTROL_PLANE_ASSET)),
    ]
    : [];
  // 模板声明文件是模板元数据，不进产物：产品侧要什么由锁文件表达。
  const sourceFiles = [...templateFiles, ...gateFiles, ...controlPlaneFiles, ...provenanceFiles]
    .filter((file) => file.relative !== PLATFORM_DEPS_TEMPLATE);
  // 模板自己声明要哪些平台依赖；装到 `deps/` 固定位置并写锁文件（ADR-20261230 D6）。
  const platformDeps = await readPlatformDepsDeclaration(profile.root);
  const planned = [
    ...sourceFiles.map((file) => outputRelativePath(file.relative)),
    PROJECT_MANIFEST_FILE,
    CONTROL_PLANE_REGISTRY_FILE,
    ...(platformDeps ? [LOCK_FILE, 'deps/'] : []),
  ];
  const manifestPath = path.join(output, PROJECT_MANIFEST_FILE);
  if (options.dryRun) {
    return {
      output,
      files: planned,
      dryRun: true,
      templateId: profile.templateId,
      templateVersion: profile.templateVersion,
      kind: options.kind,
      projectId,
      manifestPath,
    };
  }
  await mkdir(output, { recursive: false });
  try {
    const digest = createHash('sha256');
    const seen = new Set<string>();
    for (const file of sourceFiles) {
      const relative = outputRelativePath(file.relative);
      if (seen.has(relative)) throw new Error('模板与注入能力文件路径冲突：' + relative);
      seen.add(relative);
      const target = path.join(output, relative);
      const targetParent = path.dirname(target);
      await mkdir(targetParent, { recursive: true });
      const raw = file.content ?? await readFile(file.absolute as string);
      digest.update(relative.split(path.sep).join('/'));
      digest.update('\0');
      digest.update(raw);
      digest.update('\0');
      const extension = path.extname(file.relative);
      const data = textExtensions.has(extension)
        ? renderText(raw.toString('utf8'), options, file.relative, gateVersion, projectId, controlPlaneVersion, createdAt)
        : raw;
      await writeFile(target, data, { flag: 'wx' });
    }
    if (seen.has(PROJECT_MANIFEST_FILE)) throw new Error('模板与生成的项目 Manifest 路径冲突：' + PROJECT_MANIFEST_FILE);
    if (seen.has(CONTROL_PLANE_REGISTRY_FILE)) throw new Error('模板与生成的控制面登记表路径冲突：' + CONTROL_PLANE_REGISTRY_FILE);
    // 模板来源作为产品化事实写回 metadata["kaiwu.product"].templateProvenance（S03 namespacedMetadata 扩展位）。
    const metadata = (manifest.metadata ?? {}) as Record<string, Record<string, unknown>>;
    const productMetadata = (metadata['kaiwu.product'] ?? {}) as Record<string, unknown>;
    productMetadata.templateProvenance = {
      schema: 'kaiwu.template-provenance/1',
      templateId: profile.templateId,
      templateVersion: profile.templateVersion,
      sourceDigest: digest.digest('hex'),
      generatedAt: createdAt,
    };
    manifest.metadata = { ...metadata, 'kaiwu.product': productMetadata };
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
    await writeFile(path.join(output, CONTROL_PLANE_REGISTRY_FILE), renderedRegistry, { encoding: 'utf8', flag: 'wx' });
    if (platformDeps) {
      const version = repoVersion(roots.repoRoot);
      const staging = path.join(os.tmpdir(), `kw-runtime-${process.pid}-${Date.now()}`);
      try {
        buildRuntimeBundle({ out: staging, repoRoot: roots.repoRoot });
        for (const dependency of platformDeps.dependencies) {
          // 运行时来自本次打包产物；资产与契约按声明里的仓库路径取源，不混用同一个目录。
          const sourceDir = dependency.kind === 'app-runtime' ? staging : path.join(roots.repoRoot, dependency.source ?? '');
          installDependency({ projectDir: output, name: dependency.name, kind: dependency.kind, version, sourceDir });
        }
      } finally {
        await rm(staging, { recursive: true, force: true });
      }
      // 包内入口由依赖决定：模板只声明依赖，不手写映射，新增平台入口不会漏改模板。
      await writeDependencyImports(output, platformDeps);
    }
    if (options.gitInit) {
      const git = spawnSync('git', ['init', '-b', 'main'], { cwd: output, encoding: 'utf8' });
      if (git.status !== 0) throw new Error('git init 失败：' + (git.stderr || git.stdout || 'unknown error'));
    }
    return {
      output,
      files: planned,
      gitInitialized: options.gitInit,
      dryRun: false,
      templateId: profile.templateId,
      templateVersion: profile.templateVersion,
      kind: options.kind,
      projectId,
      manifestPath,
    };
  } catch (error) {
    await rm(output, { recursive: true, force: true });
    throw error;
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) { usage(); return; }
  validateOptions(options);
  const result = await createProduct(options);
  console.log(result.dryRun ? '[dry-run] 不写入文件' : '[created] 独立产品已生成');
  console.log('输出：' + result.output);
  console.log('模板：' + result.templateId + '@' + result.templateVersion + '（kind=' + result.kind + '）');
  console.log('文件：' + result.files.length);
  if (result.gitInitialized) console.log('Git：已初始化本地 main 分支；未配置 remote、未推送');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error('[create-product] ' + (error instanceof Error ? error.message : String(error)));
    process.exitCode = 1;
  });
}