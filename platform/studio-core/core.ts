/** Embedded Project Studio core: planning, approval, project discovery and creation. */
import fs from 'node:fs';
import path from 'node:path';
import { listProductProfiles, type TemplateResourceSource } from '../tools/create-product.ts';
import { createManagedProject } from '../../tooling/workspace/manager/project.ts';
import { loadProjectManifest, validateProjectManifest } from '../public/contracts/project-model/src/index.ts';
import type { ProjectManifest } from '../public/contracts/project-model/types/index.ts';
import { loadWorkspace } from '../../tooling/workspace/manager/workspace.ts';

/** 判断模板标识是否在当前资源源的产品 Profile 中存在；资源源缺省时跟随 create-product 的仓库根默认。 */
function hasProductProfile(kind: string, source?: TemplateResourceSource): boolean {
  return listProductProfiles(source).some((profile) => profile.kind === kind);
}

export const STUDIO_CONTEXT_SCHEMA = 'kaiwu.project-context/1';
export const STUDIO_DRAFT_SCHEMA = 'kaiwu.studio-draft/1';
export const STUDIO_PLAN_SCHEMA = 'kaiwu.studio-plan/1';
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export interface StudioPlanModule {
  id: string;
  name: string;
  responsibility: string;
  directory: string;
  entrypoint: string;
}

export interface StudioPlanDirectory {
  path: string;
  purpose: string;
}

export interface StudioPlanMilestone {
  id: string;
  title: string;
  slice: string;
  acceptance: string;
}

/** 技术规划由 AI 技术主控给出并展示给用户，不伪装成用户的人工批准。 */
export interface StudioPlan {
  schema: typeof STUDIO_PLAN_SCHEMA;
  source: 'ai' | 'baseline';
  summary: string;
  targetUsers: string[];
  coreScenarios: string[];
  inScope: string[];
  outOfScope: string[];
  modules: StudioPlanModule[];
  directories: StudioPlanDirectory[];
  dataAndContracts: string[];
  verification: string[];
  milestones: StudioPlanMilestone[];
}

/** 草稿信封：产品上下文需要用户显式批准，技术规划由 AI 技术主控维护。 */
export interface StudioDraft {
  schema: typeof STUDIO_DRAFT_SCHEMA;
  name: string;
  template: string;
  updatedAt: string;
  context: StudioContext;
  plan: StudioPlan;
}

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

const SAFE_REL_PATH = /^(?!\/)(?!.*\\\\)(?!.*(?:^|\/)\.\.(?:\/|$))[A-Za-z0-9._@+-][A-Za-z0-9._@+\/-]*$/;

function isSafeProjectPath(value: string): boolean {
  return SAFE_REL_PATH.test(value) && value !== '.' && !value.endsWith('/');
}

