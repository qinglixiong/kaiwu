#!/usr/bin/env node
/**
 * ai-dev-control-plane：独立产品的 AI 开发控制面入口（零第三方依赖、零平台路径）。
 *
 * 读取项目根 `authority-registry.json`（主题权威登记表，kaiwu.ai-control-plane.registry/1）：
 * - 校验登记表与 owner 文档：主题唯一、状态合法、owner 文件真实存在、待裁决项带摘要；
 * - 按任务关键词命中唯一权威文档，输出必读顺序与下一步；
 * - 不校验文档头状态行（那是平台侧约定，产品侧不强制）。
 *
 * 用法（工具按依赖投放在 <项目根>/deps/tooling/ai-dev-control-plane/<版本>/tools/）：
 *   node deps/tooling/ai-dev-control-plane/<版本>/tools/control-plane.ts --task "<任务描述>" [--json]
 *   node deps/tooling/ai-dev-control-plane/<版本>/tools/control-plane.ts --check
 *   node deps/tooling/ai-dev-control-plane/<版本>/tools/control-plane.ts --root <项目目录> [--registry <相对路径>]
 *
 * 退出码：0 通过 / 1 登记表校验失败 / 2 参数错误。纯只读，不写文件。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REGISTRY_SCHEMA = 'kaiwu.ai-control-plane.registry/1';
export const VIEW_SCHEMA = 'kaiwu.ai-control-plane.view/1';
export const REGISTRY_FILE = 'authority-registry.json';
export const TOPIC_STATUSES = ['accepted', 'proposed', 'contested'] as const;
export const NON_AUTHORITATIVE_KINDS = ['evidence', 'planning-snapshot', 'reference', 'navigation', 'superseded'] as const;

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** 工具按依赖投放在 <项目根>/deps/tooling/<资产>/<版本>/tools/，向上五级即项目根；常规路径由 detectProjectRoot 先按项目声明定位。 */
export const DEFAULT_PROJECT_ROOT = path.resolve(HERE, '../../../../..');

export interface RegistryTopic {
  readonly id: string;
  readonly title: string;
  readonly status: string;
  readonly owner: string;
  readonly keywords?: readonly string[];
  readonly conflict?: string;
  readonly note?: string;
}

export interface NonAuthoritativeEntry {
  readonly path: string;
  readonly kind: string;
  readonly note?: string;
}

export interface PendingDecision {
  readonly id: string;
  readonly summary: string;
  readonly refs?: readonly string[];
}

export interface ControlPlaneRegistry {
  readonly schema: string;
  readonly updatedAt: string;
  readonly purpose?: string | undefined;
  readonly topics: readonly RegistryTopic[];
  readonly nonAuthoritative: readonly NonAuthoritativeEntry[];
  readonly pending: readonly PendingDecision[];
}

export interface MatchedTopic {
  readonly id: string;
  readonly title: string;
  readonly status: string;
  readonly owner: string;
  readonly score: number;
}

export interface ContextView {
  readonly schema: typeof VIEW_SCHEMA;
  readonly task: string | null;
  readonly registryFile: string;
  readonly matched: readonly MatchedTopic[];
  readonly allTopics: readonly RegistryTopic[];
  readonly pending: readonly PendingDecision[];
  readonly nextSteps: readonly string[];
}

export interface LoadResult {
  readonly registry: ControlPlaneRegistry | null;
  readonly errors: string[];
}

const NEXT_STEPS: readonly string[] = [
  '只读命中的唯一权威文档，不默认扫描全仓。',
  '核实 git 分支与基线；并行任务明确写入范围（同一文件只有一个写入者）。',
  '方向变化：改主题 owner 文档并更新 authority-registry.json，不新开并列的「总体架构」。',
];

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** 相对项目根的安全路径：禁止绝对路径、反斜杠与越出项目根的 `..`。 */
export function isSafeRelativePath(rel: string): boolean {
  if (!rel || rel.includes('\\') || path.isAbsolute(rel)) return false;
  const normalized = path.posix.normalize(rel);
  return normalized !== '..' && !normalized.startsWith('../') && !normalized.startsWith('/');
}

