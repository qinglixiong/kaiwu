#!/usr/bin/env node
/**
 * Create an independent product from a portable Kaiwu template profile.
 * This tool runs at generation time only; generated products do not depend on it.
 */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { lstat, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateUuidV7 } from '../public/contracts/project-model/src/identity.ts';
import { validateProjectManifest } from '../public/contracts/project-model/src/validate.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const templateProfilesRoot = path.join(repoRoot, 'templates');
const gateAssetsRoot = path.join(templateProfilesRoot, 'standalone', 'assets', 'project-gate');
const textExtensions = new Set(['.md', '.tpl', '.json', '.ts', '.mjs', '.html', '.css', '.yml', '.yaml', '.txt']);

interface TemplateProfile {
  root: string;
  templateId: string;
  templateVersion: string;
  kinds: string[];
  includeGate: boolean;
  projectKind: 'application' | 'service' | 'library' | 'cli' | 'other';
}

const PROFILES: Record<string, TemplateProfile> = {
  'node-service': {
    root: path.join(templateProfilesRoot, 'standalone'),
    templateId: 'standalone-node-service',
    templateVersion: '2.0.0',
    kinds: ['node-service'],
    includeGate: false,
    projectKind: 'service',
  },
  'static-site': {
    root: path.join(templateProfilesRoot, 'profiles', 'static-site'),
    templateId: 'static-site',
    templateVersion: '1.0.0',
    kinds: ['static-site'],
    includeGate: true,
    projectKind: 'application',
  },
  'browser-web-app': {
    root: path.join(templateProfilesRoot, 'profiles', 'browser-web-app'),
    templateId: 'browser-web-app',
    templateVersion: '1.0.0',
    kinds: ['browser-web-app'],
    includeGate: true,
    projectKind: 'application',
  },
  'cloudflare-worker': {
    root: path.join(templateProfilesRoot, 'profiles', 'cloudflare-worker'),
    templateId: 'cloudflare-worker',
    templateVersion: '1.0.0',
    kinds: ['cloudflare-worker'],
    includeGate: true,
    projectKind: 'service',
  },
  'full-stack-web-app': {
    root: path.join(templateProfilesRoot, 'profiles', 'full-stack-web-app'),
    templateId: 'full-stack-web-app',
    templateVersion: '1.0.0',
    kinds: ['full-stack-web-app'],
    includeGate: true,
    projectKind: 'application',
  },
  cli: {
    root: path.join(templateProfilesRoot, 'profiles', 'cli-library'),
    templateId: 'cli',
    templateVersion: '1.0.0',
    kinds: ['cli'],
    includeGate: true,
    projectKind: 'cli',
  },
  library: {
    root: path.join(templateProfilesRoot, 'profiles', 'cli-library'),
    templateId: 'library',
    templateVersion: '1.0.0',
    kinds: ['library'],
    includeGate: true,
    projectKind: 'library',
  },
  custom: {
    root: path.join(templateProfilesRoot, 'profiles', 'custom'),
    templateId: 'custom',
    templateVersion: '1.0.0',
    kinds: ['custom'],
    includeGate: true,
    // custom 是可运行应用骨架；project-gate 的声明校验只接受
    // application / service / library / cli / platform / tooling，故不能落 other
    projectKind: 'application',
  },
};

const KIND_TO_PROFILE: Record<string, string> = Object.fromEntries(
  Object.entries(PROFILES).flatMap(([name, profile]) => profile.kinds.map((kind) => [kind, name])),
);

export interface ProductProfileInfo {
  readonly kind: string;
  readonly templateId: string;
  readonly templateVersion: string;
  readonly projectKind: TemplateProfile['projectKind'];
}

/** Public catalog for CLIs and help text; templates remain owned by this generator. */
export function listProductProfiles(): readonly ProductProfileInfo[] {
  return Object.keys(KIND_TO_PROFILE).sort().map((kind) => {
    const profile = PROFILES[KIND_TO_PROFILE[kind] as string] as TemplateProfile;
    return {
      kind,
      templateId: profile.templateId,
      templateVersion: profile.templateVersion,
      projectKind: profile.projectKind,
    };
  });
}