export function validateStudioPlan(value: unknown): string[] {
  const errors: string[] = [];
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return ['技术规划必须是 JSON 对象'];
  const plan = value as Record<string, unknown>;
  if (plan.schema !== STUDIO_PLAN_SCHEMA) errors.push('技术规划 schema 必须是 ' + STUDIO_PLAN_SCHEMA);
  if (plan.source !== 'ai' && plan.source !== 'baseline') errors.push('技术规划 source 必须是 ai 或 baseline');
  for (const key of ['summary', 'targetUsers', 'coreScenarios', 'inScope', 'outOfScope', 'modules', 'directories', 'dataAndContracts', 'verification', 'milestones']) {
    if (!(key in plan)) errors.push('技术规划缺少字段：' + key);
  }
  if (typeof plan.summary !== 'string' || !plan.summary.trim()) errors.push('技术规划 summary 不能为空');
  for (const key of ['targetUsers', 'coreScenarios', 'inScope', 'outOfScope', 'dataAndContracts', 'verification']) {
    const list = plan[key];
    if (!Array.isArray(list) || list.some((item) => typeof item !== 'string' || !item.trim())) errors.push(`技术规划 ${key} 必须是非空字符串数组`);
  }
  for (const key of ['coreScenarios', 'inScope', 'outOfScope', 'verification']) {
    const list = plan[key];
    if (Array.isArray(list) && list.length === 0) errors.push(`技术规划 ${key} 至少需要一项`);
  }
  const moduleIds = new Set<string>();
  const entrypoints = new Set<string>();
  if (Array.isArray(plan.modules)) {
    if (plan.modules.length === 0) errors.push('技术规划 modules 至少需要一个模块');
    for (const [index, raw] of plan.modules.entries()) {
      const mod = raw as Record<string, unknown>;
      const tag = `技术规划 modules[${index}]`;
      if (typeof mod.id !== 'string' || !SLUG_RE.test(mod.id)) errors.push(`${tag}.id 必须是 kebab-case`);
      else if (moduleIds.has(mod.id)) errors.push(`技术规划 modules.id 重复：${mod.id}`);
      else moduleIds.add(mod.id);
      for (const key of ['name', 'responsibility']) if (typeof mod[key] !== 'string' || !(mod[key] as string).trim()) errors.push(`${tag}.${key} 不能为空`);
      if (typeof mod.directory !== 'string' || !isSafeProjectPath(mod.directory)) errors.push(`${tag}.directory 必须是安全相对路径`);
      if (typeof mod.entrypoint !== 'string' || !isSafeProjectPath(mod.entrypoint) || !mod.entrypoint.endsWith('.ts')) errors.push(`${tag}.entrypoint 必须是 .ts 相对路径`);
      if (typeof mod.directory === 'string' && typeof mod.entrypoint === 'string' && isSafeProjectPath(mod.directory) && isSafeProjectPath(mod.entrypoint)) {
        if (!mod.entrypoint.startsWith(mod.directory + '/')) errors.push(`${tag}.entrypoint 必须位于 directory 内`);
        if (entrypoints.has(mod.entrypoint)) errors.push(`技术规划 modules.entrypoint 重复：${mod.entrypoint}`);
        entrypoints.add(mod.entrypoint);
      }
    }
  } else {
    errors.push('技术规划 modules 必须是数组');
  }
  if (Array.isArray(plan.directories)) {
    if (plan.directories.length === 0) errors.push('技术规划 directories 至少需要一项');
    for (const [index, raw] of plan.directories.entries()) {
      const dir = raw as Record<string, unknown>;
      const tag = `技术规划 directories[${index}]`;
      if (typeof dir.path !== 'string' || !isSafeProjectPath(dir.path)) errors.push(`${tag}.path 必须是安全相对路径`);
      if (typeof dir.purpose !== 'string' || !dir.purpose.trim()) errors.push(`${tag}.purpose 不能为空`);
    }
  } else {
    errors.push('技术规划 directories 必须是数组');
  }
  const milestoneIds = new Set<string>();
  if (Array.isArray(plan.milestones)) {
    if (plan.milestones.length === 0) errors.push('技术规划 milestones 至少需要一个里程碑');
    for (const [index, raw] of plan.milestones.entries()) {
      const milestone = raw as Record<string, unknown>;
      const tag = `技术规划 milestones[${index}]`;
      if (typeof milestone.id !== 'string' || !SLUG_RE.test(milestone.id)) errors.push(`${tag}.id 必须是 kebab-case`);
      else if (milestoneIds.has(milestone.id)) errors.push(`技术规划 milestones.id 重复：${milestone.id}`);
      else milestoneIds.add(milestone.id);
      for (const key of ['title', 'slice', 'acceptance']) if (typeof milestone[key] !== 'string' || !(milestone[key] as string).trim()) errors.push(`${tag}.${key} 不能为空`);
    }
  } else {
    errors.push('技术规划 milestones 必须是数组');
  }
  return errors;
}

interface ModuleSeed {
  id: string;
  name: string;
  responsibility: string;
  pattern: RegExp;
}

const MODULE_SEEDS: readonly ModuleSeed[] = [
  { id: 'auth', name: '账号与权限', responsibility: '用户注册、登录、身份与权限边界。', pattern: /(登录|注册|账号|用户|会员|权限|认证|login|signup|account|auth)/ },
  { id: 'catalog', name: '内容目录', responsibility: '内容/数据的浏览、详情与录入管理。', pattern: /(文章|博客|内容|目录|列表|作品|记录|材料|商品|产品|blog|article|content|catalog)/ },
  { id: 'search', name: '搜索与筛选', responsibility: '按条件检索、筛选与结果展示。', pattern: /(搜索|筛选|过滤|查询|检索|search|filter)/ },
  { id: 'orders', name: '交易与订单', responsibility: '下单、订单状态与支付流程边界。', pattern: /(订单|支付|购物车|结算|商城|电商|order|payment|checkout)/ },
  { id: 'dashboard', name: '数据看板', responsibility: '统计汇总、指标与报表展示。', pattern: /(统计|看板|图表|报表|分析|dashboard|report|chart)/ },
  { id: 'notifications', name: '通知与提醒', responsibility: '站内/外部消息提醒与通知记录。', pattern: /(通知|提醒|消息|notification|reminder)/ },
  { id: 'data-transfer', name: '数据导入导出', responsibility: '批量导入、导出与备份恢复。', pattern: /(导出|导入|备份|export|import|backup)/ },
];

