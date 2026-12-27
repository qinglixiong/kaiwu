/**
 * 文档权威单一事实源：治理文档显式允许清单、architecture 允许清单、archive 允许清单与 ADR 编号规则只在这里定义。
 * 消费方是 `check-docs.ts` 门禁；其它工具需要这些口径时从这里导入，不复制常量。
 * 新增治理文档必须显式修改本清单，形成一次有意的减法检查（见 文档规范）。
 */
import fs from 'node:fs';
import path from 'node:path';

/** 治理目录允许的现行 Markdown（相对 `platform/governance/`）；`decisions/adr/ADR-*.md` 与 `skills/**` 另行放行。 */
export const GOVERNANCE_DOCS_ALLOWED = new Set([
  'README.md',
  'architecture/README.md',
  'architecture/架构与治理索引.md',
  'architecture/Kaiwu目标架构.md',
  'architecture/仓库目录与模块职责.md',
  'architecture/产品一页纸.md',
  'architecture/需求规格.md',
  'standards/README.md',
  'standards/implementation-rules.md',
  'standards/文档规范.md',
  'standards/发布与版本策略.md',
  'standards/设计系统与组件标准.md',
  'standards/TypeScript优先语言体系与目录模块边界目标标准.md',
  'standards/密钥与运行态.md',
  'standards/法律与许可.md',
  'standards/独立产品脚手架与工作区接入设计.md',
  'standards/AI技能体系治理标准.md',
  'decisions/README.md',
  'workflows/AI研发流程.md',
  'workflows/能力资产使用与升级.md',
]);

export const ARCHITECTURE_ALLOWED = new Set([
  'README.md',
  '架构与治理索引.md',
  'Kaiwu目标架构.md',
  '仓库目录与模块职责.md',
  '产品一页纸.md',
  '需求规格.md',
]);

/** `archive/` 只保留来源代码，唯一允许的 Markdown 是这份说明。 */
export const ARCHIVE_DOCS_ALLOWED = new Set(['archive/README.md']);

/** 旧编号重复是已记录的历史事实；除此之外不允许重复。 */
export const ALLOWED_DUPLICATE_ADR_IDS = new Set<string>([]);

const SKIP_DIR_NAMES = new Set(['node_modules', '.git', 'dist', 'build', 'output', 'coverage', '历史归档', 'generated', '.local', '.workbuddy']);

export function walkMarkdown(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  const stat = fs.statSync(dir);
  if (stat.isFile()) {
    if (dir.endsWith('.md')) out.push(dir);
    return out;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIR_NAMES.has(entry.name)) continue;
    const child = path.join(dir, entry.name);
    if (entry.isDirectory()) walkMarkdown(child, out);
    else if (entry.name.endsWith('.md')) out.push(child);
  }
  return out;
}

/** 治理目录下全部 Markdown，返回相对 `platform/governance/` 的 posix 路径。 */
export function governanceDocs(root: string): string[] {
  const base = path.join(root, 'platform/governance');
  return walkMarkdown(base).map((abs) => path.relative(base, abs).split(path.sep).join('/')).sort();
}

export function isAdrDoc(rel: string): boolean {
  return /^decisions\/adr\/ADR-[^/]+\.md$/.test(rel);
}

export function isSkillDoc(rel: string): boolean {
  return rel.startsWith('skills/');
}

/** 现行治理文档：治理目录中除 ADR 正文与 Skills 以外的全部 Markdown。 */
export function activeGovernanceDocs(root: string): string[] {
  return governanceDocs(root).filter((rel) => !isAdrDoc(rel) && !isSkillDoc(rel));
}

/** `archive/` 下的每一份 Markdown（含子目录）；除 ARCHIVE_DOCS_ALLOWED 外一律视为违规。 */
export function archiveDocs(root: string): string[] {
  const dir = path.join(root, 'archive');
  const out: string[] = [];
  const walk = (current: string): void => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const child = path.join(current, entry.name);
      if (entry.isDirectory()) walk(child);
      else if (entry.name.endsWith('.md')) out.push(path.relative(root, child).split(path.sep).join('/'));
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return out.sort();
}

export function architectureDocs(root: string): string[] {
  const dir = path.join(root, 'platform/governance/architecture');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.md'))
    .map((e) => e.name)
    .sort();
}

/** 所有 ADR 文件（用于编号格式与唯一性校验）。 */
export function adrFiles(root: string): string[] {
  const dir = path.join(root, 'platform/governance/decisions/adr');
  if (!fs.existsSync(dir)) return [];
  return walkMarkdown(dir).filter((abs) => /(^|\/)ADR-[^/]+\.md$/.test(abs.split(path.sep).join('/')));
}

/** ADR 编号：旧格式 4 位数字，新格式 YYYYMMDD（见 ADR-20261228）。返回编号或 null。 */
export function adrIdOf(file: string): string | null {
  const name = path.basename(file);
  const match = /^ADR-(\d{4}|\d{8})-.+\.md$/.exec(name);
  return match ? (match[1] ?? null) : null;
}

export function isValidAdrDate(id: string): boolean {
  if (!/^\d{8}$/.test(id)) return false;
  const year = Number(id.slice(0, 4));
  const month = Number(id.slice(4, 6));
  const day = Number(id.slice(6, 8));
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
