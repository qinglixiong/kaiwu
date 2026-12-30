/** Kaiwu 统一应用骨架（第二层）共享类型：只描述装配契约，不包含任何业务模块实现。 */
import type { ReactNode } from 'react';
import type { ModuleRegistration, NavigationMode, NavigationSectionDef } from '../public/contracts/navigation/contract.d.ts';
import type { ShowcaseCatalogView } from './showcase/index.ts';
import type { AssetProjection } from './showcase/model/projection.ts';
import type { CategoryCatalog } from './showcase/model/category-model.ts';
import type { LearningJourney } from '../model/learning-journey.ts';

export type ShellMode = NavigationMode;

export interface AppDiagnostic {
  code: string;
  severity: 'error' | 'warning';
  message: string;
  memberId?: string;
}

export interface AppProject {
  memberId: string;
  scope: 'workspace' | 'external';
  kind: 'project' | 'engineering-package' | 'repository';
  path: string;
  absolutePath: string;
  exists: boolean;
  git: 'root' | 'nested' | 'none' | 'missing';
  projectId?: string;
  name?: string;
  projectKind?: string;
  hasContext: boolean;
  hasPlan?: boolean;
  planModules?: string[];
  diagnostics: AppDiagnostic[];
  updatedAt?: string;
}

export interface AppWorkspace {
  workspaceId: string;
  name: string;
  rootPath: string;
  members: AppProject[];
  diagnostics: AppDiagnostic[];
}

export interface AppCatalogEntry {
  asset: string;
  version?: string;
  source?: string;
  bucket?: string | null;
  kind?: string | null;
  summary?: string;
  dependencies: number;
}

export interface AppProfile {
  kind: string;
  templateId: string;
  templateVersion: string;
  projectKind: string;
  /** 该模板生成物的渲染时机，与 Profile 声明同源。 */
  renderMode: string;
}

export interface AppStudioDraft {
  memberId: string;
  intent: string;
  approvedDecisions: number;
  openEntries: number;
  acceptancePending: number;
  hasPlan?: boolean;
  planModules?: number;
  updatedAt?: string;
}

export interface AppPendingStudioDraft {
  name: string;
  intent: string;
  template: string;
  approvedDecisions: number;
  openEntries: number;
  acceptancePending: number;
  planModules: number;
  planMilestones: number;
  updatedAt?: string;
}

/** 渲染时机：由应用形态声明，不由页面写死。`static` 构建期出静态页；`ssr` 首屏服务端渲染；`csr` 首屏只出壳、数据由客户端拉取。 */
export type RenderMode = 'static' | 'ssr' | 'csr';

export const RENDER_MODES: readonly RenderMode[] = ['static', 'ssr', 'csr'];

/** 应用层渲染器：一个框架一份实现；序列化、平台兜底页与节点包装都由它解释。 */
export interface AppRenderer {
  render(view: unknown): string;
  notice(parts: { text: string; action?: { href: string; label: string } }): unknown;
  group(view: unknown): unknown;
}

export interface AppContext {
  generatedAt: string;
  mode: ShellMode;
  /** 当前应用实例声明的渲染时机。 */
  renderMode: RenderMode;
  /** 应用渲染器：不填则用默认框架绑定；换框架只换这一处。 */
  renderer?: AppRenderer;
  /**
   * 静态形态的视图状态索引：键为 `routeId?规范化 query`，值为状态页相对路径。
   * 只由静态导出注入；链接据此落到已生成的状态目录，不猜路径。
   */
  staticStates?: ReadonlyMap<string, string>;
  /** 静态形态的预览状态索引：键为 `asset?规范化 query`，值为预览页相对路径。 */
  staticPreviews?: ReadonlyMap<string, string>;
  workspace: AppWorkspace | null;
  /** 非开发态资源根（发布包 resources/）；缺省时模板/Profile/资产目录按仓库相对位置读取。 */
  resourcesRoot?: string;
  profiles: AppProfile[];
  catalog: AppCatalogEntry[];
  /** 资产体验中心：按资产 manifest.preview 汇总的只读预览视图（不暴露渲染函数）。 */
  showcase: ShowcaseCatalogView[];
  /** 资产中心声明投影：槽位、外壳、组件、主题与契约均直接读取平台现行声明文件。 */
  projection: AssetProjection;
  /** 规范模型投影出的六步教学主线：读盘与图装配统一在上下文工厂完成，页面 load 只做纯查询（保证页面模块浏览器安全）。 */
  learningJourney: LearningJourney;
  /** 品类目录：页面装载只做查找，读盘与校验统一在上下文装配处完成。 */
  categoryCatalog: CategoryCatalog;
  studioDrafts: AppStudioDraft[];
  pendingStudioDrafts: AppPendingStudioDraft[];
  tasks: { running: number; failed: number; pendingConfirmations: number };
  runtime: { connection: 'online' | 'connecting' | 'offline' | 'unknown'; lastSeenAt?: string };
  sync: { state: 'synced' | 'syncing' | 'queued' | 'conflict' | 'stale' | 'offline'; lastSyncedAt?: string; pendingChanges?: number };
  health: { state: 'healthy' | 'degraded' | 'down' };
}