function resolveInside(root: string, rel: string): string | null {
  if (!isSafeRelativePath(rel)) return null;
  const abs = path.resolve(root, rel);
  const relativeToRoot = path.relative(path.resolve(root), abs);
  if (relativeToRoot === '..' || relativeToRoot.startsWith('..' + path.sep) || path.isAbsolute(relativeToRoot)) return null;
  return abs;
}

function existsFileInside(root: string, rel: string): boolean {
  const abs = resolveInside(root, rel);
  if (!abs) return false;
  try {
    return fs.statSync(abs).isFile();
  } catch {
    return false;
  }
}

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

export function loadRegistry(root: string, registryFile: string = REGISTRY_FILE): LoadResult {
  const abs = resolveInside(root, registryFile);
  if (!abs) return { registry: null, errors: [`登记表路径不安全（必须相对项目根）：${registryFile}`] };
  if (!fs.existsSync(abs)) {
    return {
      registry: null,
      errors: [`缺少主题权威登记表：${registryFile}（可从 deps/tooling/ai-dev-control-plane/<版本>/registry.template.json 复制后按项目实际修改）`],
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
  } catch {
    return { registry: null, errors: [`登记表不是合法 JSON：${registryFile}`] };
  }
  const errors: string[] = [];
  const obj = parsed as Record<string, unknown>;
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { registry: null, errors: [`登记表顶层必须是对象：${registryFile}`] };
  }
  if (obj.schema !== REGISTRY_SCHEMA) errors.push(`schema 必须是 ${REGISTRY_SCHEMA}（实际：${String(obj.schema)}）`);
  if (!isNonEmptyString(obj.updatedAt) || !/^\d{4}-\d{2}-\d{2}$/.test(obj.updatedAt)) errors.push('updatedAt 必须是 YYYY-MM-DD');
  if (!Array.isArray(obj.topics) || obj.topics.length === 0) errors.push('topics 必须是非空数组');
  if (obj.nonAuthoritative !== undefined && !Array.isArray(obj.nonAuthoritative)) errors.push('nonAuthoritative 必须是数组');
  if (obj.pending !== undefined && !Array.isArray(obj.pending)) errors.push('pending 必须是数组');
  if (errors.length > 0) return { registry: null, errors };

  const topicIds = new Set<string>();
  for (const [index, raw] of (obj.topics as unknown[]).entries()) {
    const label = `topics[${index}]`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push(`${label} 必须是对象`);
      continue;
    }
    const topic = raw as Record<string, unknown>;
    if (!isNonEmptyString(topic.id) || !/^[a-z0-9][a-z0-9-]*$/.test(topic.id)) errors.push(`${label}.id 必须是 kebab-case`);
    else if (topicIds.has(topic.id)) errors.push(`${label}.id 重复：${topic.id}`);
    else topicIds.add(topic.id);
    if (!isNonEmptyString(topic.title)) errors.push(`${label}.title 必须是非空字符串`);
    if (!isNonEmptyString(topic.status) || !(TOPIC_STATUSES as readonly string[]).includes(topic.status)) {
      errors.push(`${label}.status 必须是 ${TOPIC_STATUSES.join(' / ')} 之一`);
    }
    if (!isNonEmptyString(topic.owner)) errors.push(`${label}.owner 必须是非空字符串`);
    else if (!isSafeRelativePath(topic.owner)) errors.push(`${label}.owner 必须是相对项目根的安全路径：${topic.owner}`);
    else if (!existsFileInside(root, topic.owner)) errors.push(`${label}.owner 文件不存在：${topic.owner}`);
    if (topic.status === 'contested' && !isNonEmptyString(topic.conflict)) errors.push(`${label} 状态为 contested 时必须写 conflict 说明`);
    if (topic.keywords !== undefined && !isStringArray(topic.keywords)) errors.push(`${label}.keywords 必须是字符串数组`);
  }

  const nonAuth = (obj.nonAuthoritative ?? []) as unknown[];
  for (const [index, raw] of nonAuth.entries()) {
    const label = `nonAuthoritative[${index}]`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push(`${label} 必须是对象`);
      continue;
    }
    const entry = raw as Record<string, unknown>;
    if (!isNonEmptyString(entry.path) || !isSafeRelativePath(entry.path)) errors.push(`${label}.path 必须是相对项目根的安全路径`);
    else if (!existsFileInside(root, entry.path)) errors.push(`${label}.path 文件不存在：${entry.path}`);
    if (!isNonEmptyString(entry.kind) || !(NON_AUTHORITATIVE_KINDS as readonly string[]).includes(entry.kind)) {
      errors.push(`${label}.kind 必须是 ${NON_AUTHORITATIVE_KINDS.join(' / ')} 之一`);
    }
  }

  const pending = (obj.pending ?? []) as unknown[];
  for (const [index, raw] of pending.entries()) {
    const label = `pending[${index}]`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push(`${label} 必须是对象`);
      continue;
    }
    const item = raw as Record<string, unknown>;
    if (!isNonEmptyString(item.id)) errors.push(`${label}.id 必须是非空字符串`);
    if (!isNonEmptyString(item.summary)) errors.push(`${label}.summary 必须是非空字符串`);
    if (item.refs !== undefined && !isStringArray(item.refs)) errors.push(`${label}.refs 必须是字符串数组`);
  }

  if (errors.length > 0) return { registry: null, errors };
  return {
    registry: {
      schema: obj.schema as string,
      updatedAt: obj.updatedAt as string,
      purpose: isNonEmptyString(obj.purpose) ? obj.purpose : undefined,
      topics: obj.topics as RegistryTopic[],
      nonAuthoritative: (obj.nonAuthoritative ?? []) as NonAuthoritativeEntry[],
      pending: (obj.pending ?? []) as PendingDecision[],
    },
    errors: [],
  };
}

