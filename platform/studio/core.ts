/** Embedded Project Studio core: planning, approval, project discovery and creation. */
import fs from 'node:fs';
import path from 'node:path';
import { listProductProfiles } from '../tools/create-product.ts';
import { installPlatformPorts } from '../../tooling/workspace/manager/adapters/platform.ts';
import { createManagedProject } from '../../tooling/workspace/manager/project.ts';
import { loadProjectManifest } from '../public/contracts/project-model/src/index.ts';
import type { ProjectManifest } from '../public/contracts/project-model/types/index.ts';
import { loadWorkspace } from '../../tooling/workspace/manager/workspace.ts';

installPlatformPorts();

export const STUDIO_CONTEXT_SCHEMA = 'kaiwu.project-context/1';
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export type StudioEntryKind =
  | 'user-requirement'
  | 'user-preference'
  | 'reference'
  | 'ai-suggestion'
  | 'approved-decision'
  | 'unknown'
  | 'assumption'
  | 'task';

export interface StudioEntry {
  id: string;
  kind: StudioEntryKind;
  statement: string;
  status: 'open' | 'confirmed' | 'approved' | 'rejected' | 'superseded' | 'completed';
  source?: string;
  approvedBy?: string;
  affects?: string[];
}

export interface StudioAcceptance {
  id: string;
  statement: string;
  status: 'pending' | 'passed' | 'failed';
}

export interface StudioEvidence {
  kind: 'test' | 'build' | 'run' | 'deploy' | 'review';
  summary: string;
  result: 'pass' | 'fail' | 'not-run';
  reference?: string;
}

export interface StudioContext {
  schema: typeof STUDIO_CONTEXT_SCHEMA;
  projectId: string;
  updatedAt: string;
  intent: string;
  entries: StudioEntry[];
  acceptance: StudioAcceptance[];
  evidence: StudioEvidence[];
}

export interface StudioProject {
  memberId: string;
  rootPath: string;
  manifest: ProjectManifest;
  context?: StudioContext;
  contextPath: string;
}

export function slugify(value: string, fallback = 'studio-project'): string {
  const slug = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return SLUG_RE.test(slug) ? slug : fallback;
}

export function suggestTemplate(text: string): { kind: string; reason: string } {
  const value = text.toLowerCase();
  if (/(命令行|cli|终端工具|脚本工具|command line)/.test(value)) return { kind: 'cli', reason: '需求提到命令行/CLI 工具' };
  if (/(组件库|sdk|函数库|工具库|library|package)/.test(value)) return { kind: 'library', reason: '需求提到可复用库/SDK' };
  if (/(cloudflare|worker|边缘函数|edge function)/.test(value)) return { kind: 'cloudflare-worker', reason: '需求提到边缘/Worker 运行环境' };
  if (/(后台|管理|登录|注册|订单|支付|数据库|全栈|商城|电商|会员|库存|预约|dashboard|admin|saas)/.test(value)) return { kind: 'full-stack-web-app', reason: '需求包含账号、数据管理或全栈业务关键词' };
  if (/(官网|博客|落地页|宣传页|展示页|静态站|landing|blog|portfolio|docs site)/.test(value)) return { kind: 'static-site', reason: '需求以内容展示为主' };
  return { kind: 'browser-web-app', reason: '默认从浏览器交互应用开始验证' };
}

export function suggestFeatures(text: string): string[] {
  const value = text.toLowerCase();
  const rules: Array<[RegExp, string]> = [
    [/(登录|注册|账号|用户|会员|login|signup|account)/, '用户注册、登录与账号管理'],
    [/(商品|订单|支付|购物车|商城|电商|checkout|order|payment)/, '商品浏览、下单与订单管理'],
    [/(列表|管理|增删改查|录入|记录|crud|todo|任务)/, '数据列表与增删改查'],
    [/(搜索|筛选|过滤|search|filter)/, '搜索与筛选'],
    [/(统计|看板|图表|报表|dashboard|chart|report)/, '数据看板与统计'],
    [/(通知|提醒|消息|notification|reminder)/, '通知与提醒'],
    [/(导出|导入|备份|export|import)/, '数据导入与导出'],
  ];
  const features = rules.filter(([pattern]) => pattern.test(value)).map(([, statement]) => statement);
  return features.length > 0 ? [...new Set(features)] : ['首期核心业务流程：围绕用户目标完成一个可运行、可验证的最小切片'];
}

