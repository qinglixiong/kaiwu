#!/usr/bin/env node
/**
 * control-plane：Kaiwu AI 开发控制面的唯一机读入口。
 *
 * 读取 architecture/authority-registry.json（主题权威登记表），按任务输出：
 * - 登记表基线 vs 当前 HEAD
 * - 与任务相关的主题权威文档（唯一 owner、状态、冲突）
 * - 待裁决事项与必读顺序
 *
 * 用法：
 *   node kaiwu.ts control-plane [--task "<任务描述>"] [--json]
 *   node platform/tools/control-plane.ts [--task "<任务描述>"] [--json]
 *
 * 退出码：0 成功 / 1 登记表校验失败 / 2 参数错误。纯只读，不写文件。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

export const REGISTRY_REL = 'platform/governance/architecture/authority-registry.json';
export const REGISTRY_SCHEMA = 'kaiwu.authority-registry/1';
const ARCH_DIR_REL = 'platform/governance/architecture';
const TOPIC_STATUSES = new Set(['accepted', 'proposed', 'contested']);
const NON_AUTHORITATIVE_KINDS = new Set(['navigation', 'evidence', 'planning-snapshot', 'reference', 'superseded']);

export interface AuthorityTopic {
  readonly id: string;
  readonly title: string;
  readonly status: string;
  readonly owner: string;
  readonly keywords?: readonly string[];
  readonly note?: string;
  readonly conflict?: string;
}

export interface NonAuthoritativeDoc {
  readonly path: string;
  readonly kind: string;
  readonly note?: string;
}

export interface PendingDecision {
  readonly id: string;
  readonly summary: string;
  readonly refs?: readonly string[];
}

export interface AuthorityRegistry {
  readonly schema: string;
  readonly updatedAt: string;
  readonly baseline: string;
  readonly purpose?: string;
  readonly topics: readonly AuthorityTopic[];
  readonly nonAuthoritative: readonly NonAuthoritativeDoc[];
  readonly pending: readonly PendingDecision[];
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '../..');

function readText(absPath: string): string | null {
  try {
    return fs.readFileSync(absPath, 'utf8');
  } catch {
    return null;
  }
}

function isString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/** 文档头部的“> 状态：…”行（只取前 25 行） */
function readStatusLine(absPath: string): string | null {
  const lines = (readText(absPath) ?? '').split(/\r?\n/).slice(0, 25);
  for (const line of lines) {
    const match = /^>\s*状态[:：]\s*(.+)$/.exec(line.trim());
    if (match) return match[1]!.trim();
  }
  return null;
}

/** 读取并校验登记表；返回规范化结果或错误清单 */
export function loadRegistry(repoRoot: string = REPO_ROOT): { registry: AuthorityRegistry | null; errors: string[] } {
  const errors: string[] = [];
  const abs = path.join(repoRoot, REGISTRY_REL);
  const text = readText(abs);
  if (text === null) return { registry: null, errors: [`缺少主题权威登记表：${REGISTRY_REL}`] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { registry: null, errors: [`登记表 JSON 无法解析：${error instanceof Error ? error.message : String(error)}`] };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { registry: null, errors: ['登记表必须是 JSON 对象'] };
  }
  const raw = parsed as Record<string, unknown>;
  if (raw.schema !== REGISTRY_SCHEMA) errors.push(`登记表 schema 必须是 "${REGISTRY_SCHEMA}"，实际：${String(raw.schema)}`);
  if (!isString(raw.baseline)) errors.push('登记表缺少 baseline（登记时核对的主线基线 SHA）');
  if (!Array.isArray(raw.topics) || raw.topics.length === 0) errors.push('登记表缺少 topics');
  if (!Array.isArray(raw.nonAuthoritative)) errors.push('登记表缺少 nonAuthoritative');
  if (!Array.isArray(raw.pending)) errors.push('登记表缺少 pending');
  if (errors.length) return { registry: null, errors };
  return { registry: raw as unknown as AuthorityRegistry, errors: [] };
}

