#!/usr/bin/env node
/**
 * Create an independent product from a portable Kaiwu template.
 * This tool runs at generation time only; generated products do not depend on it.
 */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { lstat, mkdir, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const templateRoot = path.join(repoRoot, 'templates', 'standalone');
const templateId = 'standalone-node-service';
const templateVersion = '1.0.0';
const textExtensions = new Set(['.md', '.tpl', '.json', '.ts', '.mjs', '.html', '.css', '.yml', '.yaml', '.txt']);

function usage() {
  console.log([
    'Kaiwu independent product generator',
    '',
    '  node platform/tools/create-product.mjs --id <kebab-id> --title "<title>" --out <path>',
    '',
    'Options:',
    '  --kind node-service   Template kind (default: node-service)',
    '  --git-init            Initialize a local Git repository; does not set remote or push',
    '  --dry-run             Print planned files without writing',
    '',
    'The output must be outside the Kaiwu platform repository.',
  ].join('\n'));
}

function parseArgs(argv) {
  const options = { kind: 'node-service', gitInit: false, dryRun: false };
  const valueFlags = new Set(['--id', '--title', '--out', '--kind']);
  const seen = new Set();
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--git-init') { options.gitInit = true; continue; }
    if (flag === '--dry-run') { options.dryRun = true; continue; }
    if (flag === '--help' || flag === '-h') { options.help = true; continue; }
    if (!valueFlags.has(flag)) throw new Error('未知参数：' + flag);
    const value = argv[i + 1];
    if (!value || value.startsWith('--')) throw new Error('参数缺少值：' + flag);
    if (seen.has(flag)) throw new Error('参数重复：' + flag);
    seen.add(flag);
    options[flag.slice(2)] = value;
    i += 1;
  }
  return options;
}

function validateOptions(options) {
  if (options.help) return;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(options.id ?? '') || options.id.length < 2 || options.id.length > 40) {
    throw new Error('--id 必须是 2–40 位小写 kebab-case');
  }
  if (typeof options.title !== 'string' || !options.title.trim() || /[\u0000-\u001f\u007f]/.test(options.title)) {
    throw new Error('--title 必须是非空可读文本，不能包含控制字符');
  }
  if (typeof options.out !== 'string' || !options.out.trim()) throw new Error('--out 必填');
  if (options.kind !== 'node-service') throw new Error('当前仅支持 --kind node-service');
}

function isInside(parent, candidate) {
  const relative = path.relative(parent, candidate);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

function renderText(input, options, relativePath) {
  const title = relativePath.endsWith('.json') || relativePath.endsWith('.json.tpl')
    ? JSON.stringify(options.title.trim()).slice(1, -1)
    : options.title.trim();
  const rendered = input.replaceAll('{{id}}', options.id).replaceAll('{{title}}', title);
  if (rendered.includes('{{') || rendered.includes('}}')) {
    throw new Error('模板残留未替换占位符：' + relativePath);
  }
  return rendered;
}

async function walkTemplate(directory, prefix = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    if (['.git', 'node_modules', 'dist', '.data'].includes(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    const relative = path.join(prefix, entry.name);
    const stat = await lstat(absolute);
    if (stat.isSymbolicLink()) throw new Error('模板禁止符号链接：' + relative);
    if (stat.isDirectory()) files.push(...await walkTemplate(absolute, relative));
    else if (stat.isFile()) files.push({ absolute, relative });
    else throw new Error('模板包含非普通文件：' + relative);
  }
  return files;
}

function outputRelativePath(relative) {
  const renames = new Map([
    ['package.json.tpl', 'package.json'],
    ['project.config.json.tpl', 'project.config.json'],
    ['AGENTS.md.tpl', 'AGENTS.md'],
    ['README.md.tpl', 'README.md'],
  ]);
  return renames.get(relative) ?? relative;
}

export async function createProduct(input) {
  const options = { kind: 'node-service', gitInit: false, dryRun: false, ...input };
  validateOptions(options);
  const requestedOut = path.resolve(process.cwd(), options.out);
  if (isInside(repoRoot, requestedOut)) throw new Error('独立产品输出路径不能位于 Kaiwu 平台仓库内');
  try {
    await lstat(requestedOut);
    throw new Error('输出目录已存在，拒绝覆盖：' + requestedOut);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  const parent = path.dirname(requestedOut);
  let realParent;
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
    if (error?.code !== 'ENOENT') throw error;
  }
  const sourceFiles = await walkTemplate(templateRoot);
  const planned = sourceFiles.map((file) => outputRelativePath(file.relative));
  if (options.dryRun) return { output, files: planned, dryRun: true };
  await mkdir(output, { recursive: false });
  try {
    const digest = createHash('sha256');
    for (const file of sourceFiles) {
      const relative = outputRelativePath(file.relative);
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
        ? renderText(raw.toString('utf8'), options, file.relative)
        : raw;
      await writeFile(target, data, { flag: 'wx' });
    }
    const configPath = path.join(output, 'project.config.json');
    const projectConfig = JSON.parse(await readFile(configPath, 'utf8'));
    projectConfig.templateProvenance = {
      schema: 'kaiwu.template-provenance/1',
      templateId,
      templateVersion,
      sourceDigest: digest.digest('hex'),
      generatedAt: new Date().toISOString(),
    };
    await writeFile(configPath, JSON.stringify(projectConfig, null, 2) + '\n', 'utf8');
    if (options.gitInit) {
      const git = spawnSync('git', ['init', '-b', 'main'], { cwd: output, encoding: 'utf8' });
      if (git.status !== 0) throw new Error('git init 失败：' + (git.stderr || git.stdout || 'unknown error'));
    }
    return { output, files: planned, gitInitialized: options.gitInit, dryRun: false };
  } catch (error) {
    await rm(output, { recursive: true, force: true });
    throw error;
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) { usage(); return; }
  validateOptions(options);
  const result = await createProduct(options);
  console.log(result.dryRun ? '[dry-run] 不写入文件' : '[created] 独立产品已生成');
  console.log('输出：' + result.output);
  console.log('文件：' + result.files.length);
  if (result.gitInitialized) console.log('Git：已初始化本地 main 分支；未配置 remote、未推送');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error('[create-product] ' + error.message);
    process.exitCode = 1;
  });
}