/** Generate unapproved project context from natural language; never emits approved decisions. */
export function planStudioContext(requirement: string, options: { name?: string; now?: string } = {}): StudioContext {
  const raw = requirement.trim();
  if (!raw || /[\u0000-\u001f\u007f]/.test(raw)) throw new Error('需求必须是非空可读文本，不能包含控制字符');
  const updatedAt = options.now ?? new Date().toISOString();
  const projectId = slugify(options.name ?? '');
  const template = suggestTemplate(raw);
  const features = suggestFeatures(raw);
  const entries: StudioEntry[] = [
    { id: 'requirement-raw', kind: 'user-requirement', statement: raw, status: 'open', source: 'user-input', affects: ['scope'] },
    { id: 'suggestion-template', kind: 'ai-suggestion', statement: `建议模板：${template.kind}（${template.reason}；需用户显式批准）`, status: 'open', source: 'studio-heuristic', affects: ['template'] },
    ...features.map((feature, index): StudioEntry => ({
      id: `suggestion-feature-${index + 1}`,
      kind: 'ai-suggestion',
      statement: `建议首期功能：${feature}（需用户显式批准）`,
      status: 'open',
      source: 'studio-heuristic',
      affects: ['scope'],
    })),
    { id: 'suggestion-foundation', kind: 'ai-suggestion', statement: '建议采用 Kaiwu 独立项目骨架：TypeScript + ESM、独立 Git 仓库、kaiwu.project.json 与可退出能力副本（需用户显式批准）。', status: 'open', source: 'studio-heuristic', affects: ['architecture'] },
    { id: 'unknown-target-users', kind: 'unknown', statement: '目标用户、使用场景与首期上线范围尚未由用户明确确认。', status: 'open', source: 'studio-heuristic' },
    { id: 'unknown-data-services', kind: 'unknown', statement: '数据存储、账号体系、第三方服务与部署目标尚未确认。', status: 'open', source: 'studio-heuristic' },
    { id: 'task-first-slice', kind: 'task', statement: '仅根据用户已批准的决策创建项目骨架，并运行工作区状态与项目检查。', status: 'open', source: 'studio-heuristic' },
  ];
  return {
    schema: STUDIO_CONTEXT_SCHEMA,
    projectId,
    updatedAt,
    intent: raw.split(/\r?\n/)[0]?.slice(0, 40) ?? '新项目',
    entries,
    acceptance: [
      { id: 'acc-user-approval', statement: '至少一项 AI 建议或用户需求已由用户显式批准，未批准建议不得作为开发范围。', status: 'pending' },
      { id: 'acc-create-and-check', statement: '通过公开 CLI/工作区能力创建独立项目，项目身份与工作区状态可验证。', status: 'pending' },
    ],
    evidence: [{ kind: 'review', summary: 'Studio 仅生成未批准的 AI 建议与未知项；尚未执行或验证。', result: 'not-run' }],
  };
}

export function validateStudioContext(value: unknown): string[] {
  const errors: string[] = [];
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return ['上下文必须是 JSON 对象'];
  const context = value as Record<string, unknown>;
  if (context.schema !== STUDIO_CONTEXT_SCHEMA) errors.push('schema 必须是 ' + STUDIO_CONTEXT_SCHEMA);
  if (typeof context.projectId !== 'string' || (!SLUG_RE.test(context.projectId) && !UUID_RE.test(context.projectId))) errors.push('projectId 必须是 UUIDv7 或 kebab-case slug');
  if (typeof context.intent !== 'string' || !context.intent.trim()) errors.push('intent 不能为空');
  if (!Array.isArray(context.entries)) errors.push('entries 必须是数组');
  else {
    const ids = new Set<string>();
    for (const [index, raw] of context.entries.entries()) {
      const entry = raw as Record<string, unknown>;
      const tag = `entries[${index}]`;
      if (typeof entry.id !== 'string' || !SLUG_RE.test(entry.id)) errors.push(`${tag}.id 不合规`);
      else if (ids.has(entry.id)) errors.push(`entries id 重复：${entry.id}`);
      else ids.add(entry.id);
      if (typeof entry.statement !== 'string' || !entry.statement.trim()) errors.push(`${tag}.statement 不能为空`);
      const hasApprover = typeof entry.approvedBy === 'string' && entry.approvedBy.trim().length > 0;
      if (entry.kind === 'approved-decision') {
        if (entry.status !== 'approved') errors.push(`${tag} 为 approved-decision 时 status 必须是 approved`);
        if (!hasApprover) errors.push(`${tag} 为 approved-decision 时必须声明 approvedBy`);
      } else {
        if (entry.status === 'approved') errors.push(`${tag} 只有 approved-decision 允许 status=approved`);
        if (hasApprover) errors.push(`${tag} 只有 approved-decision 允许声明 approvedBy`);
        if ((entry.kind === 'ai-suggestion' || entry.kind === 'assumption') && entry.status === 'confirmed') {
          errors.push(`${tag} ${String(entry.kind)} 不得标记为 confirmed`);
        }
      }
    }
  }
  if (!Array.isArray(context.acceptance)) errors.push('acceptance 必须是数组');
  if (!Array.isArray(context.evidence)) errors.push('evidence 必须是数组');
  return errors;
}

