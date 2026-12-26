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
let outputPath: string | null = null;
for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === undefined) continue;
  if (arg === '--out') {
    outputPath = args[i + 1] ?? null;
    if (!outputPath || outputPath.startsWith('--')) throw new Error('--out 缺少路径');
    i += 1;
  } else if (arg === '--help' || arg === '-h') {
    console.log('node platform/tools/audit-source-inventory.ts [--out <json-path>]');
    process.exit(0);
  } else {
    throw new Error('未知参数：' + arg);
  }
}

const excluded = /(^|\/)(archive|node_modules|dist|coverage|\.git|\.cache|\.data)(\/|$)/;
const sourceExt = new Set(['.mjs', '.ts', '.tsx', '.js', '.jsx', '.mts', '.cts']);
const allTracked: string[] = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
const tracked = allTracked.filter((file) => !excluded.test(file) && sourceExt.has(path.extname(file)));

function classify(file: string, _extension: string): string {
  const normalized = file.replaceAll('\\', '/');
  const base = path.basename(file).toLowerCase();
  const parts = normalized.split('/');
  if (parts.includes('generated') || parts.includes('dist') || base.includes('.generated.')) return 'generated-output';
  if (parts.includes('tests') || parts.includes('test-suites') || parts.includes('fixtures')) return 'test-or-fixture';
  if (parts.includes('governance') || parts.includes('quality') || parts.includes('delivery') || parts.includes('tools') || parts.includes('templates')) return 'tooling-governance-or-template';
  if (parts[0] === 'projects' || parts[0] === 'examples') return 'reference-project';
  if (/^(build|check|test|server|cli|start|index|main|dev|config)\./.test(base)) return 'thin-entrypoint-candidate';
  if (parts[0] === 'platform') return 'maintained-platform-logic-review';
  return 'manual-classification';
}

function mjsDisposition(file: string): string {
  const role = classify(file, '.mjs');
  if (role === 'generated-output') return 'generated-output';
  if (role === 'test-or-fixture') return 'test-or-fixture';
  if (role === 'tooling-governance-or-template') return 'likely-tooling-exception';
  if (role === 'reference-project') return 'reference-project-review';
  if (role === 'thin-entrypoint-candidate') return 'thin-runtime-or-tool-entrypoint';
  if (role === 'maintained-platform-logic-review') return 'core-mjs-needs-responsibility-review';
  return 'needs-manual-classification';
}

function stripComments(text: string): string {
  let out = '';
  let quote: string | null = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === undefined) continue;
    if (quote) {
      out += ch;
      if (ch === '\\') { out += text[i + 1] ?? ''; i += 1; }
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === String.fromCharCode(96)) { quote = ch; out += ch; continue; }
    if (ch === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i += 1; continue; }
    if (ch === '/' && text[i + 1] === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i += 1;
      i += 1;
      continue;
    }
    out += ch;
  }
  return out;
}

function stripTemplateLiterals(code: string): string {
  let out = '';
  let quote: string | null = null;
  const backtick = String.fromCharCode(96);
  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i];
    if (ch === undefined) continue;
    if (quote) {
      out += ch;
      if (ch === '\\') { out += code[i + 1] ?? ''; i += 1; }
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') { quote = ch; out += ch; continue; }
    if (ch === backtick) {
      i += 1;
      while (i < code.length) {
        if (code[i] === '\\') { i += 2; continue; }
        if (code[i] === backtick) break;
        i += 1;
      }
      out += '``';
      continue;
    }
    out += ch;
  }
  return out;
}
function importSpecifiers(source: string): string[] {
  const specs = new Set<string>();
  const code = stripTemplateLiterals(stripComments(source));
  const patterns = [
    /\b(?:import|export)\s+(?:[^'";]*?\s+from\s*)?['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const pattern of patterns) for (const match of code.matchAll(pattern)) {
    const spec = match[1];
    if (spec !== undefined) specs.add(spec);
  }
  return [...specs].sort();
}

const trackedSet = new Set(allTracked.map((file) => file.replaceAll('\\', '/')));
const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')) as {
  imports?: Record<string, unknown>;
};
const importMap: Record<string, unknown> = packageJson.imports ?? {};

function aliasTarget(specifier: string): string | null {
  const direct = importMap[specifier];
  if (typeof direct === 'string') return direct;
  for (const [pattern, target] of Object.entries(importMap)) {
    if (!pattern.includes('*')) continue;
    const [prefix, suffix] = pattern.split('*');
    if (prefix === undefined || suffix === undefined) continue;
    if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) continue;
    const middle = specifier.slice(prefix.length, specifier.length - suffix.length);
    if (typeof target === 'string') return target.replace('*', middle);
    if (target && typeof target === 'object') {
      const targetRecord = target as Record<string, unknown>;
      const selected = targetRecord.default ?? Object.values(targetRecord).find((value) => typeof value === 'string');
      if (typeof selected === 'string') return selected.replace('*', middle);
    }
  }
  return null;
}