/** 校验登记表：唯一 owner、文件存在、状态与文档头一致、架构目录顶层文档全部登记、待裁决有说明 */
export function checkAuthorityRegistry(repoRoot: string = REPO_ROOT): string[] {
  const { registry, errors } = loadRegistry(repoRoot);
  if (!registry) return errors;
  const archAbs = path.join(repoRoot, ARCH_DIR_REL);

  const listed = new Map<string, number>();
  const bump = (rel: string) => listed.set(rel, (listed.get(rel) ?? 0) + 1);

  const topicIds = new Set<string>();
  const ownerSet = new Set<string>();
  for (const topic of registry.topics) {
    const label = isString(topic.id) ? topic.id : '(缺少 id 的主题)';
    if (!isString(topic.id)) errors.push('存在缺少 id 的主题');
    else if (topicIds.has(topic.id)) errors.push(`主题 id 重复：${topic.id}`);
    else topicIds.add(topic.id);
    if (!isString(topic.title)) errors.push(`主题 ${label} 缺少 title`);
    if (!TOPIC_STATUSES.has(topic.status)) errors.push(`主题 ${label} 的 status 非法：${String(topic.status)}（只允许 ${[...TOPIC_STATUSES].join('/')}）`);
    if (!isString(topic.owner)) {
      errors.push(`主题 ${label} 缺少 owner`);
      continue;
    }
    if (!topic.owner.startsWith(`${ARCH_DIR_REL}/`)) errors.push(`主题 ${label} 的 owner 必须位于 ${ARCH_DIR_REL}/：${topic.owner}`);
    if (ownerSet.has(topic.owner)) errors.push(`同一份文档被登记为多个主题的 owner：${topic.owner}`);
    ownerSet.add(topic.owner);
    bump(topic.owner);
    const ownerAbs = path.join(repoRoot, topic.owner);
    if (!fs.existsSync(ownerAbs)) {
      errors.push(`主题 ${label} 的 owner 文档不存在：${topic.owner}`);
      continue;
    }
    const statusLine = readStatusLine(ownerAbs);
    if (topic.status === 'accepted' && statusLine && /proposed|planning baseline/i.test(statusLine)) {
      errors.push(`主题 ${label} 登记为 accepted，但文档头状态行写的是「${statusLine}」：${topic.owner}`);
    }
    if (topic.status === 'contested' && !isString(topic.conflict)) {
      errors.push(`主题 ${label} 登记为 contested，但缺少 conflict 说明`);
    }
    if (topic.keywords !== undefined && (!Array.isArray(topic.keywords) || topic.keywords.some((k) => !isString(k)))) {
      errors.push(`主题 ${label} 的 keywords 必须是非空字符串数组`);
    }
  }

  for (const doc of registry.nonAuthoritative) {
    if (!isString(doc.path) || !doc.path.startsWith(`${ARCH_DIR_REL}/`)) {
      errors.push(`nonAuthoritative 条目的 path 必须位于 ${ARCH_DIR_REL}/：${String(doc.path)}`);
      continue;
    }
    if (!NON_AUTHORITATIVE_KINDS.has(doc.kind)) errors.push(`nonAuthoritative 条目 kind 非法：${doc.path} → ${String(doc.kind)}`);
    if (ownerSet.has(doc.path)) errors.push(`文档同时被登记为权威 owner 与非权威材料：${doc.path}`);
    bump(doc.path);
    if (!fs.existsSync(path.join(repoRoot, doc.path))) errors.push(`nonAuthoritative 文档不存在：${doc.path}`);
  }

  for (const pending of registry.pending) {
    if (!isString(pending.id)) errors.push('pending 条目缺少 id');
    if (!isString(pending.summary)) errors.push(`pending 条目 ${String(pending.id)} 缺少 summary`);
  }

  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(archAbs, { withFileTypes: true });
  } catch {
    errors.push(`架构目录不存在：${ARCH_DIR_REL}`);
  }
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    const rel = `${ARCH_DIR_REL}/${entry.name}`;
    const count = listed.get(rel) ?? 0;
    if (count === 0) errors.push(`架构目录文档未在登记表登记（新增文档必须先登记主题）：${rel}`);
    if (count > 1) errors.push(`文档在登记表中出现 ${count} 次：${rel}`);
  }
  return errors;
}