function usage(): void {
  console.log([
    'Kaiwu independent product generator',
    '',
    '  node platform/tools/create-product.ts --id <kebab-id> --title "<title>" --out <path>',
    '',
    'Options:',
    '  --kind <profile>        Template profile (default: node-service)',
    `                          可选：${Object.keys(KIND_TO_PROFILE).join(' / ')}`,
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

function validateOptions(options: ProductOptions): asserts options is ValidatedProductOptions {
  if (options.help) return;
  const id = options.id ?? '';
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length < 2 || id.length > 40) {
    throw new Error('--id 必须是 2–40 位小写 kebab-case');
  }
  if (typeof options.title !== 'string' || !options.title.trim() || /[\u0000-\u001f\u007f]/.test(options.title)) {
    throw new Error('--title 必须是非空可读文本，不能包含控制字符');
  }
  if (typeof options.out !== 'string' || !options.out.trim()) throw new Error('--out 必填');
  if (!Object.prototype.hasOwnProperty.call(KIND_TO_PROFILE, options.kind)) {
    throw new Error(`不支持的 --kind ${options.kind}；可选 profile：${Object.keys(KIND_TO_PROFILE).join(' / ')}`);
  }
}

function isInside(parent: string, candidate: string): boolean {
  const relative = path.relative(parent, candidate);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

function hasErrorCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: unknown }).code === code;
}

function renderText(input: string, options: ValidatedProductOptions, relativePath: string, gateVersion: string, projectId: string): string {
  const title = relativePath.endsWith('.json') || relativePath.endsWith('.json.tpl')
    ? JSON.stringify(options.title.trim()).slice(1, -1)
    : options.title.trim();
  const rendered = input
    .replaceAll('{{id}}', options.id)
    .replaceAll('{{projectId}}', projectId)
    .replaceAll('{{title}}', title)
    .replaceAll('{{kind}}', options.kind)
    .replaceAll('{{projectGateVersion}}', gateVersion);
  if (rendered.includes('{{') || rendered.includes('}}')) {
    throw new Error('模板残留未替换占位符：' + relativePath);
  }
  return rendered;
}

