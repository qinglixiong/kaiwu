#!/usr/bin/env node
/**
 * project-model core import gate.
 *
 * Scans src/core/** for node:* or bare Node builtin imports (static, re-export, dynamic import, require).
 * The pure core subpath must stay runtime-neutral; Node I/O loaders live outside src/core/.
 *
 * Usage: node platform/public/contracts/project-model/scripts/check-core-imports.ts [--root <dir>] [--json]
 * Exit codes: 0 clean / 1 violations found / 2 usage or input error.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_CORE_DIR = path.resolve(HERE, '../src/core');
export const GATE_SCHEMA = 'kaiwu.core-import-gate/1';

const NODE_BUILTINS = new Set([
  'assert', 'async_hooks', 'buffer', 'child_process', 'cluster', 'console', 'crypto', 'dgram',
  'diagnostics_channel', 'dns', 'domain', 'events', 'fs', 'http', 'http2', 'https', 'inspector',
  'module', 'net', 'os', 'path', 'perf_hooks', 'process', 'punycode', 'querystring', 'readline',
  'repl', 'sqlite', 'stream', 'string_decoder', 'sys', 'timers', 'tls', 'trace_events', 'tty',
  'url', 'util', 'v8', 'vm', 'wasi', 'worker_threads', 'zlib',
]);

export type ForbiddenImportKind = 'static' | 'dynamic' | 'require';

export interface ForbiddenImport {
  readonly file: string;
  readonly line: number;
  readonly specifier: string;
  readonly kind: ForbiddenImportKind;
}

export interface GateReport {
  readonly schema: typeof GATE_SCHEMA;
  readonly ok: boolean;
  readonly root: string;
  readonly scannedFiles: number;
  readonly violations: readonly ForbiddenImport[];
}

function lineAt(source: string, index: number): number {
  let line = 1;
  for (let cursor = 0; cursor < index; cursor += 1) {
    if (source.charCodeAt(cursor) === 10) line += 1;
  }
  return line;
}

export function isForbiddenSpecifier(specifier: string): boolean {
  if (specifier.startsWith('node:')) return true;
  const base = specifier.split('/')[0] ?? '';
  return NODE_BUILTINS.has(specifier) || NODE_BUILTINS.has(base);
}

const STATIC_PATTERN = /(?:^|\n)[ \t]*(?:import|export)\s+(?:type\s+)?(?:[^'"\n]*?\s+from\s+)?['"]([^'"]+)['"]/g;
const DYNAMIC_PATTERN = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const REQUIRE_PATTERN = /\brequire(?:\.resolve)?\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

/** Pure scan of one source string; returns every forbidden import with 1-based line numbers. */
export function scanSourceForForbiddenImports(source: string, file: string): ForbiddenImport[] {
  const violations: ForbiddenImport[] = [];
  const patterns: ReadonlyArray<readonly [ForbiddenImportKind, RegExp]> = [
    ['static', STATIC_PATTERN],
    ['dynamic', DYNAMIC_PATTERN],
    ['require', REQUIRE_PATTERN],
  ];
  for (const [kind, pattern] of patterns) {
    pattern.lastIndex = 0;
    for (let match = pattern.exec(source); match !== null; match = pattern.exec(source)) {
      const specifier = match[1] as string;
      if (!isForbiddenSpecifier(specifier)) continue;
      const offset = match.index + match[0].indexOf(specifier);
      violations.push({ file, line: lineAt(source, offset), specifier, kind });
    }
  }
  return violations.sort((a, b) => a.line - b.line || a.specifier.localeCompare(b.specifier) || a.kind.localeCompare(b.kind));
}

function collectTypeScriptFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...collectTypeScriptFiles(absolute));
    else if (entry.isFile() && entry.name.endsWith('.ts')) files.push(absolute);
  }
  return files;
}

/** Scan every TypeScript file under a core directory (recursive, deterministic order). */
export function scanCoreDirectory(root: string): GateReport {
  const absoluteRoot = path.resolve(root);
  let stat: fs.Stats;
  try {
    stat = fs.statSync(absoluteRoot);
  } catch {
    throw new Error('扫描根目录不存在：' + absoluteRoot);
  }
  if (!stat.isDirectory()) throw new Error('扫描根不是目录：' + absoluteRoot);
  const files = collectTypeScriptFiles(absoluteRoot);
  const violations: ForbiddenImport[] = [];
  for (const file of files) {
    const relative = path.relative(absoluteRoot, file).split(path.sep).join('/');
    violations.push(...scanSourceForForbiddenImports(fs.readFileSync(file, 'utf8'), relative));
  }
  return {
    schema: GATE_SCHEMA,
    ok: violations.length === 0,
    root: absoluteRoot,
    scannedFiles: files.length,
    violations,
  };
}

function usage(): string {
  return [
    'project-model core 导入门禁：core 子路径禁止 node:* 与 Node 内置模块导入',
    '',
    '用法：node platform/public/contracts/project-model/scripts/check-core-imports.ts [options]',
    '',
    '  --root <dir>   扫描目录（默认 src/core）',
    '  --json         输出机器可读 JSON',
    '  --help, -h     显示本帮助',
    '',
    '退出码：0 通过 / 1 存在违规 / 2 参数或输入错误。',
  ].join('\n');
}

function main(argv: readonly string[]): number {
  let root = DEFAULT_CORE_DIR;
  let json = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] as string;
    if (arg === '--help' || arg === '-h') {
      console.log(usage());
      return 0;
    }
    if (arg === '--json') {
      json = true;
    } else if (arg === '--root') {
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) {
        console.error('--root 缺少目录值\n\n' + usage());
        return 2;
      }
      root = path.resolve(value);
      index += 1;
    } else if (arg.startsWith('--root=')) {
      const value = arg.slice('--root='.length);
      if (!value) {
        console.error('--root 缺少目录值\n\n' + usage());
        return 2;
      }
      root = path.resolve(value);
    } else {
      console.error('未知参数：' + arg + '\n\n' + usage());
      return 2;
    }
  }

  let report: GateReport;
  try {
    report = scanCoreDirectory(root);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (json) console.log(JSON.stringify({ schema: GATE_SCHEMA, ok: false, root, scannedFiles: 0, violations: [], error: { code: 'SCAN_ROOT_INVALID', message } }, null, 2));
    else console.error('[core-imports] 错误：' + message);
    return 2;
  }

  if (json) {
    console.log(JSON.stringify(report, null, 2));
  } else if (report.ok) {
    console.log(`[core-imports] 通过：${report.scannedFiles} 个 core 文件，0 个 node:* / Node 内置导入`);
  } else {
    console.error(`[core-imports] 失败：${report.scannedFiles} 个 core 文件，发现 ${report.violations.length} 个违规导入`);
    for (const violation of report.violations) {
      console.error(`  - ${violation.file}:${violation.line} [${violation.kind}] ${violation.specifier}`);
    }
  }
  return report.ok ? 0 : 1;
}

const invokedDirectly = process.argv[1] !== undefined
  && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  process.exitCode = main(process.argv.slice(2));
}