export function inferPlanModules(requirement: string, template: string): StudioPlanModule[] {
  if (template === 'node-service') {
    return [
      { id: 'frontend', name: '浏览器前端', responsibility: '浏览器端入口：渲染页面并消费后端 HTTP 契约。', directory: 'frontend', entrypoint: 'frontend/app.ts' },
      { id: 'backend', name: 'Node 后端', responsibility: 'Node HTTP 服务：实现后端契约、静态资源与健康接口。', directory: 'backend', entrypoint: 'backend/http.ts' },
    ];
  }
  const value = requirement.toLowerCase();
  const matched = MODULE_SEEDS.filter((seed) => seed.pattern.test(value)).slice(0, 4);
  const seeds = matched.length > 0 ? matched : [{ id: 'core', name: '核心业务', responsibility: '围绕用户目标承载首期核心业务流程。', pattern: /(?:)/ }];
  const modules = seeds.map((seed) => {
    const directory = `src/modules/${seed.id}`;
    return { id: seed.id, name: seed.name, responsibility: seed.responsibility, directory, entrypoint: `${directory}/index.ts` };
  });
  if (!modules.some((mod) => mod.id === 'core')) {
    modules.unshift({ id: 'core', name: '核心业务', responsibility: '应用核心流程与模块装配。', directory: 'src/modules/core', entrypoint: 'src/modules/core/index.ts' });
  }
  return modules;
}

/** 生成可展示、可校验、可落盘的基线技术规划；AI 可替换为更贴合需求的 plan。 */
export function buildBaselinePlan(requirement: string, template: string, context?: StudioContext): StudioPlan {
  const features = suggestFeatures(requirement);
  const modules = inferPlanModules(requirement, template);
  const templateReason = suggestTemplate(requirement).reason;
  const directories: StudioPlanDirectory[] = [
    ...modules.map((mod) => ({ path: mod.directory, purpose: `${mod.name}：${mod.responsibility}` })),
    { path: 'tests', purpose: '行为、契约与回归测试。' },
  ];
  const acceptance = context?.acceptance.find((item) => item.id === 'acc-create-and-check')?.statement ?? '项目通过自身构建、测试与检查命令。';
  return {
    schema: STUDIO_PLAN_SCHEMA,
    source: 'baseline',
    summary: `围绕“${context?.intent ?? requirement.slice(0, 40)}”建立可运行、可验证的独立项目骨架；先按模块边界落首期切片，再逐项验收。`,
    targetUsers: ['待确认（见 project-context.json 中的未知项）'],
    coreScenarios: features,
    inScope: [...features, `采用 ${template} 运行模板（${templateReason}）并建立规划中的模块边界`],
    outOfScope: ['未列入首期范围的业务功能', '未确认的线上部署、账号与第三方服务'],
    modules,
    directories,
    dataAndContracts: ['首期使用项目内本地数据模型与适配层，真实存储、账号和第三方服务在用户确认后接入。'],
    verification: ['npm run build', 'npm test', 'npm run check'],
    milestones: [
      { id: 'slice-1', title: '首期可运行骨架', slice: `按规划建立模块骨架并实现首个核心场景：${features[0]}`, acceptance },
      { id: 'slice-2', title: '首期范围验收', slice: '逐项验证首期必做功能与用户确认的验收标准。', acceptance: '首期必做场景可实际操作，构建、测试与项目门禁全部通过。' },
    ],
  };
}

/** 规划端口：由 Studio 内核声明，基线生成器只是默认适配器；外部（AI 技术主控、CLI、测试）可注入实现。 */
export interface PlanProposalInput {
  requirement: string;
  template: string;
  context: StudioContext;
}

export interface PlanProposer {
  propose(input: PlanProposalInput): StudioPlan;
}

export const baselinePlanProposer: PlanProposer = {
  propose: ({ requirement, template, context }) => buildBaselinePlan(requirement, template, context),
};

