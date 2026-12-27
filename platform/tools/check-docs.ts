#!/usr/bin/env node
/**
 * 文档入口、链接、数量上限与 ADR 编号门禁（当前架构）：
 * - 校验治理入口文档存在且根 README 链接到唯一架构与治理索引；
 * - 校验主题权威登记表（authority-registry.json）：唯一 owner、状态一致、架构文档全部登记；
 * - 校验文档上限：现行治理 Markdown ≤25 份、architecture/ ≤6 份且文件名不得带计划语义；
 * - 校验 `archive/` 只保留来源代码：除 `archive/README.md` 外不允许任何 Markdown；
 * - 校验 ADR 文件名格式（ADR-<4位旧编号|YYYYMMDD>-<slug>.md）、日期合法与旧编号唯一（历史重号白名单）；
 * - 校验活跃治理文档、根入口文档与所有治理 README 索引的相对 Markdown 链接均可解析；
 * - 跳过 archive/、历史归档/、node_modules/、.local/ 等非文档或运行态目录（archive 的 Markdown 由上面的专用检查拦）。
 *
 * 用法：node platform/tools/check-docs.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAuthorityRegistry } from './control-plane.ts';
import {
  ALLOWED_DUPLICATE_ADR_IDS,
  ARCHITECTURE_ALLOWED,
  ARCHIVE_DOCS_ALLOWED,
  MAX_ACTIVE_GOVERNANCE_DOCS,
  MAX_ARCHITECTURE_DOCS,
  PLAN_WORDS,
  activeGovernanceDocs,
  adrFiles,
  adrIdOf,
  archiveDocs,
  architectureDocs,
  isValidAdrDate,
} from './doc-authority.ts';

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
  'platform/governance/ai/加载协议.md',
  'docs/README.md',
];
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'output', 'coverage', 'archive', '历史归档', 'generated', '.local', '.workbuddy']);
const SCAN_ROOTS = ['README.md', 'AGENTS.md', 'CLAUDE.md', 'CONTRIBUTING.md', 'CHANGELOG.md', 'platform/AGENTS.md', 'platform/governance', 'docs', '.claude/rules'];

const errors: string[] = [];

for (const rel of REQUIRED) {
  if (!fs.existsSync(path.join(REPO_ROOT, rel))) errors.push(`缺少入口文档：${rel}`);
}

const indexRel = 'platform/governance/architecture/架构与治理索引.md';
const readme = fs.existsSync(path.join(REPO_ROOT, 'README.md')) ? fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8') : '';
if (readme && !/架构与治理索引/.test(readme)) errors.push('根 README.md 未链接唯一架构与治理索引');

function collectMarkdown(target: string, out: string[] = []): string[] {
  const abs = path.join(REPO_ROOT, target);
  if (!fs.existsSync(abs)) return out;
  const stat = fs.statSync(abs);
  if (stat.isFile()) { if (abs.endsWith('.md')) out.push(abs); return out; }
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const child = path.join(abs, entry.name);
    if (entry.isDirectory()) collectMarkdown(path.relative(REPO_ROOT, child), out);
    else if (entry.name.endsWith('.md')) out.push(child);
  }
  return out;
}

const governanceDocs = activeGovernanceDocs(REPO_ROOT);
if (governanceDocs.length > MAX_ACTIVE_GOVERNANCE_DOCS) {
  errors.push(`现行治理文档 ${governanceDocs.length} 份，超过上限 ${MAX_ACTIVE_GOVERNANCE_DOCS}：先删除或归档，再新增`);
}

const archDocs = architectureDocs(REPO_ROOT);
if (archDocs.length > MAX_ARCHITECTURE_DOCS) {
  errors.push(`architecture/ 有 ${archDocs.length} 份文档，超过上限 ${MAX_ARCHITECTURE_DOCS}`);
}
for (const name of archDocs) {
  if (!ARCHITECTURE_ALLOWED.has(name)) errors.push(`architecture/ 不允许新增文档：${name}（现行架构入口固定，计划/设计类请写入 evidence/ 或任务记录）`);
  if (PLAN_WORDS.test(name)) errors.push(`architecture/ 文档名带计划语义：${name}`);
}

// archive/ 只保留来源代码；出现其它 Markdown 就是又开始往归档里堆文档
const strayArchiveDocs = archiveDocs(REPO_ROOT).filter((rel) => !ARCHIVE_DOCS_ALLOWED.has(rel));
for (const rel of strayArchiveDocs) {
  errors.push(`archive/ 不允许存放文档：${rel}（历史由 Git 承接，这里只保留来源代码与 README）`);
}

// ADR 编号格式与唯一性（历史归档 ADR 也校验格式，避免继续扩散旧格式）
const legacyAdrIds = new Map<string, string[]>();
const adrs = adrFiles(REPO_ROOT);
for (const abs of adrs) {
  const rel = path.relative(REPO_ROOT, abs).split(path.sep).join('/');
  const id = adrIdOf(abs);
  if (!id) {
    errors.push(`ADR 文件名不符合 ADR-<4位编号|YYYYMMDD>-<slug>.md：${rel}`);
    continue;
  }
  if (id.length === 8) {
    if (!isValidAdrDate(id)) errors.push(`ADR 日期非法：${rel}`);
  } else {
    const list = legacyAdrIds.get(id) ?? [];
    list.push(rel);
    legacyAdrIds.set(id, list);
  }
}
for (const [id, list] of legacyAdrIds) {
  if (list.length > 1 && !ALLOWED_DUPLICATE_ADR_IDS.has(id)) {
    errors.push(`ADR 旧编号重复 ADR-${id}：${list.join('、')}（新 ADR 请使用 ADR-YYYYMMDD-<slug>）`);
  }
}

for (const error of checkAuthorityRegistry(REPO_ROOT)) errors.push(error);

const files = [...new Set(SCAN_ROOTS.flatMap((r) => collectMarkdown(r)))];
const scanned = new Set(files);

// 治理目录下的 README 是索引：即使不在静态扫描根内，也必须保持链接有效
const governanceRoot = path.join(REPO_ROOT, 'platform/governance');
const readmeIndexes: string[] = [];
function collectReadmes(dir: string): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) collectReadmes(abs);
    else if (entry.name === 'README.md' && !scanned.has(abs)) readmeIndexes.push(abs);
  }
}
collectReadmes(governanceRoot);

const linkRe = /\[[^\]]*\]\(([^)]+)\)/g;
let checked = 0;
for (const file of [...files, ...readmeIndexes]) {
  const text = fs.readFileSync(file, 'utf8');
  let inFence = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) { inFence = !inFence; continue; }
    if (inFence) continue;
    for (const match of line.matchAll(linkRe)) {
      const raw = (match[1] ?? '').trim();
      if (!raw || raw.startsWith('#') || /^(https?:|mailto:)/.test(raw)) continue;
      const target = decodeURIComponent(raw.split('#')[0] ?? '');
      if (!target) continue;
      checked++;
      const resolved = path.resolve(path.dirname(file), target);
      if (!fs.existsSync(resolved)) {
        errors.push(`断链：${path.relative(REPO_ROOT, file)} → ${raw}`);
      }
    }
  }
}

if (errors.length) {
  console.error(`文档入口与链接检查失败（${errors.length} 项）：`);
  for (const error of errors) console.error(` - ${error}`);
  process.exit(1);
}
console.log(
  `文档入口与链接一致：${files.length} 份文档 / ${checked} 条相对链接；唯一索引 ${indexRel}；` +
  `现行治理 ${governanceDocs.length}/${MAX_ACTIVE_GOVERNANCE_DOCS} 份，architecture ${archDocs.length}/${MAX_ARCHITECTURE_DOCS} 份；ADR ${adrs.length} 份编号合规；主题权威登记表通过`,
);
