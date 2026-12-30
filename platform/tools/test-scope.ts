#!/usr/bin/env node
/**
 * 变更影响面选测（test selection）。
 *
 * 全量测试在这台机器上会把流程拖死：一个"顺手跑全量"的命令比按影响面选测慢一两个数量级，
 * 而且绝大多数改动根本碰不到全仓。本工具按「改动了哪些文件 → 哪些测试的依赖闭包含它们」选测试：
 *
 * - 变更来源：`git diff --name-only <base>...HEAD` 加当前工作区/暂存区的未提交改动；
 * - 候选测试：仓库里维护中的测试目录（固定根，不扫全仓、不扫 node_modules）；
 * - 依赖闭包：从测试文件出发只跟随相对 import，递归解析到具体文件；
 * - 命中即选中；没有命中也如实报告「这批改动没有测试覆盖」，不伪装成通过。
 *
 * 用法：
 *   node platform/tools/test-scope.ts                只列出选中的测试文件（范围＝未提交改动）
 *   node platform/tools/test-scope.ts --run          选中后直接跑（node --test <files>）
 *   node platform/tools/test-scope.ts --base <ref>   把范围扩大到「相对该基线的整条分支差异」
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** 测试根：仓库里维护测试的固定目录，按约定列出来，不做全仓遍历。 */
export const TEST_ROOTS = [
  'platform/app',
  'platform/frontend',
  'platform/backend',
  'platform/public',
  'platform/tools/tests',
  'tooling',
  'templates',
];
const IMPORT_PATTERN = /(?:from\s+|import\s*\(\s*|import\s+)['"](\.[^'"]+)['"]/g;

function git(args: readonly string[]): string {
  const result = spawnSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8' });
  if (result.status !== 0) return '';
  return result.stdout;
}

function baseRef(explicit?: string): string | undefined {
  if (explicit === undefined) return undefined;
  if (git(['rev-parse', '--verify', '--quiet', explicit]).trim() === '') throw new Error('基线不存在：' + explicit);
  return explicit;
}

/**
 * 变更文件（相对仓库根）：默认只看未提交改动——日常推进的测试范围就应该只有「我刚动的东西」；
 * 显式 `--base <ref>` 才扩大到「相对某个基线的整条分支差异」，用于合并前的整体核对。
 */
export function changedFiles(base: string | undefined): string[] {
  const files = new Set<string>();
  if (base !== undefined) {
    for (const line of git(['diff', '--name-only', `${base}...HEAD`]).split('\n')) if (line.trim()) files.add(line.trim());
  }
  for (const line of git(['status', '--porcelain']).split('\n')) {
    const entry = line.slice(3).trim();
    if (!entry) continue;
    const renamed = entry.split(' -> ');
    files.add((renamed[renamed.length - 1] as string).trim());
  }
  return [...files].filter((file) => fs.existsSync(path.join(REPO_ROOT, file)));
}

export function listTests(): string[] {
  const out: string[] = [];
  const walk = (relative: string): void => {
    const absolute = path.join(REPO_ROOT, relative);
    if (!fs.existsSync(absolute)) return;
    for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'generated' || entry.name === 'dist' || entry.name === '.git') continue;
      const child = path.join(relative, entry.name);
      if (entry.isDirectory()) walk(child);
      else if (entry.isFile() && entry.name.endsWith('.test.ts')) out.push(child);
    }
  };
  for (const root of TEST_ROOTS) walk(root);
  return out.sort();
}

function resolveSpecifier(fromFile: string, specifier: string): string | undefined {
  const base = path.resolve(REPO_ROOT, path.dirname(fromFile), specifier);
  const candidates = [base, `${base}.ts`, path.join(base, 'index.ts')];
  return candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
}

/** 相对 import 闭包：只在仓库内解析，跟随一次即可（测试→模块→模块）。 */
export function dependencyClosure(testFile: string): Set<string> {
  const seen = new Set<string>();
  const queue = [testFile];
  while (queue.length > 0) {
    const current = queue.pop() as string;
    if (seen.has(current)) continue;
    seen.add(current);
    if (!current.endsWith('.ts')) continue;
    let source: string;
    try {
      source = fs.readFileSync(path.join(REPO_ROOT, current), 'utf8');
    } catch {
      continue;
    }
    for (const match of source.matchAll(IMPORT_PATTERN)) {
      const specifier = match[1];
      if (specifier === undefined) continue;
      const resolved = resolveSpecifier(current, specifier);
      if (resolved !== undefined) queue.push(path.relative(REPO_ROOT, resolved));
    }
  }
  return seen;
}

function parseArgs(argv: readonly string[]): { run: boolean; base?: string } {
  const options: { run: boolean; base?: string } = { run: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--run') { options.run = true; continue; }
    if (arg === '--base') {
      const value = argv[index + 1];
      if (value === undefined) throw new Error('--base 缺少参数值');
      options.base = value;
      index += 1;
      continue;
    }
    throw new Error('未知参数：' + String(arg));
  }
  return options;
}

/** 按变更文件选出受影响的测试文件（导出以便守卫测试核对「候选根覆盖全部测试」）。 */
export function selectTests(changed: readonly string[]): string[] {
  return listTests().filter((test) => {
    const closure = dependencyClosure(test);
    return changed.some((file) => closure.has(file));
  });
}

export function main(argv: readonly string[]): number {
  const options = parseArgs(argv);
  const changed = changedFiles(baseRef(options.base));
  if (changed.length === 0) {
    process.stdout.write('没有检测到改动；不选测试，也不声称通过。\n');
    return 0;
  }
  const selected = selectTests(changed);
  process.stdout.write(`改动 ${changed.length} 个文件，命中 ${selected.length} 个测试文件：\n`);
  for (const file of selected) process.stdout.write(`  - ${file}\n`);
  if (selected.length === 0) {
    process.stdout.write('这批改动没有测试覆盖（不是通过，是没测）。\n');
    return 0;
  }
  if (!options.run) return 0;
  const run = spawnSync('node', ['--import', './platform/app/test-setup.ts', '--test', ...selected], { cwd: REPO_ROOT, stdio: 'inherit' });
  return run.status ?? 1;
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exit(main(process.argv.slice(2)));
  } catch (error) {
    process.stderr.write('[test-scope] ' + (error instanceof Error ? error.message : String(error)) + '\n');
    process.exit(1);
  }
}