/** 分步推演的只读投影：里程碑与 project-context 的 task-<id> / acc-<id> 条目按契约状态对齐，界面不自行推断。 */
export interface StudioMilestoneProgress {
  step: number;
  total: number;
  id: string;
  title: string;
  slice: string;
  acceptance: string;
  taskStatus: 'completed' | 'open' | 'missing';
  acceptanceStatus: 'passed' | 'failed' | 'pending' | 'missing';
}

export function studioMilestoneProgress(plan: StudioPlan, context?: StudioContext): StudioMilestoneProgress[] {
  return plan.milestones.map((milestone, index) => {
    const task = context?.entries.find((entry) => entry.id === `task-${milestone.id}`);
    const acceptance = context?.acceptance.find((item) => item.id === `acc-${milestone.id}`);
    return {
      step: index + 1,
      total: plan.milestones.length,
      id: milestone.id,
      title: milestone.title,
      slice: milestone.slice,
      acceptance: milestone.acceptance,
      taskStatus: task === undefined ? 'missing' : task.status === 'completed' ? 'completed' : 'open',
      acceptanceStatus: acceptance === undefined ? 'missing' : acceptance.status,
    };
  });
}

function withPlanTracking(context: StudioContext, plan: StudioPlan): StudioContext {
  const next = structuredClone(context);
  for (const milestone of plan.milestones) {
    const taskId = `task-${milestone.id}`;
    const statement = `${milestone.title}：${milestone.slice}`;
    const existing = next.entries.find((entry) => entry.id === taskId);
    if (existing === undefined) {
      next.entries.push({ id: taskId, kind: 'task', statement, status: 'open', source: 'studio-plan', affects: ['milestone'] });
    } else if (existing.source === 'studio-plan') {
      existing.statement = statement;
    }
    const acceptanceId = `acc-${milestone.id}`;
    const existingAcceptance = next.acceptance.find((item) => item.id === acceptanceId);
    if (existingAcceptance === undefined) {
      next.acceptance.push({ id: acceptanceId, statement: milestone.acceptance, status: 'pending' });
    } else if (existingAcceptance.status === 'pending') {
      existingAcceptance.statement = milestone.acceptance;
    }
  }
  return next;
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

export function validateStudioDraft(value: unknown): string[] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return ['Studio 草稿必须是 JSON 对象'];
  const draft = value as Record<string, unknown>;
  const errors: string[] = [];
  if (draft.schema !== STUDIO_DRAFT_SCHEMA) errors.push('Studio 草稿 schema 必须是 ' + STUDIO_DRAFT_SCHEMA);
  if (typeof draft.name !== 'string' || !SLUG_RE.test(draft.name)) errors.push('Studio 草稿 name 必须是 kebab-case');
  if (typeof draft.template !== 'string' || !draft.template.trim()) errors.push('Studio 草稿 template 不能为空');
  if (typeof draft.updatedAt !== 'string' || !draft.updatedAt.trim()) errors.push('Studio 草稿 updatedAt 不能为空');
  errors.push(...validateStudioContext(draft.context).map((error) => '上下文：' + error));
  errors.push(...validateStudioPlan(draft.plan).map((error) => error));
  return errors;
}

export function readStudioDraft(file: string, source?: TemplateResourceSource): StudioDraft | undefined {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (typeof value === 'object' && value !== null && !Array.isArray(value) && (value as Record<string, unknown>).schema === STUDIO_DRAFT_SCHEMA) {
      return validateStudioDraft(value).length === 0 ? value as StudioDraft : undefined;
    }
    // 兼容旧草稿：旧文件直接是 project-context；读取时补上基线规划，落盘前必须通过完整规划校验。
    const legacyErrors = validateStudioContext(value);
    if (legacyErrors.length > 0) return undefined;
    const context = value as StudioContext;
    const suggestedEntry = context.entries.find((entry) => entry.id === 'suggestion-template');
    const suggested = /建议模板：([a-z0-9-]+)/.exec(suggestedEntry?.statement ?? '')?.[1];
    const template = suggested && hasProductProfile(suggested, source) ? suggested : approvedTemplate(context, source);
    const plan = buildBaselinePlan(context.intent, template, context);
    const draft: StudioDraft = {
      schema: STUDIO_DRAFT_SCHEMA,
      name: slugify(context.projectId),
      template,
      updatedAt: context.updatedAt,
      context: withPlanTracking(context, plan),
      plan,
    };
    return validateStudioDraft(draft).length === 0 ? draft : undefined;
  } catch {
    return undefined;
  }
}

