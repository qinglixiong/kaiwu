#!/usr/bin/env node
/**
 * 文档检查：校验入口文档、Markdown 相对链接、现行文档内联仓库路径与 ADR 索引覆盖。
 * - 核心入口文档存在，根 README 链接到架构与治理索引，CLAUDE.md 只转发 AGENTS.md；
 * - 全仓 Markdown（跳过生成目录与依赖目录，只检查 Git 跟踪或未忽略的文件）的相对链接均可解析；
 * - 现行文档反引号里的仓库相对路径必须存在（历史记录、第三方 pstack 与本机配置除外）；
 * - 每个 ADR 文件都在 decisions/README.md 索引中有一条链接（accepted ADR 不改写，索引由本检查防漏登）。
 * 不限制新增文档，不做文件白名单、ADR 编号或主题权威登记表校验。
 *
 * 用法：npm run check:docs 或 node platform/tools/check-docs.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(here, '../..');

const REQUIRED = [
  'README.md',
  'AGENTS.md',
  'CLAUDE.md',
  'CHANGELOG.md',
  'platform/governance/README.md',
  'platform/governance/architecture/架构与治理索引.md',
  'platform/governance/architecture/仓库目录与模块职责.md',
  'platform/governance/architecture/Kaiwu目标架构.md',
  'platform/governance/standards/implementation-rules.md',
  'platform/governance/standards/发布与版本策略.md',
  'platform/governance/standards/文档规范.md',
  'docs/README.md',
];
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'output', 'coverage', '历史归档', 'generated', '.local', '.workbuddy', '.workbuddy-ai']);
const INLINE_PATH_PREFIXES = ['platform/', 'docs/', 'templates/', 'tooling/', '.claude/', '.github/'];
const INLINE_PATH_SKIP_FILES = new Set(['CHANGELOG.md']);
const INLINE_PATH_SKIP_PREFIXES = ['platform/governance/decisions/adr/', 'platform/method/pstack/'];
const LOCAL_ONLY_PATHS = new Set(['tooling/workspace/workspace.config.json']);
const ADR_DIR = 'platform/governance/decisions/adr';
const ADR_INDEX = 'platform/governance/decisions/README.md';

export interface DocCheckResult {
  errors: string[];
  files: number;
  checked: number;
  inlineChecked: number;
}

function collectMarkdown(repoRoot: string): string[] {
  const listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '*.md'], { cwd: repoRoot, encoding: 'utf8' });
  return listed
    .split('\0')
    .filter(Boolean)
    .filter((rel) => !rel.split('/').some((part) => SKIP_DIRS.has(part)))
    .map((rel) => path.join(repoRoot, rel))
    .filter((file) => fs.existsSync(file));
}

function inlineRepoPath(raw: string): string | null {
  const token = raw.trim();
  if (!token || !INLINE_PATH_PREFIXES.some((prefix) => token.startsWith(prefix))) return null;
  if (/[\s*?<>{}[\]$|"'`]/.test(token) || token.includes('...')) return null;
  const candidate = token.split('#')[0]!.replace(/:\d+(?::\d+)?$/, '').replace(/\/+$/, '');
  if (!candidate || LOCAL_ONLY_PATHS.has(candidate)) return null;
  return candidate;
}

function safeDecodeUri(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function maskFencedCode(text: string): { masked: string; isCodeLine: boolean[] } {
  const lines = text.split('\n');
  const isCodeLine: boolean[] = [];
  let fenceChar = '';
  let fenceLen = 0;
  const maskedLines = lines.map((line) => {
    if (fenceChar === '') {
      const open = /^\s*(`{3,}|~{3,})/.exec(line);
      if (open) {
        fenceChar = open[1]![0]!;
        fenceLen = open[1]!.length;
        isCodeLine.push(false);
        return line.replace(/[^\r]/g, ' ');
      }
      isCodeLine.push(true);
      return line;
    }
    const close = /^\s*(`{3,}|~{3,})[ \t\r]*$/.exec(line);
    if (close && close[1]![0] === fenceChar && close[1]!.length >= fenceLen) {
      fenceChar = '';
      fenceLen = 0;
    }
    isCodeLine.push(false);
    return line.replace(/[^\r]/g, ' ');
  });
  return { masked: maskedLines.join('\n'), isCodeLine };
}

function isEscaped(text: string, pos: number): boolean {
  let backslashes = 0;
  for (let k = pos - 1; k >= 0 && text[k] === '\\'; k--) backslashes++;
  return backslashes % 2 === 1;
}

function extractLinkDestinations(text: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '[' || isEscaped(text, i)) continue;
    let bracketDepth = 1;
    let close = -1;
    for (let j = i + 1; j < text.length; j++) {
      if (isEscaped(text, j)) continue;
      if (text[j] === '[') bracketDepth++;
      else if (text[j] === ']') {
        bracketDepth--;
        if (bracketDepth === 0) { close = j; break; }
      }
    }
    if (close < 0 || text[close + 1] !== '(') continue;

    const start = close + 2;
    let parenDepth = 1;
    let end = -1;
    let inAngle = false;
    for (let k = start; k < text.length; k++) {
      if (isEscaped(text, k)) continue;
      const ch = text[k]!;
      if (inAngle) {
        if (ch === '>') inAngle = false;
        continue;
      }
      if (ch === '<' && text.slice(start, k).trim() === '') { inAngle = true; continue; }
      if (ch === '(') parenDepth++;
      else if (ch === ')') {
        parenDepth--;
        if (parenDepth === 0) { end = k; break; }
      }
    }
    if (end < 0) continue;

    const inner = text.slice(start, end).trim();
    if (!inner) continue;
    if (inner.startsWith('<')) {
      const gt = inner.indexOf('>');
      out.push(gt >= 0 ? inner.slice(1, gt) : inner.slice(1));
    } else {
      const m = /^\S+/.exec(inner);
      if (m) out.push(m[0]);
    }
  }
  return out;
}

export function checkDocs(repoRoot: string = REPO_ROOT): DocCheckResult {
  const errors: string[] = [];

  for (const rel of REQUIRED) {
    if (!fs.existsSync(path.join(repoRoot, rel))) errors.push(`缺少入口文档：${rel}`);
  }

  const readme = fs.existsSync(path.join(repoRoot, 'README.md')) ? fs.readFileSync(path.join(repoRoot, 'README.md'), 'utf8') : '';
  if (readme && !/架构与治理索引/.test(readme)) errors.push('根 README.md 未链接唯一架构与治理索引');

  const claude = fs.existsSync(path.join(repoRoot, 'CLAUDE.md')) ? fs.readFileSync(path.join(repoRoot, 'CLAUDE.md'), 'utf8') : '';
  if (claude && !/@AGENTS\.md/.test(claude)) errors.push('CLAUDE.md 必须转发 @AGENTS.md，不复制规则正文');

  const adrDir = path.join(repoRoot, ADR_DIR);
  const adrIndex = path.join(repoRoot, ADR_INDEX);
  if (fs.existsSync(adrDir) && fs.existsSync(adrIndex)) {
    const linked = new Set<string>();
    const indexText = fs.readFileSync(adrIndex, 'utf8');
    for (const match of indexText.matchAll(/\]\(\.\/adr\/([^)#]+)(?:#[^)]+)?\)/g)) {
      linked.add(safeDecodeUri(match[1]!));
    }
    for (const file of fs.readdirSync(adrDir).filter((name) => name.endsWith('.md')).sort()) {
      if (!linked.has(file)) errors.push(`ADR 索引漏收：${ADR_INDEX} 未链接 ./adr/${file}（在索引表补一条链接）`);
    }
  }

  const files = collectMarkdown(repoRoot).sort();
  const inlineCodeRe = /`([^`\n]+)`/g;
  let checked = 0;
  let inlineChecked = 0;
  for (const file of files) {
    const rel = path.relative(repoRoot, file);
    const text = fs.readFileSync(file, 'utf8');
    const checkInlinePaths = !INLINE_PATH_SKIP_FILES.has(rel) && !INLINE_PATH_SKIP_PREFIXES.some((prefix) => rel.startsWith(prefix));
    const { masked, isCodeLine } = maskFencedCode(text);

    for (const dest of extractLinkDestinations(masked)) {
      const raw = dest.trim();
      if (!raw || raw.startsWith('#') || /^(https?:|mailto:)/.test(raw)) continue;
      const target = safeDecodeUri(raw.split('#')[0] ?? '');
      if (!target) continue;
      checked++;
      const resolved = path.resolve(path.dirname(file), target);
      if (!fs.existsSync(resolved)) {
        errors.push(`断链：${rel} → ${raw}`);
      }
    }

    if (!checkInlinePaths) continue;
    const lines = text.split(/\r?\n/);
    for (let idx = 0; idx < lines.length; idx++) {
      if (!isCodeLine[idx]) continue;
      const line = lines[idx]!;
      for (const match of line.matchAll(inlineCodeRe)) {
        const candidate = inlineRepoPath(match[1] ?? '');
        if (!candidate) continue;
        inlineChecked++;
        if (!fs.existsSync(path.join(repoRoot, candidate))) {
          errors.push(`内联路径不存在：${rel}:${idx + 1} → ${candidate}（改为仓库内真实路径；历史记录不写进现行文档，由 Git 追溯）`);
        }
      }
    }
  }

  return { errors, files: files.length, checked, inlineChecked };
}

function main(): void {
  const result = checkDocs();
  if (result.errors.length) {
    console.error(`文档入口与链接检查失败（${result.errors.length} 项）：`);
    for (const error of result.errors) console.error(` - ${error}`);
    process.exit(1);
  }
  console.log(`文档入口与链接一致：${result.files} 份文档 / ${result.checked} 条相对链接 / ${result.inlineChecked} 条内联路径`);
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
