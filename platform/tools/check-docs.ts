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
const FOUNDATION_REL = 'platform/governance/architecture/platform-foundation';
const FOUNDATION_LAYERS = [
  '01-slot-capability', '02-shell', '03-layout', '04-theme-tokens', '05-components', '06-interaction', '07-responsive-accessibility',
];
const FOUNDATION_LAYER_FILES = ['README.md', 'TARGET.md', 'ARCHITECTURE.md', 'CONTRACTS.md', 'IMPLEMENTATION.md', 'ACCEPTANCE.md'];
const FOUNDATION_LINE_LIMITS: Record<string, number> = { 'README.md': 40, 'TARGET.md': 40, 'ARCHITECTURE.md': 120 };
const FOUNDATION_DEFAULT_LIMIT = 80;
const MATURITY_WORDS = ['research', 'in-progress', 'production-ready'];
const MATURITY_RANK: Record<string, number> = { research: 0, 'in-progress': 1, 'production-ready': 2 };
const REGISTRY_REL = 'platform/governance/standards/资产版本清单.json';
const LAYER_MAP_REL = FOUNDATION_REL + '/frontend-assets/layer-map.json';
const DUPLICATE_MIN_LENGTH = 40;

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

interface RegistryEntry { asset: string; version?: string; semver?: string; maturity?: string }
interface LayerMapLayer { id: string; assets?: string[]; derivesFrom?: string[]; status?: string }
interface LayerMapFile { layers?: LayerMapLayer[] }

const readJsonOrNull = <T>(file: string): T | null => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
};