/**
 * 路由页面（行业通用的 route module 形态）：数据装载 + 视图分离。
 *
 * - `load` 只在服务端执行，可以读上下文与本地文件；
 * - `view` 是纯框架组件，只吃 `load` 返回的可序列化数据，因此既能被服务端输出首屏，
 *   也能在客户端渲染（`renderMode: 'csr'` 或客户端导航）。
 * 把可选属性写成方法语法，让各模块的具体数据类型可赋值给平台统一记录类型。
 */
/** 页面视图：纯组件，只吃数据；客户端登记只需要它。 */
export interface ModuleRouteView<Data = unknown> {
  view(data: Data): ReactNode;
}

export interface ModuleRoutePage<Data = unknown> extends ModuleRouteView<Data> {
  title: string;
  /** 标题随数据变化时由 `load` 结果推导（页签、文档标题与页面头共用同一份事实）。 */
  titleOf?(data: Data): string;
  load(ctx: AppContext, params?: Readonly<Record<string, string>>): Data;
  view(data: Data): ReactNode;
  /** 可选：声明可在构建期静态求值的视图状态；静态导出据此展开，运行期仍按请求参数求值。 */
  states?(ctx: AppContext): readonly RouteViewState[];
}

/** 模块页面登记：一律是 `load` + `view` 形态，客户端与服务端共用同一份视图。 */
export type ModulePageEntry = ModuleRoutePage<unknown>;

/**
 * 视图状态：一个路由在构建期可静态求值的具体状态（等价于框架里的静态路径参数）。
 * `params` 与运行期查询同一套键，`id` 只用于静态目录名，必须能落成 URL 安全的一段。
 */
export interface RouteViewState {
  id: string;
  params: Readonly<Record<string, string>>;
  /** 可选，用于导出清单与调试可读性；页面标题仍由 `title` / `titleOf` 决定。 */
  title?: string;
}

/** 页面结果：标题 + 视图节点（框架无关，节点解释权在选定渲染器）。 */
export interface ModulePageResult {
  title: string;
  view: unknown;
}

/**
 * 右浮层内容（与页面同一形态）：`load` 在服务端求值，`view` 两端共用。
 * 客户端按 `kind` 登记同一份视图，因此浮层也不再走 HTML 字符串。
 */
export interface ModuleOverlay<Data = unknown> {
  title: string;
  titleOf?(data: Data): string;
  load(ctx: AppContext, kind: string, resourceId: string): Data | null;
  view(data: Data): ReactNode;
}

/** 第三层业务模块通过该接口挂载到统一应用骨架：只贡献注册项、页面内容与可选 Overlay 内容。 */
export interface KaiwuModule {
  registration: ModuleRegistration;
  /** 可选：按当前上下文生成动态导航分区（如资产中心按真实目录生成局部导航树）；缺省使用 registration.navigation。 */
  navigationFor?: (ctx: AppContext) => readonly NavigationSectionDef[];
  pages: Record<string, ModulePageEntry>;
  /** 可选：为当前模块的资源提供 Overlay 内容（如项目详情检查器）。 */
  overlay?: ModuleOverlay<unknown>;
}