/** 按任务文本匹配主题（关键词包含匹配；无 --task 时返回全部） */
export function matchTopics(registry: AuthorityRegistry, task: string): Array<{ topic: AuthorityTopic; score: number }> {
  const needle = task.toLowerCase();
  const scored = registry.topics.map((topic) => {
    let score = 0;
    for (const keyword of topic.keywords ?? []) {
      if (needle.includes(keyword.toLowerCase())) score += 2;
    }
    if (topic.title.toLowerCase() && needle.length >= 2 && topic.title.toLowerCase().split(/[\s、：:（）()]+/).some((part) => part.length >= 2 && needle.includes(part))) score += 1;
    return { topic, score };
  });
  return scored.filter((item) => item.score > 0).sort((a, b) => b.score - a.score);
}

function readHead(repoRoot: string): string | null {
  const result = spawnSync('git', ['-C', repoRoot, 'rev-parse', 'HEAD'], { encoding: 'utf8' });
  if (result.status !== 0) return null;
  return result.stdout.trim() || null;
}

/**
 * 本地 HEAD 相对登记表基线的关系：
 * - same：同一个提交
 * - ahead：HEAD 已包含基线（主线前进，不告警）
 * - behind：HEAD 是基线的祖先（检出过旧，告警）
 * - diverged：两者分叉（告警）
 * - unknown：无 git 或无共同祖先历史（如浅克隆）
 */
export type BaselineRelation = 'same' | 'ahead' | 'behind' | 'diverged' | 'unknown';

export function classifyBaseline(repoRoot: string, baseline: string, head: string | null): BaselineRelation {
  if (!head || !baseline) return 'unknown';
  if (head === baseline) return 'same';
  const isAncestor = (maybeAncestor: string, maybeDescendant: string): boolean | null => {
    const result = spawnSync('git', ['-C', repoRoot, 'merge-base', '--is-ancestor', maybeAncestor, maybeDescendant], { encoding: 'utf8' });
    if (result.status === 0) return true;
    if (result.status === 1) return false;
    return null;
  };
  const baselineIsAncestor = isAncestor(baseline, head);
  if (baselineIsAncestor === null) return 'unknown';
  if (baselineIsAncestor) return 'ahead';
  const headIsAncestor = isAncestor(head, baseline);
  if (headIsAncestor === null) return 'unknown';
  if (headIsAncestor) return 'behind';
  return 'diverged';
}

export interface ControlPlaneView {
  readonly schema: 'kaiwu.control-plane/1';
  readonly task: string | null;
  readonly registryBaseline: string;
  readonly head: string | null;
  readonly baselineAligned: boolean | null;
  readonly baselineRelation: BaselineRelation;
  readonly topics: readonly AuthorityTopic[];
  readonly pending: readonly PendingDecision[];
}

export function buildView(repoRoot: string, task: string | null): { view: ControlPlaneView; errors: string[] } {
  const { registry, errors } = loadRegistry(repoRoot);
  if (!registry) {
    return { view: { schema: 'kaiwu.control-plane/1', task, registryBaseline: '', head: null, baselineAligned: null, baselineRelation: 'unknown', topics: [], pending: [] }, errors };
  }
  const head = readHead(repoRoot);
  const baselineRelation = classifyBaseline(repoRoot, registry.baseline, head);
  const baselineAligned = baselineRelation === 'unknown' ? null : baselineRelation === 'same' || baselineRelation === 'ahead';
  const topics = task ? matchTopics(registry, task).map((item) => item.topic) : registry.topics;
  return {
    view: {
      schema: 'kaiwu.control-plane/1',
      task,
      registryBaseline: registry.baseline,
      head,
      baselineAligned,
      baselineRelation,
      topics,
      pending: registry.pending,
    },
    errors: [],
  };
}

const STATUS_LABEL: Record<string, string> = { accepted: '现行权威', proposed: '候选(proposed)', contested: '冲突待裁决' };

