import type { PageInsertion, PageLayoutId } from '../public/contracts/page-layout/src/index.ts';
import type { ShellLayoutDeclaration } from '../public/contracts/shell-slots/src/index.ts';
/** Kaiwu 统一应用骨架（第二层）共享类型：只描述装配契约，不包含任何业务模块实现。 */
import type { ModuleRegistration, NavigationMode, NavigationSectionDef } from '../public/contracts/navigation/contract.d.ts';
import type { ShowcaseCatalogView } from './showcase/index.ts';
import type { AssetProjection } from './showcase/model/projection.ts';
import type { TemplateInstance } from '../public/contracts/template-instance/src/index.ts';
import type { CategoryCatalog } from './showcase/model/category-model.ts';
import type { LearningJourney } from '../model/learning-journey.ts';
import type { LiveModelOverview } from '../model/live-model-overview.ts';
import type { ModelGraph } from '../model/shared/index.ts';
import type { ModelRealizationEntry } from '../public/contracts/model-system/src/index.ts';
import type { LayoutCarriage } from './layout-carriage.ts';
import type { LayoutConsumers } from './layout-consumers.ts';
import type { NavigationResolution, NavigationTarget } from '../public/contracts/navigation/src/index.ts';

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

/** 图标节点工厂：入参为已映射的图标名或 iconId，由布局绑定按各自约定传入；统一由 AppRenderer 落到框架节点。 */
export type ShellIconNode = (iconId: string, options?: { size?: string; className?: string }) => unknown;

/** 导航更新片段模型：由布局自带模型装配器产出，渲染器只负责把对应框架部件变成节点。 */
export interface ShellNavigationModel {
  readonly navSections: unknown;
  readonly navContext?: unknown;
  readonly breadcrumbContext?: unknown;
  readonly local: boolean;
}

/** 外壳模型输入：由渲染管线准备好的框架无关上下文、导航与页面节点。 */
/** 分区轨道的中性投影：只放列轨道与每区滚动归属，不放任何框架或外壳概念。 */
export interface ShellContentTracks {
  readonly layoutId: string;
  readonly columns: string;
  /** 每个区自带本区内容：归属由页面插入点声明决定，不再由「第几格」推断。 */
  readonly regions: ReadonlyArray<{
    readonly id: string;
    readonly scroll: 'scroll' | 'fixed';
    /** 本区内容（框架无关节点，单个或多个）；省略即该区留空。主区由页面视图承载，不带此项。 */
    readonly content?: unknown;
  }>;
}

export interface ShellModelInput {
  readonly brand: { fullName: string; internationalName: string; projectSwitcherLabel?: string; railTitle?: string; markIconId?: string; homeRoute?: string };
  readonly workspaceName: string;
  readonly projectCount: number;
  readonly nav: NavigationResolution;
  readonly hrefFor: (target: NavigationTarget) => string;
  readonly routeHref: string;
  readonly routeId: string;
  readonly routeIconId: string;
  readonly pageTitle: string;
  readonly pageNode: unknown;
  /** 页面声明的分区轨道（框架无关投影）；省略时按布局既有单栏结构渲染。 */
  readonly contentTracks?: ShellContentTracks;
  readonly summaryItems: ReadonlyArray<{ level: string; stale: boolean; iconId: string; label: string; detail: string }>;
}

/**
 * 布局绑定端口（`shells/<id>/` 绑定 + 框架接线共同实现）：
 * 渲染管线只认这个接口，不在 render.ts 写布局 if/else，也不直接 import React 或 Vue。
 */
/** 布局来源：规范化声明 + 原始资产记录（形态的网格、断点变体都在记录里，不在声明里）。 */
export interface ShellLayoutSource {
  readonly declaration: ShellLayoutDeclaration;
  readonly record: unknown;
  /** 这套外壳下并列的布局算法原文（`layouts/*.json`）；尺寸这一层全部在这里，不在 declaration 里。 */
  readonly algorithms: readonly unknown[];
}

export interface ShellLayoutBinding {
  readonly layoutId: string;
  readonly framework: string;
  /** 由统一导航解析结果装配本布局的片段模型。 */
  navigationModel(view: NavigationResolution, hrefFor: (target: NavigationTarget) => string): ShellNavigationModel;
  /** 本布局是否消费分区轨道。保留位（未到）的布局必须声明缺省，选中多区即报错，不静默退回单栏。 */
  readonly consumesContentTracks?: boolean;
  /** 由布局自带模型装配器产出完整外壳模型（不含 icon 函数，由 shell 入参补上）。 */
  shellModel(input: ShellModelInput): Record<string, unknown>;
  /** 校验布局声明里 primary-nav 的槽位绑定位置（由布局模型定义，不在管线写 layoutId 分支）。 */
  assertPrimaryNavPlacement?(regions: { readonly side: readonly { readonly slot: string }[]; readonly header: readonly { readonly slot: string }[] }): void;
  /** 产出外壳根节点（本框架节点，入参含 icon 与 page 等）。 */
  shell(model: Record<string, unknown>): unknown;
  /** 产出导航片段三件套（primary / drawer / breadcrumb）的本框架节点。 */
  navigation(model: ShellNavigationModel, icon: ShellIconNode): { primary: readonly unknown[]; drawer: readonly unknown[]; breadcrumb: readonly unknown[] };
}

