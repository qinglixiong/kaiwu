/** 统一应用上下文装配（第二层）：从真实本地数据读取工作区、项目、Studio 草稿、资产目录与状态。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findWorkspaceRoot, getWorkspaceStatus } from '../../tooling/workspace/manager/workspace.ts';
import { memoized, memoizedAsync, trackPath, trackReadDir, trackReadText } from './fs-track.ts';
import { listProductProfiles, type TemplateResourceSource } from '../tools/create-product.ts';
import { listStudioDrafts, loadStudioProjects, planFromManifest } from '../studio-core/core.ts';
import { showcaseCatalogViews } from './showcase/index.ts';
import { loadAssetProjection } from './showcase/model/projection.ts';
import { dimensionsOf, loadTemplateInstances } from './template-catalog/index.ts';
import { categoryCatalogPath, loadCategoryCatalog } from './showcase/model/category.ts';
import { currentPageRequirements } from './page-requirements.ts';
import { buildPlatformModelGraph } from '../model/graph.ts';
import { collectRealizationCatalog } from '../tools/discover-model-realizations.ts';
import { projectLearningJourney } from '../model/learning-journey.ts';
import { projectLiveModelOverview } from '../model/live-model-overview.ts';
import { evaluateConformance } from '../model/engine/conformance.ts';
import { solveComposition } from '../model/engine/solve.ts';
import type { AppIntent } from '../model/composition/types.ts';
import { resolveAppShape } from './app-shapes/index.ts';
import { buildLayoutCarriage } from './layout-carriage.ts';
import { collectLayoutConsumers } from './layout-consumers.ts';
import { REACT_SHELL_BINDINGS } from './renderers/react/shell-bindings.ts';
import { DEFAULT_RENDER_MODE } from './render-modes/index.ts';
import type {
  AppCatalogEntry,
  AppContext,
  AppDiagnostic,
  AppPendingStudioDraft,
  AppProfile,
  AppProject,
  AppStudioDraft,
  AppWorkspace,
  RenderMode,
} from './types.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../..');

/** 活模型页演示用的三组典型业务意图（只描述用户能回答的业务问题，选型结果由 solveComposition 真实推导）。 */
const LIVE_MODEL_INTENT_PRESETS: ReadonlyArray<{ presetId: string; question: string; businessProfile: string; intent: AppIntent }> = [
  {
    presetId: 'preset-public-static-site',
    question: '我想做一个给所有人看的品牌官网，要能被搜索引擎搜到，不需要用户登录存数据',
    businessProfile: '纯静态网站 · 公开访问 · 需要 SEO · 单人维护',
    intent: { intentId: 'preset-public-static-site', deliveryForm: 'static-web', usageScope: 'public-service', concurrentWriters: 'single', seoRequired: true, offlineNeed: 'none', publicAccess: true, hostingPreference: 'agnostic' },
  },
  {
    presetId: 'preset-team-internal-saas',
    question: '我要给团队做一个多人一起用的业务后台，需要存数据、放云上，只给内部团队用',
    businessProfile: '全栈应用 · 多人协作 · 需要后端存储 · 内部使用',
    intent: { intentId: 'preset-team-internal-saas', deliveryForm: 'fullstack-web', usageScope: 'team-internal', concurrentWriters: 'multiple', seoRequired: false, offlineNeed: 'none', publicAccess: false, hostingPreference: 'cloud-provider' },
  },
  {
    presetId: 'preset-public-saas-auth-risk',
    question: '我要做一个开放在公网上、让用户注册登录并保存各自数据的在线服务',
    businessProfile: '全栈应用 · 公网开放访问 · 多人写入 · 需要鉴权保护',
    intent: { intentId: 'preset-public-saas-auth-risk', deliveryForm: 'fullstack-web', usageScope: 'public-service', concurrentWriters: 'multiple', seoRequired: false, offlineNeed: 'none', publicAccess: true, hostingPreference: 'cloud-provider' },
  },
];
const CATALOG_FILE = path.resolve(HERE, '../governance/standards/能力资产目录.json');
const FRONTEND_DIR = path.resolve(HERE, '../frontend');

function frontendDirOf(resourcesRoot: string | undefined): string {
  return resourcesRoot === undefined ? FRONTEND_DIR : path.join(resourcesRoot, 'platform/frontend');
}

function sourceOf(resourcesRoot: string | undefined): TemplateResourceSource | undefined {
  return resourcesRoot === undefined ? undefined : { root: resourcesRoot };
}

function catalogFile(resourcesRoot: string | undefined): string {
  return resourcesRoot === undefined ? CATALOG_FILE : path.join(resourcesRoot, 'platform/governance/standards/能力资产目录.json');
}