const APPROVABLE: ReadonlySet<string> = new Set(['ai-suggestion', 'user-requirement', 'assumption']);

/** Explicit human approval: the only path from suggestion/requirement to approved-decision. */
export function approveStudioEntries(context: StudioContext, ids: readonly string[], approvedBy: string): StudioContext {
  const errors = validateStudioContext(context);
  if (errors.length) throw new Error('上下文不合法：' + errors.join('；'));
  const approver = approvedBy.trim();
  if (!approver) throw new Error('批准必须填写批准人');
  if (ids.length === 0) throw new Error('至少选择一项要批准的条目');
  const next = structuredClone(context);
  const targets = new Set(ids);
  let approved = 0;
  for (const entry of next.entries) {
    if (!targets.has(entry.id)) continue;
    if (entry.kind === 'approved-decision') continue;
    if (!APPROVABLE.has(entry.kind) || entry.status !== 'open') throw new Error(`条目不可批准：${entry.id}`);
    entry.kind = 'approved-decision';
    entry.status = 'approved';
    entry.approvedBy = approver;
    entry.source = 'studio-approval';
    approved += 1;
  }
  if (approved === 0) throw new Error('没有可批准的新条目');
  next.updatedAt = new Date().toISOString();
  return next;
}

export function readStudioContext(file: string): StudioContext | undefined {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (validateStudioContext(value).length) return undefined;
    return value as StudioContext;
  } catch {
    return undefined;
  }
}

export function writeStudioContext(file: string, context: StudioContext): void {
  const errors = validateStudioContext(context);
  if (errors.length) throw new Error('上下文不合法：' + errors.join('；'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(context, null, 2) + '\n', 'utf8');
}

export async function loadStudioProjects(workspaceRoot: string): Promise<StudioProject[]> {
  const workspace = await loadWorkspace(workspaceRoot);
  const projects: StudioProject[] = [];
  for (const member of workspace.members) {
    if (member.kind !== 'project') continue;
    const loaded = await loadProjectManifest(member.absolutePath);
    if (!loaded.ok) continue;
    const contextPath = path.join(member.absolutePath, 'project-context.json');
    const context = readStudioContext(contextPath);
    projects.push({
      memberId: member.memberId,
      rootPath: member.absolutePath,
      manifest: loaded.value,
      ...(context === undefined ? {} : { context }),
      contextPath,
    });
  }
  return projects.sort((a, b) => a.memberId.localeCompare(b.memberId));
}

export function approvedTemplate(context: StudioContext): string {
  const entry = context.entries.find((item) => item.id === 'suggestion-template' && item.kind === 'approved-decision');
  const match = /建议模板：([a-z0-9-]+)/.exec(entry?.statement ?? '');
  if (match?.[1] && listProductProfiles().some((profile) => profile.kind === match[1])) return match[1];
  return 'browser-web-app';
}

export interface CreateStudioProjectOptions {
  workspaceRoot: string;
  context: StudioContext;
  name?: string;
  template?: string;
}

export async function createStudioProject(options: CreateStudioProjectOptions): Promise<{ project: StudioProject; context: StudioContext }> {
  const { context, workspaceRoot } = options;
  const errors = validateStudioContext(context);
  if (errors.length) throw new Error('上下文不合法：' + errors.join('；'));
  if (!context.entries.some((entry) => entry.kind === 'approved-decision' && entry.status === 'approved' && entry.approvedBy?.trim())) {
    throw new Error('上下文没有任何已批准决策；请先由用户显式批准，AI 建议不能直接用于创建项目');
  }
  const name = options.name ?? slugify(context.intent);
  const template = options.template ?? approvedTemplate(context);
  const created = await createManagedProject({
    name,
    title: context.intent,
    workspace: workspaceRoot,
    cwd: workspaceRoot,
    template,
  });
  const next = structuredClone(context);
  next.projectId = created.projectId;
  next.updatedAt = new Date().toISOString();
  const contextPath = path.join(created.rootPath, 'project-context.json');
  writeStudioContext(contextPath, next);
  const loaded = await loadProjectManifest(created.rootPath);
  if (!loaded.ok) throw new Error('创建后的项目 Manifest 无法读取');
  return {
    project: { memberId: created.name, rootPath: created.rootPath, manifest: loaded.value, context: next, contextPath },
    context: next,
  };
}

export function draftPath(workspaceRoot: string, name: string): string {
  return path.join(workspaceRoot, '.kaiwu', 'studio-drafts', name + '.json');
}