export function writeStudioDraft(file: string, draft: StudioDraft): void {
  const errors = validateStudioDraft(draft);
  if (errors.length) throw new Error('Studio 草稿不合法：' + errors.join('；'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(draft, null, 2) + '\n', 'utf8');
}

export function listStudioDrafts(workspaceRoot: string, source?: TemplateResourceSource): StudioDraft[] {
  const dir = path.join(workspaceRoot, '.kaiwu', 'studio-drafts');
  if (!fs.existsSync(dir)) return [];
  const drafts: StudioDraft[] = [];
  for (const entry of fs.readdirSync(dir).sort()) {
    if (!entry.endsWith('.json')) continue;
    const name = entry.slice(0, -'.json'.length);
    if (!SLUG_RE.test(name)) continue;
    const draft = readStudioDraft(path.join(dir, entry), source);
    if (draft) drafts.push({ ...draft, name });
  }
  return drafts.sort((a, b) => a.name.localeCompare(b.name));
}

export function createStudioDraft(requirement: string, options: { name?: string; now?: string; template?: string; plan?: StudioPlan; proposer?: PlanProposer } = {}): StudioDraft {
  const raw = requirement.trim();
  if (!raw || /[\u0000-\u001f\u007f]/.test(raw)) throw new Error('需求必须是非空可读文本，不能包含控制字符');
  const name = slugify(options.name ?? raw);
  const suggested = suggestTemplate(raw);
  const template = options.template?.trim() || suggested.kind;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(template)) throw new Error('模板标识不合法：' + template);
  const context = planStudioContext(raw, { name, ...(options.now === undefined ? {} : { now: options.now }) });
  const templateEntry = context.entries.find((entry) => entry.id === 'suggestion-template');
  if (templateEntry) templateEntry.statement = `建议模板：${template}（${template === suggested.kind ? suggested.reason : '用户在创建表单中选择的模板提示'}；需用户显式批准）`;
  const plan = options.plan ?? (options.proposer ?? baselinePlanProposer).propose({ requirement: raw, template, context });
  const planErrors = validateStudioPlan(plan);
  if (planErrors.length) throw new Error('技术规划不合法：' + planErrors.join('；'));
  const draft: StudioDraft = {
    schema: STUDIO_DRAFT_SCHEMA,
    name,
    template,
    updatedAt: options.now ?? new Date().toISOString(),
    context: withPlanTracking(context, plan),
    plan,
  };
  const errors = validateStudioDraft(draft);
  if (errors.length) throw new Error('Studio 草稿不合法：' + errors.join('；'));
  return draft;
}

/**
 * 用 AI 技术主控提交的定制规划替换草稿的基线规划。
 * 只接受 source: 'ai' 的规划（基线规划由生成器产出，不接受手工覆盖）；同步里程碑任务与验收条目，
 * 被移除且仍未验收的旧里程碑会一并清理，已完成或已出结论的验收记录保留为历史。
 */
export function replaceDraftPlan(draft: StudioDraft, plan: StudioPlan, options: { now?: string } = {}): StudioDraft {
  const errors = validateStudioPlan(plan);
  if (errors.length > 0) throw new Error('技术规划不合法：' + errors.join('；'));
  if (plan.source !== 'ai') throw new Error('定制规划必须声明 source: "ai"；基线规划由生成器产出');
  const keepIds = new Set(plan.milestones.map((milestone) => milestone.id));
  const droppedIds = new Set(draft.plan.milestones.map((milestone) => milestone.id).filter((id) => !keepIds.has(id)));
  const base = structuredClone(draft.context);
  base.entries = base.entries.filter((entry) => !(entry.source === 'studio-plan' && entry.id.startsWith('task-') && droppedIds.has(entry.id.slice('task-'.length))));
  base.acceptance = base.acceptance.filter((item) => !(item.status === 'pending' && item.id.startsWith('acc-') && droppedIds.has(item.id.slice('acc-'.length))));
  const next: StudioDraft = { ...draft, plan, context: withPlanTracking(base, plan), updatedAt: options.now ?? new Date().toISOString() };
  const draftErrors = validateStudioDraft(next);
  if (draftErrors.length > 0) throw new Error('Studio 草稿不合法：' + draftErrors.join('；'));
  return next;
}