function isWorkspaceRoot(candidate: string): string | undefined {
  const resolved = path.resolve(candidate);
  if (!fs.existsSync(path.join(resolved, 'kaiwu.workspace.json')) && !fs.existsSync(path.join(resolved, '.kaiwu', 'workspace.local.json'))) return undefined;
  try {
    return fs.realpathSync(resolved);
  } catch {
    return undefined;
  }
}

/** 工作区解析顺序：显式参数 → KAIWU_APP_WORKSPACE → 当前目录向上查找 → 同级 ../Kaiwu。 */
export function resolveAppWorkspace(explicit: string | undefined, cwd: string = process.cwd()): string | undefined {
  if (explicit) return isWorkspaceRoot(explicit) ?? path.resolve(explicit);
  const fromEnv = process.env.KAIWU_APP_WORKSPACE;
  if (fromEnv) return isWorkspaceRoot(fromEnv) ?? path.resolve(fromEnv);
  const found = findWorkspaceRoot(cwd);
  if (found) return found;
  return isWorkspaceRoot(path.resolve(cwd, '../Kaiwu'));
}

/** 资产目录是六十多 KB 的清单，解析一次就够：登记文件签名，目录文件改动即重读。 */
function readCatalog(resourcesRoot?: string): AppCatalogEntry[] {
  const file = catalogFile(resourcesRoot);
  return memoized(`app-catalog:${file}`, () => readCatalogFile(file));
}

function readCatalogFile(file: string): AppCatalogEntry[] {
  try {
    const raw = JSON.parse(trackReadText(file)) as { entries?: Array<Record<string, unknown>> };
    if (!Array.isArray(raw.entries)) return [];
    return raw.entries.map((entry) => ({
      asset: String(entry.asset ?? ''),
      ...(typeof entry.version === 'string' ? { version: entry.version } : {}),
      ...(typeof entry.source === 'string' ? { source: entry.source } : {}),
      bucket: typeof entry.bucket === 'string' ? entry.bucket : null,
      kind: typeof entry.kind === 'string' ? entry.kind : null,
      ...(typeof entry.summary === 'string' ? { summary: entry.summary } : {}),
      dependencies: Array.isArray(entry.dependencies) ? entry.dependencies.length : 0,
    }));
  } catch {
    return [];
  }
}

function readProfiles(resourcesRoot?: string): AppProfile[] {
  const profilesRoot = resourcesRoot === undefined ? path.resolve(HERE, '../scaffold-profiles') : path.join(resourcesRoot, 'platform', 'scaffold-profiles');
  // listProductProfiles 内部用普通 fs 读盘且默认路径有进程级缓存；这里显式登记目录与每个 profile.json 签名，
  // 使 profiles 数组引用稳定（下游摘要 WeakMap 可命中）且文件改动经 fs-track 立即使上层上下文失效。
  return memoized(`app-profiles:${profilesRoot}`, () => {
    let entries: fs.Dirent[] = [];
    try { entries = trackReadDir(profilesRoot); } catch { trackPath(profilesRoot); }
    for (const entry of entries) {
      if (entry.isDirectory()) trackPath(path.join(profilesRoot, entry.name, 'profile.json'));
    }
    return listProductProfiles(sourceOf(resourcesRoot)).map((profile) => ({
      kind: profile.kind,
      templateId: profile.templateId,
      templateVersion: profile.templateVersion,
      projectKind: profile.projectKind,
      renderMode: profile.renderMode,
    }));
  });
}

function mtime(file: string): string | undefined {
  try {
    return new Date(fs.statSync(file).mtimeMs).toISOString();
  } catch {
    return undefined;
  }
}

function toDiagnostic(item: { code: string; severity: 'error' | 'warning'; message: string; memberId?: string }): AppDiagnostic {
  return {
    code: item.code,
    severity: item.severity,
    message: item.message,
    ...(item.memberId === undefined ? {} : { memberId: item.memberId }),
  };
}

/** 工作区视图按文件签名缓存：每次请求都要探测每个成员的 git 根（子进程），不能重复付这笔开销。 */
async function loadWorkspaceView(rootPath: string, resourcesRoot?: string): Promise<{ workspace: AppWorkspace; studioDrafts: AppStudioDraft[]; pendingStudioDrafts: AppPendingStudioDraft[] }> {
  return memoizedAsync(`workspace-view:${rootPath}:${resourcesRoot ?? ''}`, () => scanWorkspaceView(rootPath, resourcesRoot));
}

