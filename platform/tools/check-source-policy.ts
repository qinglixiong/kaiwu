#!/usr/bin/env node
/**
 * 第一方源码语言政策：TypeScript + ESM。
 *
 * 对应 AGENTS.md 硬边界「第一方手写源码统一 TypeScript + ESM，不新增手写 JS/MJS」，
 * 把这条红线从「靠人读文档」改成「跑一次就报」。按需运行，不是门禁。
 *
 * 只做两条零歧义判定，不做语法分析：
 *   1. 第一方源码区不得出现 .js / .mjs / .cjs 文件。
 *      豁免：dist（构建产物）、archive（历史归档）、第三方原样资产（见 vendored.ts）。
 *   2. .ts 文件不得用 module.exports / exports.x = 形式导出（CJS 导出语法）。
 *
 * 已知未覆盖（n/a，出现真实事故再加）：
 *   裸 require() 调用。当前仓库 5 处命中里，2 处由 createRequire 提供（合法的 ESM 互操作）、
 *   2 处在测试字符串里、1 处是检测用的正则字面量。纯文本匹配无法区分，误报会淹没真信号。
 *
 * 用法：
 *   node platform/tools/check-source-policy.ts              # 扫描整个仓库
 *   node platform/tools/check-source-policy.ts --root <dir>  # 指定扫描根（测试与独立扫描用）
 *   node platform/tools/check-source-policy.ts --list        # 只列扫描范围，不判定
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isVendored } from './vendored.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../..');

/** 递归扫描的第一方源码区。 */
const SCAN_ROOTS = ['platform', 'tooling', 'templates'] as const;

/** 目录段命中即整段跳过。 */
const SKIP_DIR_NAMES = new Set([
  'node_modules',
  '.git',
  'dist',
  'archive',
  '.trae',
  '.workbuddy',
  'artifacts',
  '.pages',
]);

const JS_EXTENSIONS = ['.js', '.mjs', '.cjs'];

/** CJS 导出语法：行首的 module.exports 或 exports.xxx = */
const CJS_EXPORT_PATTERN = /^[ \t]*(?:module\.exports|exports\.[A-Za-z_$][\w$]*[ \t]*=)/m;

export type ViolationKind = 'js-source' | 'cjs-exports';

export interface Violation {
  /** 相对扫描根的 POSIX 路径。 */
  path: string;
  kind: ViolationKind;
  detail: string;
}

function toPosix(value: string): string {
  return value.split(path.sep).join('/');
}

/**
 * `.gitignore` 里声明为目录的规则（`xxx/`）。构建产物落在被忽略的目录里就不进库，
 * 源码政策只判定「仓库内容」：本机构建出来的产物不该把这项检查打红。
 */
export function ignoredDirectories(root: string): string[] {
  let text: string;
  try {
    text = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
  } catch {
    return [];
  }
  const prefixes: string[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.length === 0 || line.startsWith('#') || line.startsWith('!') || !line.endsWith('/')) continue;
    prefixes.push(line.replace(/^\/+/, '').replace(/\/+$/, ''));
  }
  return prefixes;
}

/** 判定一个相对路径是否豁免（生成物 / 历史归档 / 第三方原样资产 / 被 git 忽略的产物目录）。 */
export function isExempt(relative: string, ignored: readonly string[] = []): boolean {
  const rel = toPosix(relative);
  if (rel.split('/').some((segment) => SKIP_DIR_NAMES.has(segment))) return true;
  if (ignored.some((prefix) => prefix.length > 0 && (rel === prefix || rel.startsWith(prefix + '/')))) return true;
  return isVendored(rel);
}

function walk(dir: string, root: string, ignored: readonly string[], out: Violation[]): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    const rel = toPosix(path.relative(root, abs));
    if (isExempt(rel, ignored)) continue;
    if (entry.isDirectory()) {
      walk(abs, root, ignored, out);
      continue;
    }
    if (!entry.isFile()) continue;

    const ext = path.extname(entry.name).toLowerCase();
    if (JS_EXTENSIONS.includes(ext)) {
      out.push({
        path: rel,
        kind: 'js-source',
        detail: `第一方源码区不得有 ${ext} 文件；改成 .ts，或确认它是构建产物后放到 dist/`,
      });
      continue;
    }
    if (ext === '.ts') {
      const source = fs.readFileSync(abs, 'utf8');
      if (CJS_EXPORT_PATTERN.test(source)) {
        out.push({
          path: rel,
          kind: 'cjs-exports',
          detail: '使用 CJS 导出语法；改成 ESM 的 export / export default',
        });
      }
    }
  }
}

/** 扫描给定根目录，返回全部违规。纯只读，不改任何文件。 */
export function findViolations(root: string): Violation[] {
  const absRoot = path.resolve(root);
  const violations: Violation[] = [];

  // 根目录顶层的 .ts（如 kaiwu.ts），不递归，避免把 docs/archive 带进来
  let topEntries: fs.Dirent[] = [];
  try {
    topEntries = fs.readdirSync(absRoot, { withFileTypes: true });
  } catch {
    return violations;
  }
  for (const entry of topEntries) {
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (JS_EXTENSIONS.includes(ext)) {
      violations.push({
        path: entry.name,
        kind: 'js-source',
        detail: `第一方源码区不得有 ${ext} 文件；改成 .ts，或确认它是构建产物后放到 dist/`,
      });
      continue;
    }
    if (ext !== '.ts') continue;
    const abs = path.join(absRoot, entry.name);
    if (CJS_EXPORT_PATTERN.test(fs.readFileSync(abs, 'utf8'))) {
      violations.push({
        path: entry.name,
        kind: 'cjs-exports',
        detail: '使用 CJS 导出语法；改成 ESM 的 export / export default',
      });
    }
  }

  const ignored = ignoredDirectories(absRoot);
  for (const scanRoot of SCAN_ROOTS) {
    const abs = path.join(absRoot, scanRoot);
    if (!fs.existsSync(abs)) continue;
    walk(abs, absRoot, ignored, violations);
  }

  return violations.sort((a, b) => a.path.localeCompare(b.path));
}

function parseRoot(argv: readonly string[]): string {
  const index = argv.indexOf('--root');
  if (index === -1) return REPO_ROOT;
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    console.error('✗ --root 需要一个目录参数');
    process.exit(2);
  }
  return path.resolve(value);
}

function main(): void {
  const argv = process.argv.slice(2);
  const root = parseRoot(argv);

  if (argv.includes('--list')) {
    console.log(`扫描根：${root}`);
    for (const scanRoot of SCAN_ROOTS) console.log(`  ${scanRoot}/`);
    console.log('  根目录顶层 *.ts');
    return;
  }

  const started = Date.now();
  const violations = findViolations(root);
  const ms = Date.now() - started;

  if (violations.length === 0) {
    console.log(`✓ 第一方源码语言政策通过（${ms}ms）：没有手写 JS/MJS，也没有 CJS 导出语法`);
    return;
  }

  console.error(`✗ 第一方源码语言政策失败（${violations.length} 项，${ms}ms）：`);
  for (const violation of violations) {
    console.error(`  - [${violation.kind}] ${violation.path}`);
    console.error(`    ${violation.detail}`);
  }
  process.exit(1);
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