/** 应用层渲染器：一个框架一份实现；序列化、平台兜底页、图标与布局绑定都由它解释。 */
export interface AppRenderer {
  readonly framework: string;
  /** 非水合片段序列化（`/api/page`、浮层片段）。 */
  render(view: unknown): string | Promise<string>;
  /** 首屏水合序列化（SSR 文档正文）。 */
  hydrate(view: unknown): string | Promise<string>;
  notice(parts: { text: string; action?: { href: string; label: string } }): unknown;
  group(view: unknown): unknown;
  /** 生成壳内联 `<use>` 图标节点（symbolName 为雪碧内符号名，不带 `#icon-` 前缀）。 */
  icon(symbolName: string, options?: { size?: string; className?: string }): unknown;
  /** 取该框架下指定布局的绑定；未实现或为保留位必须抛错，不静默降级。 */
  /**
   * 取该框架下指定布局的绑定。`layoutId` 是已注册实现或形态资产 id；
   * 形态资产按它自己的资产记录（`shells/forms/<id>/form.json`：声明 + 网格）现场装配，不写死常量表。
   */
  layout(layoutId: string, source?: ShellLayoutSource): ShellLayoutBinding;
  /** 本框架的控制台客户端入口文件（相对仓库根）。 */
  readonly clientEntry: string;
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
  /** 模板实例目录在上下文装配处按源适配器装载一次，页面模块只读纯数据（保持浏览器包零 node 依赖）。 */
  templateInstances: readonly TemplateInstance[];
  templateErrors: readonly string[];
  /** 教学主线：模型图在上下文装配处一次推出，页面只读结论，不自己读盘（保持页面模块浏览器安全）。 */
  learningJourney: LearningJourney;
  liveModelOverview: LiveModelOverview;
  /** 全量模型图与共址实现声明：上下文装配处一次读盘，页面模块只消费纯数据（保持浏览器包零 node 依赖）。 */
  modelGraph?: ModelGraph;
  modelRealizations?: readonly ModelRealizationEntry[];
  /** 布局维度矩阵：外壳能否装下某套分区的三态结论，装配处一次算出，页面只画。 */
  layoutCarriage?: LayoutCarriage;
  /**
   * 布局的真实消费者台账：现算，只在真的要看它时跑（资产中心的布局视图）。
   * 走上下文注入而不是让页面 import 台账模块——页面模块同时会被打进浏览器包，
   * 台账要遍历注册表、装载页面，那是 Node 专属能力（`node:fs` 一进来浏览器包就废）。
   */
  layoutConsumers?: () => Promise<LayoutConsumers>;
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
  view(data: Data): unknown;
}

export interface ModuleRoutePage<Data = unknown> extends ModuleRouteView<Data> {
  title: string;
  /** 标题随数据变化时由 `load` 结果推导（页签、文档标题与页面头共用同一份事实）。 */
  titleOf?(data: Data): string;
  load(ctx: AppContext, params?: Readonly<Record<string, string>>): Data | Promise<Data>;
  view(data: Data): unknown;
  /** 该页内容区分区；省略即单栏。主从/双栏必须显式声明，外壳据此切格。 */
  layout?: PageLayoutId;
  /** 该页要用哪些插入点、各放什么形态的内容；声明了非单栏分区时必须给，装配期校验。 */
  insertions?: readonly PageInsertion[];
  /** 分区随数据变化时用它（与 `titleOf` 同一形状）：返回 undefined 即回落到 `layout`。 */
  layoutOf?(data: Data): PageLayoutId | undefined;
  /** 插入点随数据变化时的取值；缺省用 `insertions`。 */
  insertionsOf?(data: Data): readonly PageInsertion[] | undefined;
  /**
   * 每个插入点放什么内容：键必须是本页 `insertions` 里声明过的点。
   * 主区内容由 `view` 承载，不在这里给；装配器按分区声明的「点 → 区」把内容放到位。
   */
  insertionContent?(data: Data): Readonly<Record<string, unknown>>;
  /**
   * 分区按数据决定时，哪些参数能代表它：台账据此点数（如「组件详情」用某个组件 id）。
   * 缺省用 `states` 的参数，再缺省用无参；页面自己最清楚哪组参数走到哪个分区。
   */
  layoutSamples?(ctx: AppContext): readonly Readonly<Record<string, string>>[];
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
  /** 页面声明的内容区分区；省略即单栏。 */
  layout?: PageLayoutId;
  /** 页面声明要用的插入点；与 `layout` 一起在装配期校验。 */
  insertions?: readonly PageInsertion[];
  /** 插入点内容（键 = 插入点 id）；主区内容在 `view` 里，不在这里。 */
  contents?: Readonly<Record<string, unknown>>;
}

/**
 * 右浮层内容（与页面同一形态）：`load` 在服务端求值，`view` 两端共用。
 * 客户端按 `kind` 登记同一份视图，因此浮层也不再走 HTML 字符串。
 */
export interface ModuleOverlay<Data = unknown> {
  title: string;
  titleOf?(data: Data): string;
  load(ctx: AppContext, kind: string, resourceId: string): Data | null;
  view(data: Data): unknown;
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
