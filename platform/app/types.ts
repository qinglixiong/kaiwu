/** Kaiwu 统一应用骨架（第二层）共享类型：只描述装配契约，不包含任何业务模块实现。 */
import type { ReactNode } from 'react';
import type { ModuleRegistration, NavigationMode, NavigationSectionDef } from '../public/contracts/navigation/contract.d.ts';
import type { ShowcaseCatalogView } from './showcase/index.ts';
import type { AssetProjection } from './showcase/projection.ts';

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

export interface AppContext {
  generatedAt: string;
  mode: ShellMode;
  workspace: AppWorkspace | null;
  /** 非开发态资源根（发布包 resources/）；缺省时模板/Profile/资产目录按仓库相对位置读取。 */
  resourcesRoot?: string;
  profiles: AppProfile[];
  catalog: AppCatalogEntry[];
  /** 资产体验中心：按资产 manifest.preview 汇总的只读预览视图（不暴露渲染函数）。 */
  showcase: ShowcaseCatalogView[];
  /** 资产中心声明投影：槽位、外壳、组件、主题与契约均直接读取平台现行声明文件。 */
  projection: AssetProjection;
  studioDrafts: AppStudioDraft[];
  pendingStudioDrafts: AppPendingStudioDraft[];
  tasks: { running: number; failed: number; pendingConfirmations: number };
  runtime: { connection: 'online' | 'connecting' | 'offline' | 'unknown'; lastSeenAt?: string };
  sync: { state: 'synced' | 'syncing' | 'queued' | 'conflict' | 'stale' | 'offline'; lastSyncedAt?: string; pendingChanges?: number };
  health: { state: 'healthy' | 'degraded' | 'down' };
}

/** 模块页面结果：新代码返回框架节点（react），迁移期旧代码仍可返回 HTML 字符串（html）。 */
export interface ModulePageResult {
  title: string;
  /** 新代码可返回框架节点；迁移期保留 html 作为 `/api/page` 片段输出。 */
  react?: ReactNode;
  html: string;
}

/** 第三层业务模块通过该接口挂载到统一应用骨架：只贡献注册项、页面内容与可选 Overlay 内容。 */
export interface KaiwuModule {
  registration: ModuleRegistration;
  /** 可选：按当前上下文生成动态导航分区（如资产中心按真实目录生成局部导航树）；缺省使用 registration.navigation。 */
  navigationFor?: (ctx: AppContext) => readonly NavigationSectionDef[];
  pages: Record<string, (ctx: AppContext, params?: Readonly<Record<string, string>>) => ModulePageResult>;
  /** 可选：为当前模块的资源提供 Overlay 内容（如项目详情检查器）。 */
  overlay?: (ctx: AppContext, kind: string, resourceId: string) => ModulePageResult | null;
}