async function scanWorkspaceView(rootPath: string, resourcesRoot?: string): Promise<{ workspace: AppWorkspace; studioDrafts: AppStudioDraft[]; pendingStudioDrafts: AppPendingStudioDraft[] }> {
  // 先登记工作区描述与草稿文件的签名，再计算；任何成员/项目上下文/草稿增删改都会使缓存失效。
  trackPath(rootPath);
  trackPath(path.join(rootPath, 'kaiwu.workspace.json'));
  trackPath(path.join(rootPath, '.kaiwu'));
  trackPath(path.join(rootPath, '.kaiwu', 'workspace.local.json'));
  const draftsDir = path.join(rootPath, '.kaiwu', 'studio-drafts');
  trackPath(draftsDir);
  try {
    for (const name of fs.readdirSync(draftsDir)) trackPath(path.join(draftsDir, name));
  } catch { /* 尚无草稿目录 */ }

  const status = await getWorkspaceStatus(rootPath);
  for (const member of status.members) {
    trackPath(member.absolutePath);
    trackPath(path.join(member.absolutePath, 'kaiwu.project.json'));
    trackPath(path.join(member.absolutePath, 'project-context.json'));
    // git 边界由向上查找 .git 决定；登记成员到根目录每一层 .git 的存在性签名。
    let cursor = member.absolutePath;
    for (let depth = 0; depth < 64; depth += 1) {
      trackPath(path.join(cursor, '.git'));
      const parent = path.dirname(cursor);
      if (parent === cursor) break;
      cursor = parent;
    }
  }
  let studioProjects: Awaited<ReturnType<typeof loadStudioProjects>> = [];
  try {
    studioProjects = await loadStudioProjects(rootPath);
  } catch {
    studioProjects = [];
  }
  const contextByMember = new Map(studioProjects.map((project) => [project.memberId, project]));
  const pendingStudioDrafts: AppPendingStudioDraft[] = listStudioDrafts(rootPath, sourceOf(resourcesRoot)).map((draft) => ({
    name: draft.name,
    intent: draft.context.intent,
    template: draft.template,
    approvedDecisions: draft.context.entries.filter((entry) => entry.kind === 'approved-decision' && entry.status === 'approved').length,
    openEntries: draft.context.entries.filter((entry) => entry.status === 'open').length,
    acceptancePending: draft.context.acceptance.filter((item) => item.status === 'pending').length,
    planModules: draft.plan.modules.length,
    planMilestones: draft.plan.milestones.length,
    updatedAt: draft.updatedAt,
  }));

  const members: AppProject[] = status.members.map((member) => {
    const studio = contextByMember.get(member.memberId);
    const updatedAt = studio ? mtime(studio.contextPath) : mtime(path.join(member.absolutePath, 'kaiwu.project.json'));
    const plan = studio ? planFromManifest(studio.manifest) : undefined;
    return {
      memberId: member.memberId,
      scope: member.scope,
      kind: member.kind,
      path: member.path,
      absolutePath: member.absolutePath,
      exists: member.exists,
      git: member.git,
      ...(member.projectId === undefined ? {} : { projectId: member.projectId }),
      ...(member.projectName === undefined ? {} : { name: member.projectName }),
      ...(member.projectKind === undefined ? {} : { projectKind: member.projectKind }),
      hasContext: studio?.context !== undefined,
      hasPlan: plan !== undefined,
      ...(plan === undefined ? {} : { planModules: plan.modules.map((mod) => mod.id) }),
      diagnostics: member.diagnostics.map(toDiagnostic),
      ...(updatedAt === undefined ? {} : { updatedAt }),
    };
  });

  const studioDrafts: AppStudioDraft[] = studioProjects
    .filter((project) => project.context !== undefined)
    .map((project) => {
      const context = project.context!;
      const updatedAt = mtime(project.contextPath);
      const plan = planFromManifest(project.manifest);
      return {
        memberId: project.memberId,
        intent: context.intent,
        approvedDecisions: context.entries.filter((entry) => entry.kind === 'approved-decision' && entry.status === 'approved').length,
        openEntries: context.entries.filter((entry) => entry.status === 'open').length,
        acceptancePending: context.acceptance.filter((item) => item.status === 'pending').length,
        hasPlan: plan !== undefined,
        planModules: plan?.modules.length ?? 0,
        ...(updatedAt === undefined ? {} : { updatedAt }),
      };
    });

  return {
    workspace: {
      workspaceId: status.workspaceId,
      name: status.name,
      rootPath: status.rootPath,
      members,
      diagnostics: status.diagnostics.map(toDiagnostic),
    },
    studioDrafts,
    pendingStudioDrafts,
  };
}

export interface LoadAppContextOptions {
  workspace?: string;
  /** 应用形态声明的渲染时机；缺省 ssr。 */
  renderMode?: RenderMode;
  /** 框架绑定：react（默认）或 vue；在 app-shapes 里与 renderMode 组成完整形态组合。 */
  framework?: string;
  cwd?: string;
  now?: string;
  /** 可选资源根（发布包内的 resources/）；缺省按仓库开发态定位模板、Profile 与资产目录。 */
  resourcesRoot?: string;
}

