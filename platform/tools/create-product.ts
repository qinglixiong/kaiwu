#!/usr/bin/env node
/**
 * Create an independent product from a portable Kaiwu template profile.
 * This tool runs at generation time only; generated products do not depend on it.
 */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { lstat, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { existsSync, type Dirent } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateUuidV7, validateProjectManifest } from '../public/contracts/project-model/src/index.ts';
import { profileKinds, profileRegistry, type TemplateProfile } from './profile-registry.ts';
import { DEPENDENCY_ROOT, LOCK_FILE, collectContractClosure, dependencyPath, installDependency, listDependencies, listKaiwuSpecifiers, specifierCoveredByImports, type DependencyKind } from './platform-deps.ts';
import { buildRuntimeBundle, repoVersion } from './runtime-bundle.ts';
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
 * app-runtime 按 `deps/app-runtime/entry/<name>.ts` 镜像，资产按 `deps/assets/<name>/index.ts`，
 * 契约按 `deps/contracts/<name>/` 子路径镜像。入口跟着依赖走，模板不用维护映射表。
 */
async function writeDependencyImports(
  output: string,
  declaration: PlatformDependencyDeclaration | undefined,
  sharedFiles: readonly string[],
): Promise<void> {
  const pkgFile = path.join(output, 'package.json');
  const pkg = JSON.parse(await readFile(pkgFile, 'utf8')) as { imports?: Record<string, string> };
  const imports: Record<string, string> = { ...(pkg.imports ?? {}) };
  for (const dependency of declaration?.dependencies ?? []) {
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
      continue;
    }
  }
  // 契约按锁文件里实际已装的全部契约（含传递闭包自动装入的）生成稳定锚点映射。
  for (const dependency of listDependencies(output)) {
    if (dependency.kind !== 'contracts') continue;
    const contractRoot = path.join(output, DEPENDENCY_ROOT, 'contracts', dependency.name);
    const entries = await readdir(contractRoot).catch(() => [] as string[]);
    if (entries.includes('index.ts')) {
      imports[`#kaiwu/${dependency.name}`] = `./${DEPENDENCY_ROOT}/contracts/${dependency.name}/index.ts`;
    }
    if (entries.some((name) => name.endsWith('.ts'))) {
      imports[`#kaiwu/${dependency.name}/*`] = `./${DEPENDENCY_ROOT}/contracts/${dependency.name}/*.ts`;
    }
  }
  // 共享入口（`sharedFiles` 合并到产品根的文件）同样以平台子路径导入消费，
  // 模板源码与生成产物用同一个说明符，构建脚本不必按环境改 import。
  for (const name of sharedFiles) {
    if (!name.endsWith('.ts')) continue;
    const stem = name.split('/').pop()!.replace(/\.ts$/, '');
    imports[`#kaiwu/${stem}`] = `./${name}`;
  }
  pkg.imports = Object.fromEntries(Object.entries(imports).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(pkgFile, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  await assertAssetImportsCovered(output, imports);
}

/**
 * 已装资产、适配器与契约里也会引用平台入口（例如组件用 `#kaiwu/view-runtime`、适配器用 `#kaiwu/storage-port/collection`）。
 * 生成时扫一遍已装依赖源码，发现 imports 没覆盖（精确键或通配键命中）就直接失败，免得断在构建期：
 * 缺哪个就在模板 `kaiwu.platform-deps.json` 里补对应依赖声明。
 */
async function assertAssetImportsCovered(output: string, imports: Record<string, string>): Promise<void> {
  const missing = new Map<string, string>();
  const walk = async (dir: string): Promise<void> => {
    let entries: Dirent[];
    try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { await walk(full); continue; }
      if (!entry.name.endsWith('.ts')) continue;
      const source = await readFile(full, 'utf8');
      for (const specifier of listKaiwuSpecifiers(source)) {
        if (!specifierCoveredByImports(specifier, imports)) missing.set(specifier, path.relative(output, full));
      }
    }
  };
  for (const kind of ['assets', 'adapters', 'contracts']) {
    await walk(path.join(output, DEPENDENCY_ROOT, kind));
  }
  if (missing.size > 0) {
    const detail = [...missing.entries()].map(([specifier, file]) => `${specifier}（${file}）`).join('、');
    throw new Error(`平台依赖引用了未声明的平台入口：${detail}；在模板 kaiwu.platform-deps.json 里补对应依赖声明`);
  }
}