export function renderText(view: ControlPlaneView): string {
  const lines: string[] = [];
  lines.push('Kaiwu 控制面 · 任务上下文');
  lines.push(view.task ? `任务：${view.task}` : '任务：（未提供 --task，列出全部主题）');
  const headShort = view.head ? view.head.slice(0, 8) : '未知';
  const baseShort = view.registryBaseline ? view.registryBaseline.slice(0, 8) : '未知';
  const relationHint: Record<BaselineRelation, string> = {
    same: '',
    ahead: '  （HEAD 已包含登记表基线，主线前进不影响）',
    behind: '  ⚠ 本地 HEAD 早于登记表基线，先同步 main',
    diverged: '  ⚠ 与登记表基线分叉，先核对是否落后 main',
    unknown: '  （无法判断与登记表基线关系）',
  };
  lines.push(`登记表基线：${baseShort} · 本地 HEAD：${headShort}${relationHint[view.baselineRelation]}`);
  lines.push('');
  if (view.topics.length === 0) {
    lines.push('未命中主题关键词。先读 platform/governance/architecture/架构与治理索引.md，或把关键词补进 authority-registry.json。');
  } else {
    lines.push(`主题（${view.topics.length}）：`);
    for (const topic of view.topics) {
      lines.push(`  [${topic.status}] ${topic.id} · ${topic.title}`);
      lines.push(`      → ${topic.owner}`);
      if (topic.note) lines.push(`      注：${topic.note}`);
      if (topic.conflict) lines.push(`      ⚠ ${topic.conflict}`);
    }
  }
  if (view.pending.length) {
    lines.push('');
    lines.push('待裁决（未合入或冲突，不算现行权威）：');
    for (const item of view.pending) lines.push(`  - ${item.id}：${item.summary}`);
  }
  lines.push('');
  lines.push('范围：本工具只检索 architecture/ 主题权威；方法、标准、知识与 Skills 从架构与治理索引进入。');
  lines.push('必读顺序：AGENTS.md → platform/AGENTS.md → 上方命中的权威文档 → platform/governance/architecture/authority-registry.json');
  lines.push('下一步：');
  lines.push('  1. 核实仓库/分支/HEAD 与 main；落后先同步，不从旧基线开新分支。');
  lines.push('  2. 复述目标与验收现象，按风险定级（T0/T1 直接做；T2 起设计摘要写进 PR/提交，不新建计划文档）。');
  lines.push('  3. 方向或规则变了：只改主题 owner 文档 + 一条 ADR + 更新 authority-registry.json，不新写“某某总体架构”。');
  lines.push('  4. 交付写清：改动 / 最终 SHA / 实际命令与结果 / CI SHA / 未验证 / 风险 / 回滚。');
  return lines.join('\n');
}

function usage(): string {
  return [
    'control-plane：Kaiwu AI 开发控制面查询入口（只检索 architecture/ 主题；登记表校验每次运行自动执行）',
    '',
    '用法：node kaiwu.ts control-plane [--task "<任务描述>"] [--json]',
    '',
    '  --task <文本>   按任务匹配主题权威文档；省略则列出全部主题',
    '  --json          输出机器可读 JSON',
    '  --help, -h      显示本帮助',
    '',
    '退出码：0 成功 / 1 登记表校验失败 / 2 参数错误。',
  ].join('\n');
}

function parseCli(argv: readonly string[]): { task: string | null; json: boolean; help: boolean; error?: string } {
  let task: string | null = null;
  let json = false;
  let help = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--json') json = true;
    else if (arg === '--help' || arg === '-h') help = true;
    else if (arg === '--task') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) return { task, json, help, error: '--task 需要任务描述文本' };
      task = value;
      i++;
    } else if (arg.startsWith('--task=')) {
      task = arg.slice('--task='.length);
      if (!task.trim()) return { task, json, help, error: '--task 需要任务描述文本' };
    } else {
      return { task, json, help, error: `未知参数：${arg}` };
    }
  }
  return { task, json, help };
}

export function main(argv: readonly string[] = process.argv.slice(2), repoRoot: string = REPO_ROOT): number {
  const options = parseCli(argv);
  if (options.help) {
    console.log(usage());
    return 0;
  }
  if (options.error) {
    console.error(`[control-plane] ${options.error}`);
    return 2;
  }
  const registryErrors = checkAuthorityRegistry(repoRoot);
  if (registryErrors.length) {
    console.error(`主题权威登记表校验失败（${registryErrors.length} 项）：`);
    for (const error of registryErrors) console.error(` - ${error}`);
    return 1;
  }
  const { view } = buildView(repoRoot, options.task);
  if (options.json) console.log(JSON.stringify(view, null, 2));
  else console.log(renderText(view));
  return 0;
}

const isEntry = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) {
  process.exitCode = main();
}