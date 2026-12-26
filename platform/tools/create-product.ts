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
}

const PROFILES: Record<string, TemplateProfile> = {
  'node-service': {
    root: path.join(templateProfilesRoot, 'standalone'),
    templateId: 'standalone-node-service',
    templateVersion: '2.0.0',
    kinds: ['node-service'],
    includeGate: false,
  },
  'static-site': {
    root: path.join(templateProfilesRoot, 'profiles', 'static-site'),
    templateId: 'static-site',
    templateVersion: '1.0.0',
    kinds: ['static-site'],
    includeGate: true,
  },
  'browser-web-app': {
    root: path.join(templateProfilesRoot, 'profiles', 'browser-web-app'),
    templateId: 'browser-web-app',
    templateVersion: '1.0.0',
    kinds: ['browser-web-app'],
    includeGate: true,
  },
  'cloudflare-worker': {
    root: path.join(templateProfilesRoot, 'profiles', 'cloudflare-worker'),
    templateId: 'cloudflare-worker',
    templateVersion: '1.0.0',
    kinds: ['cloudflare-worker'],
    includeGate: true,
  },
  'full-stack-web-app': {
    root: path.join(templateProfilesRoot, 'profiles', 'full-stack-web-app'),
    templateId: 'full-stack-web-app',
    templateVersion: '1.0.0',
    kinds: ['full-stack-web-app'],
    includeGate: true,
  },
  cli: {
    root: path.join(templateProfilesRoot, 'profiles', 'cli-library'),
    templateId: 'cli',
    templateVersion: '1.0.0',
    kinds: ['cli'],
    includeGate: true,
  },
  library: {
    root: path.join(templateProfilesRoot, 'profiles', 'cli-library'),
    templateId: 'library',
    templateVersion: '1.0.0',
    kinds: ['library'],
    includeGate: true,
  },
  custom: {
    root: path.join(templateProfilesRoot, 'profiles', 'custom'),
    templateId: 'custom',
    templateVersion: '1.0.0',
    kinds: ['custom'],
    includeGate: true,
  },
};

const KIND_TO_PROFILE: Record<string, string> = Object.fromEntries(
  Object.entries(PROFILES).flatMap(([name, profile]) => profile.kinds.map((kind) => [kind, name])),
);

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
}

export interface CreateProductResult {
  output: string;
  files: string[];
  dryRun: boolean;
  gitInitialized?: boolean;
  templateId: string;
  templateVersion: string;
  kind: string;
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

function renderText(input: string, options: ValidatedProductOptions, relativePath: string, gateVersion: string): string {
  const title = relativePath.endsWith('.json') || relativePath.endsWith('.json.tpl')
    ? JSON.stringify(options.title.trim()).slice(1, -1)
    : options.title.trim();
  const rendered = input
    .replaceAll('{{id}}', options.id)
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
  const gateVersion = (JSON.parse(await readFile(path.join(gateAssetsRoot, 'version.json'), 'utf8')) as { version: string }).version;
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
  const planned = sourceFiles.map((file) => outputRelativePath(file.relative));
  if (options.dryRun) {
    return { output, files: planned, dryRun: true, templateId: profile.templateId, templateVersion: profile.templateVersion, kind: options.kind };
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
        ? renderText(raw.toString('utf8'), options, file.relative, gateVersion)
        : raw;
      await writeFile(target, data, { flag: 'wx' });
    }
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