interface TemplateFile {
  absolute: string;
  relative: string;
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

function extractProductMetadata(config: Record<string, unknown>): Record<string, unknown> {
  const meta: Record<string, unknown> = {};
  if (typeof config.maturity === 'string' && config.maturity.trim()) meta.maturity = config.maturity.trim();
  if (typeof config.role === 'string' && config.role.trim()) meta.role = config.role.trim();
  if (Array.isArray(config.verificationTargets)) {
    meta.verificationTargets = config.verificationTargets.filter((item): item is string => typeof item === 'string');
  }
  if (typeof config.projectContext === 'string' && config.projectContext.trim()) meta.projectContext = config.projectContext.trim();
  return meta;
}

function buildProjectManifest(
  input: CreateProductInput,
  profile: TemplateProfile,
  projectId: string,
  productMetadata?: Record<string, unknown>,
): Record<string, unknown> {
  return {
    schema: 'kaiwu.project/1',
    projectId,
    name: input.title.trim(),
    kind: profile.projectKind,
    description: `Independent ${input.kind ?? 'node-service'} project generated by Kaiwu.`,
    ...(input.workspaceRef === undefined ? {} : { workspaceRef: { workspaceId: input.workspaceRef.workspaceId } }),
    ...(productMetadata && Object.keys(productMetadata).length ? { metadata: { 'kaiwu.product': productMetadata } } : {}),
    modules: [],
    packages: [],
    locations: profile.templateId === 'standalone-node-service'
      ? [
        { locationId: 'project-frontend', kind: 'source', path: 'frontend', required: true, include: ['**/*.ts'], exclude: ['node_modules/**'] },
        { locationId: 'project-backend', kind: 'source', path: 'backend', required: true, include: ['**/*.ts'], exclude: ['node_modules/**'] },
        { locationId: 'project-contracts', kind: 'contract', path: 'contracts', required: true, include: ['**/*'], exclude: [] },
        { locationId: 'project-tests', kind: 'test', path: 'tests', required: true, include: ['**/*.ts'], exclude: ['node_modules/**'] },
      ]
      : [
        { locationId: 'project-source', kind: 'source', path: 'src', required: true, include: ['**/*.ts'], exclude: ['node_modules/**'] },
        { locationId: 'project-tests', kind: 'test', path: 'tests', required: true, include: ['**/*.ts'], exclude: ['node_modules/**'] },
      ],
    sourcePolicy: {
      languages: [
        {
          languageRefId: 'typescript',
          language: 'TypeScript',
          moduleSystem: 'ESM',
          locationIds: profile.templateId === 'standalone-node-service'
            ? ['project-frontend', 'project-backend']
            : ['project-source'],
          extensions: ['.ts'],
        },
      ],
    },
    profileRefs: [],
    targetRefs: [],
    projectContracts: [],
    capabilityRefs: [],
    assetRefs: [],
    commands: [],
    environment: [],
    instructionRefs: [],
  };
}

function resolveProjectId(requested: string | undefined): string {
  if (requested === undefined) return generateUuidV7();
  if (!UUID_V7_PATTERN.test(requested)) throw new Error('projectId 必须是合法的 UUIDv7');
  return requested;
}

export async function createProduct(input: CreateProductInput): Promise<CreateProductResult> {
  const options: ValidatedProductOptions = {
    kind: input.kind ?? 'node-service',
    gitInit: input.gitInit ?? false,
    dryRun: input.dryRun ?? false,
    id: input.id,
    title: input.title,
    out: input.out,
  };
  validateOptions(options);
  const profileName = KIND_TO_PROFILE[options.kind];
  const profile = profileName ? PROFILES[profileName] : undefined;
  if (!profile) throw new Error('未找到模板 profile：' + options.kind);
  const projectId = resolveProjectId(input.projectId);
  const gateVersion = (JSON.parse(await readFile(path.join(gateAssetsRoot, 'version.json'), 'utf8')) as { version: string }).version;
  let productMetadata: Record<string, unknown> | undefined;
  try {
    const renderedConfig = renderText(
      await readFile(path.join(profile.root, 'project.config.json.tpl'), 'utf8'),
      options,
      'project.config.json.tpl',
      gateVersion,
      projectId,
    );
    productMetadata = extractProductMetadata(JSON.parse(renderedConfig) as Record<string, unknown>);
  } catch (error) {
    if (!hasErrorCode(error, 'ENOENT')) throw error;
  }
  const manifest = buildProjectManifest(input, profile, projectId, productMetadata);
  const validatedManifest = validateProjectManifest(manifest);
  if (!validatedManifest.ok) {
    throw new Error('生成的 kaiwu.project.json 未通过契约校验：' + validatedManifest.diagnostics.map((item) => item.code).join(', '));
  }
  const requestedOut = path.resolve(process.cwd(), options.out);
  if (isInside(repoRoot, requestedOut)) throw new Error('独立产品输出路径不能位于 Kaiwu 平台仓库内');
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
  const realRepo = await realpath(repoRoot);
  if (isInside(realRepo, output)) throw new Error('输出路径经符号链接解析后落在平台仓库内，拒绝写入');
  try {
    await lstat(output);
    throw new Error('输出目录已存在，拒绝覆盖：' + output);
  } catch (error) {
    if (!hasErrorCode(error, 'ENOENT')) throw error;
  }
  const templateFiles = await walkTemplate(profile.root);
  const gateFiles = profile.includeGate ? await walkTemplate(gateAssetsRoot, path.join('assets', 'project-gate')) : [];
  const sourceFiles = [...templateFiles, ...gateFiles];
  const planned = [...sourceFiles.map((file) => outputRelativePath(file.relative)), PROJECT_MANIFEST_FILE];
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
      const raw = await readFile(file.absolute);
      digest.update(relative.split(path.sep).join('/'));
      digest.update('\0');
      digest.update(raw);
      digest.update('\0');
      const extension = path.extname(file.relative);
      const data = textExtensions.has(extension)
        ? renderText(raw.toString('utf8'), options, file.relative, gateVersion, projectId)
        : raw;
      await writeFile(target, data, { flag: 'wx' });
    }
    if (seen.has(PROJECT_MANIFEST_FILE)) throw new Error('模板与生成的项目 Manifest 路径冲突：' + PROJECT_MANIFEST_FILE);
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
    // 过渡兼容投影：project-gate 当前仍消费 kaiwu.product/2；平台工具与声明入口以 kaiwu.project.json 为准。
    const configPath = path.join(output, 'project.config.json');
    const projectConfig = JSON.parse(await readFile(configPath, 'utf8')) as Record<string, unknown>;
    projectConfig.templateProvenance = {
      schema: 'kaiwu.template-provenance/1',
      templateId: profile.templateId,
      templateVersion: profile.templateVersion,
      sourceDigest: digest.digest('hex'),
      generatedAt: new Date().toISOString(),
    };
    await writeFile(configPath, JSON.stringify(projectConfig, null, 2) + '\n', 'utf8');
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