const statusWordOf = (text: string): string | null => {
  const match = /^>\s*状态：([^\s·|（(]+)/m.exec(text);
  return match ? match[1]! : null;
};

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 平台基础建设文档树：文件齐全、行数上限、状态派生一致、数据不进散文、验收可判、正文不重复。 */
function checkFoundationTree(repoRoot: string): string[] {
  const errors: string[] = [];
  const root = path.join(repoRoot, FOUNDATION_REL);
  if (!fs.existsSync(root)) return errors;

  const registry = readJsonOrNull<{ entries?: RegistryEntry[] }>(path.join(repoRoot, REGISTRY_REL));
  const layerMap = readJsonOrNull<LayerMapFile>(path.join(repoRoot, LAYER_MAP_REL));
  if (!layerMap?.layers?.length) return [`${LAYER_MAP_REL} 缺失或没有 layers，无法派生层状态`];

  const maturityOf = new Map<string, string>();
  for (const entry of registry?.entries ?? []) {
    if (entry.asset) maturityOf.set(entry.asset, entry.maturity ?? '');
  }

  const derived = new Map<string, string>();
  for (const layer of layerMap.layers) {
    const refs = [...(layer.assets ?? []), ...(layer.derivesFrom ?? [])];
    const ranks: number[] = [];
    for (const asset of refs) {
      const maturity = maturityOf.get(asset);
      if (!maturity) {
        errors.push(`layer-map 引用了登记表里没有的资产：${layer.id} → ${asset}（先登记或移入 unregistered）`);
        continue;
      }
      const rank = MATURITY_RANK[maturity];
      if (rank === undefined) errors.push(`登记表 maturity 取值非法：${asset} = ${maturity}`);
      else if (rank >= 1) ranks.push(rank);
    }
    if (ranks.length) {
      const weakest = Math.min(...ranks);
      derived.set(layer.id, MATURITY_WORDS.find((word) => MATURITY_RANK[word] === weakest) ?? '');
    } else if (layer.status && MATURITY_RANK[layer.status] !== undefined) {
      derived.set(layer.id, layer.status);
    } else {
      errors.push(`layer-map 无法派生 ${layer.id} 的状态：没有 maturity ≥ in-progress 的承载资产，也未写 status`);
    }
  }

  const expectStatus = (rel: string, expected: string, label: string): void => {
    const file = path.join(repoRoot, rel);
    if (!fs.existsSync(file)) return;
    const word = statusWordOf(fs.readFileSync(file, 'utf8'));
    if (!word) {
      errors.push(`${rel} 缺少状态行：第二行必须是「> 状态：${expected}」（${label}状态由 ${LAYER_MAP_REL} + 登记表现算）`);
      return;
    }
    if (!MATURITY_WORDS.includes(word)) errors.push(`${rel} 状态词非法：${word}（只能是 ${MATURITY_WORDS.join(' / ')}）`);
    else if (word !== expected) errors.push(`${rel} 状态与登记表不一致：写了 ${word}，按登记表现算应为 ${expected}（人改不算）`);
  };

  for (const layerId of FOUNDATION_LAYERS) {
    const dirRel = `${FOUNDATION_REL}/frontend-assets/${layerId}`;
    const dir = path.join(repoRoot, dirRel);
    if (!fs.existsSync(dir)) {
      errors.push(`缺少层目录：${dirRel}`);
      continue;
    }
    for (const name of FOUNDATION_LAYER_FILES) {
      const file = path.join(dir, name);
      if (!fs.existsSync(file)) {
        errors.push(`缺少层文档：${dirRel}/${name}`);
        continue;
      }
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      const limit = FOUNDATION_LINE_LIMITS[name] ?? FOUNDATION_DEFAULT_LIMIT;
      const used = lines[lines.length - 1] === '' ? lines.length - 1 : lines.length;
      if (used > limit) errors.push(`${dirRel}/${name} 超行数上限：${used} > ${limit}`);
    }
    const expected = derived.get(layerId);
    if (expected) expectStatus(`${dirRel}/README.md`, expected, '层');
  }

  if (derived.size) {
    const weakest = Math.min(...[...derived.values()].map((word) => MATURITY_RANK[word] ?? 0));
    expectStatus(`${FOUNDATION_REL}/frontend-assets/README.md`, MATURITY_WORDS.find((word) => MATURITY_RANK[word] === weakest) ?? '', '层集合');
  }

  const versions = new Set<string>();
  for (const entry of registry?.entries ?? []) {
    for (const value of [entry.version, entry.semver]) {
      if (value && /^\d+\.\d+\.\d+/.test(value)) versions.add(value);
    }
  }
  if (versions.size) {
    const pattern = new RegExp(`(?<![-\\w.])(?:${[...versions].map(escapeRegExp).join('|')})(?![-\\w.])`);
    for (const file of collectMarkdownUnder(root)) {
      const rel = path.relative(repoRoot, file);
      const { masked } = maskFencedCode(fs.readFileSync(file, 'utf8'));
      const hit = pattern.exec(masked);
      if (hit) errors.push(`${rel} 出现登记表版本字面量 ${hit[0]}：版本事实归 ${REGISTRY_REL}，文档只链接不抄`);
    }
  }

  const seenLines = new Map<string, string>();
  for (const file of collectMarkdownUnder(root)) {
    const rel = path.relative(repoRoot, file);
    const text = fs.readFileSync(file, 'utf8');
    const { isCodeLine } = maskFencedCode(text);
    const lines = text.split(/\r?\n/);
    for (let idx = 0; idx < lines.length; idx++) {
      if (isCodeLine[idx]) continue;
      const line = lines[idx]!.trim();
      if (line.length < DUPLICATE_MIN_LENGTH) continue;
      if (/^[#|]/.test(line)) continue;
      const previous = seenLines.get(line);
      if (previous && previous !== rel) {
        errors.push(`同一段正文出现在两份文件：${previous} 与 ${rel}（同一事实只写一份，其余只链接）`);
      } else if (!previous) {
        seenLines.set(line, rel);
      }
    }
    if (rel.endsWith('/ACCEPTANCE.md')) {
      let judgeable = 0;
      for (const raw of lines) {
        if (!raw.trimStart().startsWith('- [ ]')) continue;
        const hasArrow = raw.includes('→');
        const hasCommand = /`[^`]+`/.test(raw);
        if (!hasArrow || !hasCommand) {
          errors.push(`${rel} 验收条不是「动作 → 可观察结果 + 反引号命令/路径」：${raw.trim().slice(0, 60)}`);
        } else judgeable++;
      }
      if (!judgeable) errors.push(`${rel} 没有一条可判验收（- [ ] 动作 → 可观察结果）`);
    }
  }

  return errors;
}

function collectMarkdownUnder(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      if (item.name === 'node_modules' || item.name === '.git') continue;
      const abs = path.join(dir, item.name);
      if (item.isDirectory()) walk(abs);
      else if (item.name.endsWith('.md')) out.push(abs);
    }
  };
  walk(root);
  return out.sort();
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

  errors.push(...checkFoundationTree(repoRoot));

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