interface ResolveResult {
  target: string | null;
  external?: boolean;
  unresolvedAlias?: boolean;
  unresolvedRelative?: boolean;
}

function resolveInternal(importer: string, specifier: string): ResolveResult {
  let base: string;
  if (specifier.startsWith('.')) {
    base = path.posix.normalize(path.posix.join(path.posix.dirname(importer), specifier));
  } else if (specifier.startsWith('#')) {
    const mapped = aliasTarget(specifier);
    if (!mapped) return { target: null, unresolvedAlias: true };
    base = path.posix.normalize(mapped.replace(/^\.\//, ''));
  } else {
    return { target: null, external: true };
  }
  const candidates = [base];
  if (!path.posix.extname(base)) {
    candidates.push(base + '.mjs', base + '.js', base + '.ts', base + '.tsx', base + '.json', base + '.d.ts');
    candidates.push(base + '/index.mjs', base + '/index.js', base + '/index.ts');
  }
  const target = candidates.find((candidate) => trackedSet.has(candidate));
  return { target: target ?? null, unresolvedRelative: !target && specifier.startsWith('.') };
}

const byExtension: Record<string, number> = {};
const byTopLevel: Record<string, { files: number; lines: number; mjs: number; ts: number }> = {};
const byRole: Record<string, { files: number; lines: number }> = {};

interface ResolvedImport {
  specifier: string;
  target: string;
}

interface InventoryFile {
  path: string;
  extension: string;
  lines: number;
  nonBlankLines: number;
  bytes: number;
  role: string;
  mjsDisposition: string | null;
  imports: string[];
  resolvedImports: ResolvedImport[];
  inDegree: number;
  outDegree: number;
}

interface Edge {
  key: string;
  from: string;
  to: string;
  specifier: string;
}

interface SpecifierRef {
  file: string;
  specifier: string;
}

const files: InventoryFile[] = [];
const edges: Edge[] = [];
const edgeKeys = new Set<string>();
const unresolvedAliases: SpecifierRef[] = [];
const unresolvedRelativeImports: SpecifierRef[] = [];
const dynamicOrPlaceholderImports: SpecifierRef[] = [];
const inDegree = new Map<string, number>();
const outDegree = new Map<string, number>();
for (const file of tracked.sort()) {
  const extension = path.extname(file);
  const source = await readFile(path.join(root, file), 'utf8');
  const lines = source.split(/\r?\n/);
  const nonBlankLines = lines.filter((line) => line.trim()).length;
  const role = classify(file, extension);
  byExtension[extension] = (byExtension[extension] ?? 0) + 1;
  const roleEntry = byRole[role] ?? { files: 0, lines: 0 };
  roleEntry.files += 1;
  roleEntry.lines += lines.length;
  byRole[role] = roleEntry;
  const top = file.split('/').slice(0, 2).join('/');
  const topEntry = byTopLevel[top] ?? { files: 0, lines: 0, mjs: 0, ts: 0 };
  topEntry.files += 1;
  topEntry.lines += lines.length;
  if (extension === '.mjs') topEntry.mjs += 1;
  if (extension === '.ts' || extension === '.tsx') topEntry.ts += 1;
  byTopLevel[top] = topEntry;
  const imports = importSpecifiers(source);
  const resolvedImports: ResolvedImport[] = [];
  for (const specifier of imports) {
    const resolved = resolveInternal(file, specifier);
    if (specifier.includes('${') || specifier.includes('<') || specifier.includes('&lt;') || specifier.includes('你的') || specifier.includes('...')) {
      dynamicOrPlaceholderImports.push({ file, specifier });
    } else if (resolved.target) {
      const edgeKey = file + ' -> ' + resolved.target;
      if (!edgeKeys.has(edgeKey)) { edgeKeys.add(edgeKey); edges.push({ key: edgeKey, from: file, to: resolved.target, specifier }); }
      resolvedImports.push({ specifier, target: resolved.target });
      outDegree.set(file, (outDegree.get(file) ?? 0) + 1);
      inDegree.set(resolved.target, (inDegree.get(resolved.target) ?? 0) + 1);
    } else if (resolved.unresolvedAlias && !['reference-project', 'test-or-fixture', 'generated-output'].includes(role)) {
      unresolvedAliases.push({ file, specifier });
    } else if (resolved.unresolvedRelative && !['reference-project', 'test-or-fixture', 'generated-output'].includes(role)) {
      unresolvedRelativeImports.push({ file, specifier });
    }
  }
  files.push({
    path: file,
    extension,
    lines: lines.length,
    nonBlankLines,
    bytes: Buffer.byteLength(source),
    role,
    mjsDisposition: extension === '.mjs' ? mjsDisposition(file) : null,
    imports,
    resolvedImports,
    inDegree: inDegree.get(file) ?? 0,
    outDegree: outDegree.get(file) ?? 0,
  });
}
for (const item of files) {
  item.inDegree = inDegree.get(item.path) ?? 0;
  item.outDegree = outDegree.get(item.path) ?? 0;
}

const graphStats = {
  resolvedInternalEdges: edges.length,
  unresolvedAliases: unresolvedAliases.length,
  unresolvedRelativeImports: unresolvedRelativeImports.length,
  dynamicOrPlaceholderImports: dynamicOrPlaceholderImports.length,
  highFanIn: [...inDegree.entries()].map(([file, degree]) => ({ path: file, inDegree: degree, lines: files.find((item) => item.path === file)?.lines ?? 0 })).sort((a, b) => b.inDegree - a.inDegree).slice(0, 100),
  unresolvedAliasExamples: unresolvedAliases.slice(0, 100),
  unresolvedRelativeExamples: unresolvedRelativeImports.slice(0, 100),
  dynamicOrPlaceholderExamples: dynamicOrPlaceholderImports.slice(0, 100),
};
const coreMjsCandidates = files.filter((file) => file.extension === '.mjs' && file.mjsDisposition === 'core-mjs-needs-responsibility-review')
  .map((file) => ({ path: file.path, lines: file.lines, inDegree: inDegree.get(file.path) ?? 0, outDegree: outDegree.get(file.path) ?? 0 }))
  .sort((a, b) => b.inDegree - a.inDegree || b.lines - a.lines);

const textExt = new Set(['.md', '.mdx', '.json', '.yaml', '.yml', '.mjs', '.js', '.ts', '.tsx', '.jsx', '.css', '.html', '.sh', '.toml', '.txt']);
const legacyPatterns: Array<{ id: string; regex: RegExp }> = [
  { id: 'old-layer-standard-path', regex: /分层标准\.md/ },
  { id: 'legacy-15-system-taxonomy', regex: /15[- ]System|15 个系统|15 System/i },
  { id: 'legacy-83-layer-taxonomy', regex: /83[- ]Layer|83 个层|83 Layer/i },
  { id: 'mjs-only-policy', regex: /MJS-only|统一 MJS 栈|MJS 唯一|MJS-only implementation/i },
  { id: 'old-layer-import-alias', regex: /#(?:A|B|C|D|E|F|G|H|I|J)\d{2}(?:\/|['"\s])/ },
];
interface LegacyReference {
  path: string;
  line: number;
  pattern: string;
}
const legacyReferenceAudit: { counts: Record<string, number>; references: LegacyReference[] } = { counts: {}, references: [] };
for (const file of allTracked.filter((item) => !excluded.test(item) && textExt.has(path.extname(item))).sort()) {
  const source = await readFile(path.join(root, file), 'utf8');
  const lines = source.split(/\r?\n/);
  for (const pattern of legacyPatterns) {
    for (let line = 0; line < lines.length; line += 1) {
      const lineText = lines[line];
      if (lineText === undefined || !pattern.regex.test(lineText)) continue;
      legacyReferenceAudit.counts[pattern.id] = (legacyReferenceAudit.counts[pattern.id] ?? 0) + 1;
      if (legacyReferenceAudit.references.length < 2000) {
        legacyReferenceAudit.references.push({ path: file, line: line + 1, pattern: pattern.id });
      }
      pattern.regex.lastIndex = 0;
    }
  }
}

const report = {
  schema: 'kaiwu.source-inventory/4',
  commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  generatedAt: new Date().toISOString(),
  scope: 'active tracked source files only; archive excluded; no source text or secret values emitted; import graph is static and heuristic',
  excludedArchiveSourceFiles: allTracked.filter((file) => file.startsWith('archive/') && sourceExt.has(path.extname(file))).length,
  totals: {
    files: files.length,
    lines: files.reduce((sum, file) => sum + file.lines, 0),
    nonBlankLines: files.reduce((sum, file) => sum + file.nonBlankLines, 0),
    bytes: files.reduce((sum, file) => sum + file.bytes, 0),
  },
  byExtension,
  byRole,
  byTopLevel,
  graphStats,
  coreMjsCandidates,
  legacyReferenceAudit,
  files,
};
const json = JSON.stringify(report, null, 2) + '\n';
if (outputPath) {
  await writeFile(path.resolve(root, outputPath), json, { flag: 'w' });
  console.log('[source-inventory] ' + files.length + ' files, ' + report.totals.lines + ' lines -> ' + path.resolve(root, outputPath));
} else {
  process.stdout.write(json);
}
