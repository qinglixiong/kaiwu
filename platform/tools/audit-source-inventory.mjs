#!/usr/bin/env node
/**
 * Read-only source inventory for TypeScript/MJS migration planning.
 * Reports paths, sizes, line counts, import specifiers, and heuristic roles.
 * It never reads or emits source contents.
 */
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const args = process.argv.slice(2);
let outputPath = null;
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--out') {
    outputPath = args[i + 1];
    if (!outputPath || outputPath.startsWith('--')) throw new Error('--out 缺少路径');
    i += 1;
  } else if (args[i] === '--help' || args[i] === '-h') {
    console.log('node platform/tools/audit-source-inventory.mjs [--out <json-path>]');
    process.exit(0);
  } else {
    throw new Error('未知参数：' + args[i]);
  }
}

const excluded = /(^|\/)(node_modules|dist|coverage|\.git|\.cache|\.data)(\/|$)/;
const sourceExt = new Set(['.mjs', '.ts', '.tsx', '.js', '.jsx', '.mts', '.cts']);
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
  .split('\0')
  .filter(Boolean)
  .filter((file) => !excluded.test(file) && sourceExt.has(path.extname(file)));

function classify(file, extension) {
  const normalized = file.replaceAll('\\', '/');
  const base = path.basename(file).toLowerCase();
  if (normalized.startsWith('projects/')) return 'reference-project';
  if (normalized.includes('/tests/') || normalized.startsWith('tests/')) return 'test';
  if (normalized.includes('/governance/') || normalized.startsWith('governance/')) return 'governance';
  if (normalized.includes('/templates/') || normalized.includes('/generators/') || normalized.includes('/quality/') || normalized.includes('/delivery/') || normalized.includes('/tools/')) return 'tooling-or-generator';
  if (/^(build|check|test|server|cli|start|index|main|dev|config)\./.test(base)) return 'thin-entrypoint-candidate';
  if (normalized.startsWith('platform/')) return 'platform-application-candidate';
  return 'other';
}

function mjsDisposition(file) {
  const normalized = file.replaceAll('\\', '/');
  const base = path.basename(file).toLowerCase();
  if (normalized.startsWith('projects/')) return 'reference-project-review';
  if (normalized.includes('/tests/') || normalized.includes('/templates/') || normalized.includes('/generators/') || normalized.includes('/quality/') || normalized.includes('/delivery/') || normalized.includes('/tools/') || normalized.includes('/governance/')) return 'likely-tooling-exception';
  if (/^(build|check|test|server|cli|start|index|main|dev|config)\.mjs$/.test(base)) return 'thin-runtime-or-tool-entrypoint';
  if (normalized.startsWith('platform/')) return 'core-mjs-needs-responsibility-review';
  return 'needs-manual-classification';
}

function importSpecifiers(source) {
  const specs = new Set();
  const patterns = [
    /\b(?:import|export)\s+(?:[^'";]*?\s+from\s*)?['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const pattern of patterns) for (const match of source.matchAll(pattern)) specs.add(match[1]);
  return [...specs].sort();
}

const byExtension = {};
const byTopLevel = {};
const files = [];
for (const file of tracked.sort()) {
  const extension = path.extname(file);
  const source = await readFile(path.join(root, file), 'utf8');
  const lines = source.split(/\r?\n/);
  const nonBlankLines = lines.filter((line) => line.trim()).length;
  const role = classify(file, extension);
  byExtension[extension] = (byExtension[extension] ?? 0) + 1;
  const top = file.split('/').slice(0, 2).join('/');
  byTopLevel[top] ??= { files: 0, lines: 0, mjs: 0, ts: 0 };
  byTopLevel[top].files += 1;
  byTopLevel[top].lines += lines.length;
  if (extension === '.mjs') byTopLevel[top].mjs += 1;
  if (extension === '.ts' || extension === '.tsx') byTopLevel[top].ts += 1;
  files.push({
    path: file,
    extension,
    lines: lines.length,
    nonBlankLines,
    bytes: Buffer.byteLength(source),
    role,
    mjsDisposition: extension === '.mjs' ? mjsDisposition(file) : null,
    imports: importSpecifiers(source),
  });
}

const report = {
  schema: 'kaiwu.source-inventory/1',
  commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  generatedAt: new Date().toISOString(),
  scope: 'tracked source files only; no source text or secret values emitted',
  totals: {
    files: files.length,
    lines: files.reduce((sum, file) => sum + file.lines, 0),
    nonBlankLines: files.reduce((sum, file) => sum + file.nonBlankLines, 0),
    bytes: files.reduce((sum, file) => sum + file.bytes, 0),
  },
  byExtension,
  byTopLevel,
  files,
};
const json = JSON.stringify(report, null, 2) + '\n';
if (outputPath) {
  await writeFile(path.resolve(root, outputPath), json, { flag: 'w' });
  console.log('[source-inventory] ' + files.length + ' files, ' + report.totals.lines + ' lines -> ' + path.resolve(root, outputPath));
} else {
  process.stdout.write(json);
}