/** 装配一次页面/接口请求所需的全部真实上下文；无工作区时仍返回可渲染的空上下文。 */
export async function loadAppContext(options: LoadAppContextOptions = {}): Promise<AppContext> {
  // 形态与宿主、客户端与渲染框架的组合在这里一次校验，不成立即抛错，不带着错配装配页面。
  const framework = options.framework ?? 'react';
  const appShape = resolveAppShape(options.renderMode ?? DEFAULT_RENDER_MODE, framework);
  const root = resolveAppWorkspace(options.workspace, options.cwd ?? process.cwd());
  const renderMode = appShape.renderMode;
  // 整体作为一个 fs-track 派生：内层各子派生命中时把依赖上抛，这里一次 fresh 核对去重后的全部依赖并复用同一个 ctx 实例；
  // 任一底层文件签名变化即产生新 ctx，下游按实例复用的派生（导航、页面、文档、JSON）随之自动全部换新，无需第二套失效机制。
  return memoizedAsync(`app-context:${root ?? ''}:${renderMode}:${framework}:${options.resourcesRoot ?? ''}:${options.now ?? ''}`, () =>
    assembleAppContext(root, renderMode, options.resourcesRoot, options.now, framework, appShape.renderer.appRenderer));
}

async function assembleAppContext(root: string | undefined, renderMode: RenderMode, resourcesRoot: string | undefined, now: string | undefined, framework: string, appRenderer: AppContext['renderer']): Promise<AppContext> {
  // 台账的懒加载结果挂在这次装配上：闭包自引用上下文，只在第一次被调用时现算。
  let layoutConsumersPromise: Promise<import('./layout-consumers.ts').LayoutConsumers> | undefined;
  const context: AppContext = {} as AppContext;
  let workspace: AppWorkspace | null = null;
  let studioDrafts: AppStudioDraft[] = [];
  let pendingStudioDrafts: AppPendingStudioDraft[] = [];
  if (root) {
    try {
      const view = await loadWorkspaceView(root, resourcesRoot);
      workspace = view.workspace;
      studioDrafts = view.studioDrafts;
      pendingStudioDrafts = view.pendingStudioDrafts;
    } catch {
      workspace = null;
    }
  }
  const modelGraph = buildPlatformModelGraph(resourcesRoot ?? REPO_ROOT);
  const modelConformance = evaluateConformance(modelGraph);
  const projection = loadAssetProjection(frontendDirOf(resourcesRoot), resourcesRoot, currentPageRequirements());
  const templates = loadTemplateInstances('local-fs', dimensionsOf(projection));
  Object.assign(context, {
    generatedAt: now ?? new Date().toISOString(),
    mode: 'local',
    renderMode,
    ...(framework === 'react' || appRenderer === undefined ? {} : { renderer: appRenderer }),
    workspace,
    ...(resourcesRoot === undefined ? {} : { resourcesRoot }),
    profiles: readProfiles(resourcesRoot),
    catalog: readCatalog(resourcesRoot),
    showcase: showcaseCatalogViews(frontendDirOf(resourcesRoot)),
    projection,
    templateInstances: templates.instances,
    templateErrors: templates.errors,
    // 模型图读盘只在装配处发生一次：客户端可达的页面模块据此保持零 node 依赖。
    learningJourney: projectLearningJourney(modelGraph),
    liveModelOverview: projectLiveModelOverview({
      graph: modelGraph,
      conformance: modelConformance,
      presets: LIVE_MODEL_INTENT_PRESETS.map((p) => ({
        presetId: p.presetId, question: p.question, businessProfile: p.businessProfile,
        solution: solveComposition(p.intent, modelGraph),
      })),
    }),
    modelGraph,
    modelRealizations: collectRealizationCatalog(resourcesRoot ?? REPO_ROOT).items.map((i) => i.realization),
    // 布局矩阵同样只在这里读盘：外壳清单与「绑定是否已按轨道切格」都取自绑定登记，
    // 页面模块因此拿到的是可序列化结论，不必自己读文件。
    layoutCarriage: buildLayoutCarriage(
      Object.values(REACT_SHELL_BINDINGS).map((binding) => ({
        shellId: binding.layoutId,
        ready: binding.consumesContentTracks === true,
      })),
    ),
    // 台账按需现算并记忆化：没有哪个页面会白付这笔钱，第二次要同一份结论也不再跑一遍。
    layoutConsumers: () => (layoutConsumersPromise ??= collectLayoutConsumers(context)),
    categoryCatalog: loadCategoryCatalog(categoryCatalogPath(resourcesRoot)),
    studioDrafts,
    pendingStudioDrafts,
    tasks: { running: 0, failed: 0, pendingConfirmations: 0 },
    // Local 模式当前没有 Remote Runtime Node：如实报告离线，不伪装在线（规范 §1.3）。
    runtime: { connection: 'offline' },
    sync: { state: 'synced' },
    health: { state: 'healthy' },
  });
  return context;
}