export function planFromManifest(manifest: ProjectManifest): StudioPlan | undefined {
  const metadata = manifest.metadata as Record<string, Record<string, unknown>> | undefined;
  const studio = metadata?.['kaiwu.studio'];
  const candidate = studio?.plan;
  if (candidate === undefined) return undefined;
  const plan = candidate as StudioPlan;
  return validateStudioPlan(plan).length === 0 ? plan : undefined;
}

const PLAN_FIRST_AGENTS_MARKER = '## 先规划后编码（Studio 规划门）';

function scaffoldPlanModule(root: string, mod: StudioPlanModule): void {
  const abs = path.resolve(root, mod.entrypoint);
  const rel = path.relative(root, abs);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('规划模块入口越出项目根：' + mod.entrypoint);
  if (fs.existsSync(abs)) return;
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const info = JSON.stringify({ id: mod.id, name: mod.name, responsibility: mod.responsibility });
  fs.writeFileSync(abs, `/** Studio 规划模块：${mod.name} — ${mod.responsibility}。业务实现围绕该职责演进。 */\nexport const studioModulePlan = ${info} as const;\n`, 'utf8');
}

function applyStudioPlan(root: string, plan: StudioPlan): void {
  const manifestFile = path.join(root, 'kaiwu.project.json');
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as Record<string, unknown> & {
    locations?: Array<Record<string, unknown>>;
    modules?: Array<Record<string, unknown>>;
    metadata?: Record<string, Record<string, unknown>>;
  };
  const locations = Array.isArray(manifest.locations) ? manifest.locations : [];
  const sourceLocations = locations.filter((loc) => loc.kind === 'source' && typeof loc.path === 'string');
  if (sourceLocations.length === 0) throw new Error('项目清单缺少 source location，无法按规划生成模块');
  const modules = Array.isArray(manifest.modules) ? manifest.modules : [];
  for (const mod of plan.modules) {
    const sourceLoc = sourceLocations.find((loc) => mod.entrypoint === loc.path || mod.entrypoint.startsWith(String(loc.path) + '/'));
    if (!sourceLoc) throw new Error(`规划模块 ${mod.id} 的入口 ${mod.entrypoint} 不在项目声明的源码位置内`);
    const locationId = String(sourceLoc.locationId);
    const existing = modules.find((item) => item.moduleId === mod.id);
    if (existing) {
      existing.name = mod.name;
      existing.responsibility = mod.responsibility;
      const entrypoints = Array.isArray(existing.entrypoints) ? existing.entrypoints.map(String) : [];
      if (!entrypoints.includes(mod.entrypoint)) existing.entrypoints = [...entrypoints, mod.entrypoint];
      const locationIds = Array.isArray(existing.locationIds) ? existing.locationIds.map(String) : [];
      if (!locationIds.includes(locationId)) existing.locationIds = [...locationIds, locationId];
    } else {
      modules.push({
        moduleId: mod.id,
        name: mod.name,
        kind: 'module',
        responsibility: mod.responsibility,
        locationIds: [locationId],
        entrypoints: [mod.entrypoint],
        publicExports: [],
        publicInterfaces: [],
        dependencies: [],
        projectContractRefs: [],
        provides: [],
        consumes: [],
        targetRefIds: [],
        tags: ['studio-plan'],
      });
    }
  }
  manifest.modules = modules;
  const metadata = manifest.metadata ?? {};
  metadata['kaiwu.studio'] = { plan };
  manifest.metadata = metadata;
  const checked = validateProjectManifest(manifest);
  if (!checked.ok) throw new Error('规划写入后项目清单不合法：' + checked.diagnostics.map((item) => `${item.pointer ?? ''}${item.message}`).join('；'));

  for (const dir of plan.directories) {
    const abs = path.resolve(root, dir.path);
    const rel = path.relative(root, abs);
    if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('规划目录越出项目根：' + dir.path);
  }
  for (const dir of plan.directories) fs.mkdirSync(path.resolve(root, dir.path), { recursive: true });
  for (const mod of plan.modules) scaffoldPlanModule(root, mod);
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  const agentsFile = path.join(root, 'AGENTS.md');
  if (fs.existsSync(agentsFile)) {
    const current = fs.readFileSync(agentsFile, 'utf8');
    if (!current.includes(PLAN_FIRST_AGENTS_MARKER)) {
      fs.appendFileSync(agentsFile, `\n${PLAN_FIRST_AGENTS_MARKER}\n\n- 本项目已由 Studio 写入技术规划（见 \`kaiwu.project.json\` 的 \`metadata["kaiwu.studio"].plan\`、\`modules\` 与 \`locations\`）。任何业务实现前先核对 \`project-context.json\` 的已批准决策、任务与验收；没有批准决策或任务未映射到规划时，先提出规划并确认，不得直接开始编码。\n- 调整模块边界、目录结构或公开契约时，先更新规划并重新确认，再改代码；按切片实现，完成后运行 \`kaiwu.project.json\` 声明的构建/测试/检查命令并更新 \`project-context.json\` 的验收与证据。\n`);
    }
  }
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

export function approvedTemplate(context: StudioContext, source?: TemplateResourceSource): string {
  const entry = context.entries.find((item) => item.id === 'suggestion-template' && item.kind === 'approved-decision');
  const match = /建议模板：([a-z0-9-]+)/.exec(entry?.statement ?? '');
  if (match?.[1] && hasProductProfile(match[1], source)) return match[1];
  return 'browser-web-app';
}

export interface CreateStudioProjectOptions {
  workspaceRoot: string;
  context: StudioContext;
  name?: string;
  template?: string;
  plan?: StudioPlan;
  /** 模板资源源：发布包传包内 resources 根，开发态缺省跟随仓库根。 */
  source?: TemplateResourceSource;
}

export async function createStudioProject(options: CreateStudioProjectOptions): Promise<{ project: StudioProject; context: StudioContext }> {
  const { context, workspaceRoot } = options;
  const errors = validateStudioContext(context);
  if (errors.length) throw new Error('上下文不合法：' + errors.join('；'));
  if (!context.entries.some((entry) => entry.kind === 'approved-decision' && entry.status === 'approved' && entry.approvedBy?.trim())) {
    throw new Error('上下文没有任何已批准决策；请先由用户显式批准，AI 建议不能直接用于创建项目');
  }
  const name = options.name ?? slugify(context.intent);
  const template = options.template ?? approvedTemplate(context, options.source);
  if (!SLUG_RE.test(name)) throw new Error('项目名称必须是 kebab-case：' + name);
  const plan = options.plan ?? buildBaselinePlan(context.intent, template, context);
  const planErrors = validateStudioPlan(plan);
  if (planErrors.length) throw new Error('技术规划不合法：' + planErrors.join('；'));
  const created = await createManagedProject({
    name,
    title: context.intent,
    workspace: workspaceRoot,
    cwd: workspaceRoot,
    template,
  });
  const next = withPlanTracking(structuredClone(context), plan);
  next.projectId = created.projectId;
  next.updatedAt = new Date().toISOString();
  const contextPath = path.join(created.rootPath, 'project-context.json');
  applyStudioPlan(created.rootPath, plan);
  writeStudioContext(contextPath, next);
  const loaded = await loadProjectManifest(created.rootPath);
  if (!loaded.ok) throw new Error('创建后的项目 Manifest 无法读取');
  return {
    project: { memberId: created.name, rootPath: created.rootPath, manifest: loaded.value, context: next, contextPath },
    context: next,
  };
}

export async function createStudioProjectFromDraft(options: { workspaceRoot: string; draft: StudioDraft; template?: string; removeDraft?: boolean; source?: TemplateResourceSource }): Promise<{ project: StudioProject; context: StudioContext }> {
  const { workspaceRoot, draft } = options;
  const errors = validateStudioDraft(draft);
  if (errors.length) throw new Error('Studio 草稿不合法：' + errors.join('；'));
  if (!draft.context.entries.some((entry) => entry.kind === 'approved-decision' && entry.status === 'approved' && entry.approvedBy?.trim())) {
    throw new Error('草稿尚未由用户显式批准产品决策；请先完成批准再创建项目');
  }
  const created = await createStudioProject({
    workspaceRoot,
    context: draft.context,
    name: draft.name,
    template: options.template ?? draft.template,
    plan: draft.plan,
    ...(options.source === undefined ? {} : { source: options.source }),
  });
  if (options.removeDraft !== false) fs.rmSync(draftPath(workspaceRoot, draft.name), { force: true });
  return created;
}

export function draftPath(workspaceRoot: string, name: string): string {
  return path.join(workspaceRoot, '.kaiwu', 'studio-drafts', name + '.json');
}