/**
 * 把已装契约（含传递闭包契约）manifest 声明的 thirdPartyDependencies（如 "ajv@8.17.1"）合并进产品 package.json 的 dependencies。
 * 模板或产品已显式声明的同名依赖（含 devDependencies）保持原值，不覆盖产品自己的选择。
 */
async function writeContractThirdPartyDeps(output: string): Promise<void> {
  const pkgFile = path.join(output, 'package.json');
  const pkg = JSON.parse(await readFile(pkgFile, 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const dependencies = { ...(pkg.dependencies ?? {}) };
  let changed = false;
  for (const dependency of listDependencies(output)) {
    if (dependency.kind !== 'contracts') continue;
    const manifestFile = path.join(output, dependency.path, 'manifest.json');
    if (!existsSync(manifestFile)) continue;
    const manifest = JSON.parse(await readFile(manifestFile, 'utf8')) as { thirdPartyDependencies?: unknown };
    if (!Array.isArray(manifest.thirdPartyDependencies)) continue;
    for (const item of manifest.thirdPartyDependencies) {
      if (typeof item !== 'string') continue;
      const at = item.lastIndexOf('@');
      const name = at > 0 ? item.slice(0, at) : item;
      const range = at > 0 ? item.slice(at + 1) : '';
      if (!name || !range) continue;
      if (name in dependencies || name in (pkg.devDependencies ?? {})) continue;
      dependencies[name] = range;
      changed = true;
    }
  }
  if (changed) {
    pkg.dependencies = Object.fromEntries(Object.entries(dependencies).sort(([a], [b]) => a.localeCompare(b)));
    await writeFile(pkgFile, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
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
 * 资源目录按仓库相对路径镜像（`templates/` 与 `platform/scaffold-profiles/`），生成逻辑本身不复制。
 */
export interface TemplateResourceSource {
  /** 资源根：`templates/` 与 `platform/scaffold-profiles/` 均相对它解析。 */
  readonly root: string;
  /** 覆盖 Profile 定义目录；默认 `<root>/platform/scaffold-profiles`。 */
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
    profilesRoot: source?.profilesRoot ?? path.join(root, 'platform', 'scaffold-profiles'),
    // 能力资产只有一个事实源：平台公开资产目录。模板侧只留出处凭证，不再存第二份源码。
    gateAssetsRoot: path.join(root, 'platform', 'public', 'test-suites', 'project-gate'),
    controlPlaneAssetsRoot: path.join(root, 'platform', 'public', 'ai-engineering', 'ai-dev-control-plane'),
  };
}

const CONTROL_PLANE_ASSET = 'ai-dev-control-plane';
const CONTROL_PLANE_REGISTRY_FILE = 'authority-registry.json';

/** Profile 内容只存在于 platform/scaffold-profiles/<id>/profile.json；本工具只消费运行时注册表。 */
function registry(source?: TemplateResourceSource) {
  if (source === undefined) return profileRegistry();
  const profilesRoot = source.profilesRoot ?? path.join(source.root, 'platform', 'scaffold-profiles');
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

/**
 * 共享入口层：与 Profile 无关的产物文件（项目门禁入口、静态托管）只保留 `templates/shared/` 一份，
 * 由 Profile 的 `sharedFiles` 声明并入。Profile 目录里重复定义同名文件属于结构错误，直接拒绝。
 */
function mergeSharedFiles(templateFiles: readonly TemplateFile[], shared: readonly { name: string; absolute: string }[]): TemplateFile[] {
  const byRelative = new Map(templateFiles.map((file) => [file.relative, file]));
  for (const file of shared) {
    if (!existsSync(file.absolute)) throw new Error(`Profile 声明的共享入口不存在：${file.absolute}`);
    if (byRelative.has(file.name)) throw new Error(`共享入口不得在 Profile 模板内重复定义：${file.name}（唯一来源为 ${SHARED_TEMPLATE_ROOT}/）`);
    byRelative.set(file.name, { absolute: file.absolute, relative: file.name });
  }
  return [...byRelative.values()].sort((a, b) => (a.relative < b.relative ? -1 : a.relative > b.relative ? 1 : 0));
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

function outputRelativePath(relative: string): string {
  return relative.endsWith('.tpl') ? relative.slice(0, -'.tpl'.length) : relative;
}

const UUID_V7_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const PROJECT_MANIFEST_FILE = 'kaiwu.project.json';
const PROJECT_MANIFEST_TEMPLATE = 'kaiwu.project.json.tpl';
const SHARED_TEMPLATE_ROOT = 'templates/shared';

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
  const templateFiles = mergeSharedFiles(
    (await walkTemplate(profile.root)).filter((file) => path.basename(file.relative) !== PROJECT_MANIFEST_TEMPLATE),
    profile.sharedFiles.map((name) => ({ name, absolute: path.join(roots.repoRoot, SHARED_TEMPLATE_ROOT, name) })),
  );
  // 门禁与控制面按 `deps/tooling/<name>/<version>` 投放（与运行时、资产同一个依赖根），产品里不留平台副本。
  const toolingDeps = profile.includeGate
    ? [
      { name: 'project-gate', sourceDir: roots.gateAssetsRoot, version: gateVersion },
      { name: CONTROL_PLANE_ASSET, sourceDir: roots.controlPlaneAssetsRoot, version: controlPlaneVersion },
    ]
    : [];
  // 随包能力资产带出处凭证：凭证与平台源逐字节对得上才允许生成，改平台资产忘了重算凭证会当场失败。
  // 模板声明文件是模板元数据，不进产物：产品侧要什么由锁文件表达。
  const sourceFiles = [...templateFiles]
    .filter((file) => file.relative !== PLATFORM_DEPS_TEMPLATE);
  // 模板自己声明要哪些平台依赖；装到 `deps/` 固定位置并写锁文件（ADR-20261230 D6）。
  const platformDeps = await readPlatformDepsDeclaration(profile.root);
  const planned = [
    ...sourceFiles.map((file) => outputRelativePath(file.relative)),
    PROJECT_MANIFEST_FILE,
    CONTROL_PLANE_REGISTRY_FILE,
    ...(platformDeps || toolingDeps.length > 0 ? [LOCK_FILE, 'deps/'] : []),
    ...toolingDeps.map((tooling) => `${dependencyPath('tooling', tooling.name, tooling.version)}/`),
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
        // 契约按源码中的 #kaiwu/<name> 引用自动装入传递闭包（先依赖后本体），模板只需声明直接使用的契约。
        const explicitContracts = new Map(
          platformDeps.dependencies.filter((d) => d.kind === 'contracts').map((d) => [d.name, path.join(roots.repoRoot, d.source ?? '')]),
        );
        const defaultContractsRoot = path.join(roots.repoRoot, 'platform', 'public', 'contracts');
        const contractSource = (name: string): string | undefined => {
          const hit = explicitContracts.get(name) ?? path.join(defaultContractsRoot, name);
          return existsSync(path.join(hit, 'src')) ? hit : undefined;
        };
        for (const name of collectContractClosure([...explicitContracts.keys()], contractSource)) {
          installDependency({ projectDir: output, name, kind: 'contracts', version, sourceDir: contractSource(name)! });
        }
        for (const dependency of platformDeps.dependencies) {
          if (dependency.kind === 'contracts') continue;
          // 运行时来自本次打包产物；资产按声明里的仓库路径取源，不混用同一个目录。
          const sourceDir = dependency.kind === 'app-runtime' ? staging : path.join(roots.repoRoot, dependency.source ?? '');
          installDependency({ projectDir: output, name: dependency.name, kind: dependency.kind, version, sourceDir });
        }
      } finally {
        await rm(staging, { recursive: true, force: true });
      }
    }
    // 包内入口由依赖与共享入口决定：模板只声明依赖，不手写映射，新增平台入口不会漏改模板。
    await writeDependencyImports(output, platformDeps, profile.sharedFiles);
    await writeContractThirdPartyDeps(output);
    // 工具依赖与运行时、资产同一个 `deps/` 根：位置、版本与逐文件摘要都落在锁文件里。
    for (const tooling of toolingDeps) {
      installDependency({ projectDir: output, name: tooling.name, kind: 'tooling', version: tooling.version, sourceDir: tooling.sourceDir });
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