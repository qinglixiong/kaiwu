/**
 * 文档权威单一事实源：现行治理文档上限、architecture 允许清单、archive 允许清单与 ADR 编号规则只在这里定义。
 * 消费方是 `check-docs.ts` 门禁；其它工具需要这些口径时从这里导入，不复制常量。
 */
import fs from 'node:fs';
import path from 'node:path';

export const MAX_ACTIVE_GOVERNANCE_DOCS = 25;
export const MAX_ARCHITECTURE_DOCS = 6;
export const ARCHITECTURE_ALLOWED = new Set([
  'README.md',
  '架构与治理索引.md',
  'Kaiwu目标架构.md',
  '仓库目录与模块职责.md',
  '产品一页纸.md',
  '需求规格.md',
]);
export const PLAN_WORDS = /(规划|蓝图|详细设计|验收报告|施工|专项)/;

/** `archive/` 只保留来源代码，唯一允许的 Markdown 是这份说明。 */
export const ARCHIVE_DOCS_ALLOWED = new Set(['archive/README.md']);

/** 旧编号重复是已记录的历史事实（见 decisions/README.md）；除此之外不允许重复。 */
export const ALLOWED_DUPLICATE_ADR_IDS = new Set(['0073']);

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

/** 现行治理文档：排除 evidence/skills、全部 ADR 正文（含 decisions 根下的旧 ADR）与 workflows 模板。 */
export function isActiveGovernanceDoc(root: string, abs: string): boolean {
  const rel = path.relative(path.join(root, 'platform/governance'), abs).split(path.sep).join('/');
  if (rel.startsWith('evidence/') || rel.startsWith('skills/')) return false;
  if (rel.startsWith('decisions/adr/')) return false;
  if (/^decisions\/ADR-[^/]+\.md$/.test(rel)) return false;
  if (rel.startsWith('workflows/模板/')) return false;
  return true;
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

export function activeGovernanceDocs(root: string): string[] {
  return walkMarkdown(path.join(root, 'platform/governance')).filter((abs) => isActiveGovernanceDoc(root, abs));
}

export function architectureDocs(root: string): string[] {
  const dir = path.join(root, 'platform/governance/architecture');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.md'))
    .map((e) => e.name)
    .sort();
}

/** 所有 ADR 文件（含归档，用于编号格式与唯一性校验）。 */
export function adrFiles(root: string): string[] {
  const dir = path.join(root, 'platform/governance/decisions');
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