/** 登记表校验（只读）：通过返回空数组。 */
export function checkRegistry(root: string, registryFile: string = REGISTRY_FILE): string[] {
  return loadRegistry(root, registryFile).errors;
}

/** 按任务文本匹配主题（关键词包含匹配；无任务时返回空数组，由调用方展示全部主题）。 */
export function matchTopics(registry: ControlPlaneRegistry, task: string): MatchedTopic[] {
  const needle = task.toLowerCase();
  const scored: MatchedTopic[] = [];
  for (const topic of registry.topics) {
    let score = 0;
    for (const keyword of topic.keywords ?? []) {
      if (keyword && needle.includes(keyword.toLowerCase())) score += 2;
    }
    const parts = topic.title.toLowerCase().split(/[\s、：:（）()，,。]+/);
    if (parts.some((part) => part.length >= 2 && needle.includes(part))) score += 1;
    if (needle.includes(topic.id)) score += 2;
    if (score > 0) scored.push({ id: topic.id, title: topic.title, status: topic.status, owner: topic.owner, score });
  }
  return scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

export function buildView(root: string, task: string | null, registryFile: string = REGISTRY_FILE): { view: ContextView | null; errors: string[] } {
  const { registry, errors } = loadRegistry(root, registryFile);
  if (!registry) return { view: null, errors };
  const matched = task && task.trim().length > 0 ? matchTopics(registry, task) : [];
  return {
    view: {
      schema: VIEW_SCHEMA,
      task: task && task.trim().length > 0 ? task : null,
      registryFile,
      matched,
      allTopics: registry.topics,
      pending: registry.pending,
      nextSteps: NEXT_STEPS,
    },
    errors: [],
  };
}

const STATUS_LABEL: Record<string, string> = { accepted: '现行权威', proposed: '候选', contested: '冲突待裁决' };

export function renderText(view: ContextView): string {
  const lines: string[] = [];
  lines.push(`[control-plane] 登记表 ${view.registryFile} · 主题 ${view.allTopics.length} 个 · 待裁决 ${view.pending.length} 项`);
  if (view.task) lines.push(`任务：${view.task}`);
  if (view.matched.length > 0) {
    lines.push('命中的主题权威（先读这些，其余不默认加载）：');
    for (const topic of view.matched) {
      const label = STATUS_LABEL[topic.status] ?? topic.status;
      lines.push(`- [${topic.status}] ${topic.title}（${topic.id}）→ ${topic.owner} · ${label}`);
    }
  } else if (view.task) {
    lines.push('任务未命中任何主题关键词；以下是全部现行主题，请挑选对应 owner：');
    for (const topic of view.allTopics) lines.push(`- [${topic.status}] ${topic.title}（${topic.id}）→ ${topic.owner}`);
  } else {
    lines.push('全部主题：');
    for (const topic of view.allTopics) lines.push(`- [${topic.status}] ${topic.title}（${topic.id}）→ ${topic.owner}`);
  }
  if (view.pending.length > 0) {
    lines.push('待裁决（不计入现行权威）：');
    for (const item of view.pending) lines.push(`- ${item.id}：${item.summary}`);
  }
  lines.push('下一步：');
  for (const [index, step] of view.nextSteps.entries()) lines.push(`  ${index + 1}. ${step}`);
  return lines.join('\n');
}

/** 从当前目录向上找项目根（含 authority-registry.json 或 kaiwu.project.json），找不到回退默认根。 */
export function detectProjectRoot(startDir: string = process.cwd()): string {
  let dir = path.resolve(startDir);
  for (let depth = 0; depth < 12; depth += 1) {
    if (fs.existsSync(path.join(dir, REGISTRY_FILE)) || fs.existsSync(path.join(dir, 'kaiwu.project.json'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return DEFAULT_PROJECT_ROOT;
}

function usage(): string {
  return [
    'ai-dev-control-plane：独立产品的 AI 开发控制面入口',
    '',
    '用法：node deps/tooling/ai-dev-control-plane/<版本>/tools/control-plane.ts [选项]',
    '',
    '  --task <文本>      按任务匹配主题权威文档；省略则列出全部主题',
    '  --check            只校验登记表与 owner 文档，不输出上下文',
    '  --root <目录>      项目根目录（默认：资产所在项目的根）',
    '  --registry <路径>  登记表相对项目根的路径（默认 authority-registry.json）',
    '  --json             输出机器可读 JSON',
    '  --help, -h         显示本帮助',
    '',
    '退出码：0 通过 / 1 登记表校验失败 / 2 参数错误。',
  ].join('\n');
}

export interface ParsedArgs {
  task?: string | undefined;
  check?: boolean | undefined;
  root?: string | undefined;
  registry?: string | undefined;
  json?: boolean | undefined;
  help?: boolean | undefined;
  error?: string | undefined;
}

export function parseCli(argv: readonly string[]): ParsedArgs {
  const parsed: ParsedArgs = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? '';
    if (arg === '--help' || arg === '-h') parsed.help = true;
    else if (arg === '--json') parsed.json = true;
    else if (arg === '--check') parsed.check = true;
    else if (arg === '--task' || arg === '--root' || arg === '--registry') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) return { ...parsed, error: `${arg} 需要参数值` };
      i += 1;
      if (arg === '--task') parsed.task = value;
      else if (arg === '--root') parsed.root = value;
      else parsed.registry = value;
    } else {
      return { ...parsed, error: `未知参数：${arg}` };
    }
  }
  return parsed;
}

export function main(argv: readonly string[] = process.argv.slice(2), fallbackRoot: string = DEFAULT_PROJECT_ROOT): number {
  const options = parseCli(argv);
  if (options.help) {
    console.log(usage());
    return 0;
  }
  if (options.error) {
    console.error(`[control-plane] ${options.error}`);
    return 2;
  }
  const root = options.root ? path.resolve(options.root) : detectProjectRoot(process.cwd()) ?? fallbackRoot;
  const registryFile = options.registry ?? REGISTRY_FILE;
  if (options.check) {
    const errors = checkRegistry(root, registryFile);
    if (errors.length > 0) {
      console.error(`主题权威登记表校验失败（${errors.length} 项）：`);
      for (const error of errors) console.error(` - ${error}`);
      return 1;
    }
    console.log(`主题权威登记表通过：${registryFile}（根：${root}）`);
    return 0;
  }
  const { view, errors } = buildView(root, options.task ?? null, registryFile);
  if (!view) {
    console.error(`主题权威登记表校验失败（${errors.length} 项）：`);
    for (const error of errors) console.error(` - ${error}`);
    return 1;
  }
  if (options.json) console.log(JSON.stringify(view, null, 2));
  else console.log(renderText(view));
  return 0;
}

function isEntryScript(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return fs.realpathSync(path.resolve(entry)) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return path.resolve(entry) === fileURLToPath(import.meta.url);
  }
}

if (isEntryScript()) {
  process.exitCode = main();
}