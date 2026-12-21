/**
 * 驾驶舱领域服务：业务规则 + 端口注入，不认识 memory/http/sql 是哪个电器。
 * 人（界面）与 AI（接口 / CLI）共用这一个服务——同一套规则，两个入口。
 * 以"项目"为中心：登记身份 + 作业流程（状态/任务/租约/决策/协作/日志）+ 简报（接续中枢）。
 * 组合根：项目管理与作业流在本文件，资源/帮助/信息流水/交付物按领域拆到 services/* 后合并为一个服务。
 */

import type { DataSource } from '@kernel/ports/data-source.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { Clock } from '@kernel/ports/clock.ts'
import type { Logger } from '@kernel/ports/logger.ts'
import { SERVICE_CAPABILITIES, type AdapterCatalog, type AdapterDescriptor } from '@kernel/ports/service-adapter.ts'
import { createProject, encodeRuntimeId, type NewProjectInput } from '../domain/project.ts'
import { randomBytes } from '@kernel/defaults/random.ts'
import { assertMoveTask, createTask, type NewTaskInput } from '../domain/task.ts'
import {
  acquireLease,
  detectHolder,
  isLeaseActive,
  releaseLease,
  renewLease,
  STALE_MS,
  takeOverLease,
} from '../domain/lease.ts'
import { createDecision, nextDecisionNumber, type NewDecisionInput } from '../domain/decision.ts'
import { createInitialStatus, statusId, updateStatus, type StatusPatch } from '../domain/status.ts'
import { checkinWorkspace, isWorkspaceStale, markLeft, type CheckinInput } from '../domain/workspace.ts'
import type { NewServiceInput, ServicePatch } from '../domain/config.ts'
import type { RuntimeConfigSource } from './config-provider.ts'
import type { HelpCheckRun } from '../domain/help-checks.ts'
import type { NewCredentialInput, CredentialView } from '../domain/credential.ts'
import type { NewHelpDocInput } from '../domain/helpdoc.ts'
import type { HelpAtomNode, NewHelpAtomInput } from '../domain/helpatom.ts'
import type { HelpScopeInfo } from '../domain/help-scopes.ts'
import type { NewControlPlaneInput } from '../domain/controlplane.ts'
import type { TableViewPrefs } from '@kernel/domain/table-view.ts'
import type { LedgerGroupQuery, LedgerGroupResult, LedgerKeysResult, LedgerPageQuery, LedgerPageResult, LedgerQuery, NewLedgerInput } from '../domain/ledger.ts'
import type {
  Artifact,
  Brief,
  ClaimResult,
  ConfigEntry,
  ConfigItem,
  ControlPlane,
  Credential,
  CredentialLevel,
  CurrentStatus,
  Decision,
  HelpAtom,
  HelpDoc,
  LedgerCategoryReg,
  LedgerCategoryView,
  LedgerEntry,
  LedgerStatus,
  Lease,
  LogEntry,
  NewArtifact,
  ProgressEntry,
  ProgressType,
  Project,
  ProjectConfig,
  UserTableViewRecord,
  ProjectOverview,
  ProjectServiceView,
  RuntimeConfigPayload,
  RuntimeIndex,
  ServiceBinding,
  ServiceHistory,
  ServiceSecret,
  Task,
  TaskStatus,
  Workspace,
} from '../domain/types.ts'
import { createResourceService } from './services/resources.ts'
import { createHelpService } from './services/help.ts'
import { createLedgerService } from './services/ledger.ts'
import { createArtifactService } from './services/artifacts.ts'
import { createViewsService } from './services/table-views.ts'

export interface DashboardDeps {
  projects: DataSource<Project>
  tasks: DataSource<Task>
  leases: DataSource<Lease>
  decisions: DataSource<Decision>
  statuses: DataSource<CurrentStatus>
  workspaces: DataSource<Workspace>
  logs: DataSource<LogEntry>
  services: DataSource<ServiceSecret>
  /** 服务登记历史（004：追加留痕，谁改的/何时/改前值） */
  serviceHistory: DataSource<ServiceHistory>
  /** 旧版项目↔服务关联：已废弃，仅兼容旧测试注入，不再读写 */
  bindings?: DataSource<ServiceBinding>
  /** 运行配置行（project_configs：一行一条） */
  configs: DataSource<ConfigEntry>
  /** 旧版独立凭据表：已合并进项目服务，保留兼容字段但不再是主路径 */
  credentials?: DataSource<Credential>
  /** 开发过程进展记录（开工声明/修改登记/进展/交接） */
  progress?: DataSource<ProgressEntry>
  helpdocs: DataSource<HelpDoc>
  /** 帮助原子树（Turso 真表）；缺省时用内存降级，公开接口回落到默认种子 */
  helpAtoms?: DataSource<HelpAtom>
  /** 帮助方面最近一次架构门禁检查记录（可选；脚本写入，页面只读） */
  helpChecks?: DataSource<HelpCheckRun>
  controlplanes: DataSource<ControlPlane>
  /** 运行凭证索引：id = runtimeId → 项目内部键 */
  runtimeIds: DataSource<RuntimeIndex>
  /** 信息流水（追加式台账）：任何信息一张表，登记与检索走这里 */
  ledger: DataSource<LedgerEntry>
  /** 类别注册表（005：首次出现自动登记，视图/检索从这里驱动） */
  ledgerCategories: DataSource<LedgerCategoryReg>
  /** 专家交付物登记（黑板制品区的运行时承接） */
  artifacts: DataSource<Artifact>
  /** 用户表格视图偏好（按账号跨设备同步）；测试夹具可省，生产装配必给 */
  tableViews?: DataSource<UserTableViewRecord>
  ids: IdGenerator
  clock: Clock
  logger?: Logger
  /** 随机字节；缺省用内核默认实现 */
  random?: (n: number) => Uint8Array
  configSource?: RuntimeConfigSource
  /** 敏感动作审计（凭据明文取用等）；由壳注入写 audit_log，失败不阻断 */
  audit?: (action: string, label: string) => Promise<void>
  /** 服务适配器目录：仅用于识别并隐藏 attrs.config 中的密钥字段 */
  adapterCatalog?: AdapterCatalog
}

export interface TaskPatch {
  goal?: string
  face?: Task['face']
  scope?: string
  boundary?: string
  branch?: string
  resources?: string
  dependsOn?: string[]
  acceptance?: string
  nextStep?: string
  status?: TaskStatus
  holder?: string
  /** 任务被持有时需带有效租约编号；旧编号拒绝 */
  leaseToken?: number
  /** 人工强制修改（需先显式释放或改派；仅界面/人工操作使用） */
  force?: boolean
  /** 执行者（会话/设备），用于自动进展记录 */
  actor?: string
  /** 内部收尾流程使用：不自动追加状态变更记录，由调用方写统一的交接记录 */
  noAutoProgress?: boolean
}

export interface NewProgressInput {
  type: ProgressType
  actor: string
  taskId?: string
  content: string
  nextStep?: string
  leaseToken?: number
}


/** 一句话开工：有 goal 就建任务并领取；没 goal 自动领一个就绪任务，没有就按当前状态的下一步建并领取 */
export interface StartWorkInput {
  actor: string
  goal?: string
  scope?: string
}
export interface StartWorkResult extends ClaimResult {
  task: Task
  created: boolean
  source: 'goal' | 'task' | 'next'
}
/** 收尾交接：完成当前任务、更新项目当前状态（进展 + 下一步）、自动写交接记录并释放预约 */
export interface FinishWorkInput {
  actor: string
  token?: number
  summary?: string
  nextStep?: string
  next?: string
}

/**
 * 服务面的 RPC 方法清单（项目自己维护）：服务端组合根经生成物消费，不再手抄方法名。
 * 新增服务方法时在这里同步登记，rpc 通道即可直达。
 */
export const DASHBOARD_RPC_METHODS = [
  'registerProject', 'getProject', 'findProject', 'findProjectByRuntimeId', 'rotateRuntimeId',
  'archiveProject', 'restoreProject',
  'listProjects', 'listArchivedProjects', 'listOverviews', 'brief', 'workbench',
  'getStatus', 'reportProgress', 'createTask', 'getTask', 'listTasks', 'listActiveTasks', 'updateTask',
  'claim', 'renewLease', 'release', 'forceReleaseTask', 'startWork', 'finishWork', 'addProgress', 'listProgress',
  'addDecision', 'listDecisions', 'checkin', 'checkout',
  'listWorkspaces', 'log', 'listLogs',
  'listProjectServices', 'listAllProjectServices', 'registerProjectService', 'updateProjectService',
  'removeProjectService', 'listServiceHistory', 'listDueServices', 'getServiceReferences', 'revealProjectServiceSecret',
  'getProjectConfig', 'setConfigItem', 'removeConfigItem', 'buildConfig', 'resolveRuntime',
  'upsertHelpDoc', 'getHelpDoc',
  'listHelpAtoms', 'upsertHelpAtom', 'moveHelpAtom', 'removeHelpAtom', 'getHelpTree',
  'upsertControlPlane', 'listControlPlanes', 'getControlPlane',
  'addLedgerCategory', 'appendLedger', 'searchLedger', 'listLedgerCategories', 'setLedgerRule', 'sweepLedger',
  'setLedgerStatus', 'replyLedger', 'ledgerStats', 'updateLedgerCategory',
  'searchLedgerPage', 'searchLedgerGroups', 'searchLedgerKeys',
  'registerArtifact', 'listArtifacts', 'artifactChain', 'hasAudit',
  'getTableViewSync', 'saveTableViewSync',
] as const

/** 项目工作台首屏聚合：一次请求拿全工作协作与服务配置，避免前端并发打 8 个云函数。 */
export interface WorkbenchData {
  project: Project
  brief: Brief
  services: ProjectServiceView[]
  config: ProjectConfig
  tasks: Task[]
  progress: ProgressEntry[]
  decisions: Decision[]
  capabilities: readonly { key: string; label: string; description: string }[]
  adapters: AdapterDescriptor[]
}

export interface DashboardService {
  // 项目登记
  registerProject(input: NewProjectInput): Promise<Project>
  getProject(id: string): Promise<Project | null>
  /** 按项目标识或项目名称查（AI 接口按"项目名称"查） */
  findProject(nameOrId: string): Promise<Project | null>
  /** 按运行凭证（runtimeId）查：运行面 O(1) 命中，索引里没有就是无效凭证 */
  findProjectByRuntimeId(runtimeId: string): Promise<Project | null>
  /** 换运行凭证：写新索引、删旧索引，旧凭证立即失效 */
  rotateRuntimeId(projectId: string): Promise<Project>
  /** 归档：软删保留全部子表（流水/交付物/历史都在），默认列表与运行面立即不再认它 */
  archiveProject(projectId: string): Promise<Project>
  /** 解除归档：换发一枚新运行凭证（旧凭证在归档时就已失效），返回值含真凭证一次 */
  restoreProject(projectId: string): Promise<Project>
  /** 项目清单；`ids` 为数据范围裁剪（缺省 = 全量，由策略决定，服务不认角色） */
  listProjects(ids?: readonly string[]): Promise<Project[]>
  /** 已归档项目（只读档案位）：归档不是消失，需要能看见、能解除 */
  listArchivedProjects(): Promise<Project[]>
  /** 列表页总览：一次拿到每个项目的状态、活跃任务/工作区与最后活动 */
  listOverviews(): Promise<ProjectOverview[]>
  /** 工作台首屏聚合：项目、简报、任务、进展、决策、服务、运行配置、适配器目录 */
  workbench(projectId: string): Promise<WorkbenchData>
  // 简报（随处可续核心：一次拿全接续所需）
  brief(projectId: string): Promise<Brief>
  // 当前状态
  getStatus(projectId: string): Promise<CurrentStatus>
  reportProgress(projectId: string, patch: StatusPatch): Promise<CurrentStatus>
  // 任务卡
  createTask(input: NewTaskInput): Promise<Task>
  getTask(id: string): Promise<Task | null>
  listTasks(projectId: string): Promise<Task[]>
  listActiveTasks(projectId: string): Promise<Task[]>
  /** 推进任务（状态迁移走状态机；有有效租约时必须带匹配租约编号；完成/归档时清持有者） */
  updateTask(id: string, patch: TaskPatch): Promise<Task>
  // 租约（多会话防打架）
  claim(taskId: string, holderClues: { explicit?: string; tool?: string; host?: string }): Promise<ClaimResult>
  renewLease(taskId: string, leaseToken: number, ttlMs?: number): Promise<Lease>
  release(taskId: string, holderClues: { explicit?: string; tool?: string; host?: string }): Promise<void>
  forceReleaseTask(taskId: string, by?: string): Promise<void>
  /** 一句话开工 */
  startWork(projectId: string, input: StartWorkInput): Promise<StartWorkResult>
  /** 收尾交接 */
  finishWork(taskId: string, input: FinishWorkInput): Promise<{ task: Task; status: CurrentStatus }>
  // 进展记录（只增不改）
  addProgress(projectId: string, input: NewProgressInput): Promise<ProgressEntry>
  listProgress(projectId: string, limit?: number): Promise<ProgressEntry[]>
  // 决策
  addDecision(projectId: string, input: NewDecisionInput): Promise<Decision>
  listDecisions(projectId: string): Promise<Decision[]>
  // 工作区（多设备协作）
  checkin(projectId: string, input: Omit<CheckinInput, 'projectId'>): Promise<Workspace>
  checkout(projectId: string, workspaceId: string): Promise<Workspace>
  listWorkspaces(projectId: string): Promise<Workspace[]>
  // 日志
  log(projectId: string, holder: string, message: string, extra?: { progress?: string; next?: string }): Promise<void>
  listLogs(projectId: string, limit?: number): Promise<LogEntry[]>
  // 项目服务（含凭据）：项目子表，列表一律脱敏
  registerProjectService(projectId: string, input: NewServiceInput, by?: string): Promise<ProjectServiceView>
  listProjectServices(projectId: string): Promise<ProjectServiceView[]>
  listAllProjectServices(): Promise<ProjectServiceView[]>
  /** 运行面内部用：取原始服务（含密钥），不暴露到 RPC 白名单 */
  listServicesRaw(projectId: string): Promise<ServiceSecret[]>
  updateProjectService(id: string, patch: ServicePatch, by?: string): Promise<ProjectServiceView>
  removeProjectService(id: string, by?: string): Promise<void>
  getServiceReferences(serviceId: string): Promise<string[]>
  revealProjectServiceSecret(projectId: string, id: string): Promise<{ id: string; name: string; kind: string; value: string }>
  /** 兼容旧调用（内部/测试）：返回脱敏列表，可按项目过滤 */
  listServices(projectId?: string): Promise<ProjectServiceView[]>
  /** 兼容旧调用：返回原始服务（不含密钥脱敏），不在 RPC 白名单 */
  registerService(input: NewServiceInput & { projectId?: string }): Promise<ServiceSecret>
  updateService(id: string, patch: ServicePatch, by?: string): Promise<ServiceSecret>
  removeService(id: string, by?: string): Promise<void>
  /** 某服务的变更历史（最新在前）：可回答"改过什么" */
  listServiceHistory(serviceId: string): Promise<ServiceHistory[]>
  /** 状态时效（004）：已过期 + 7 天内将到期（已软删不参与） */
  listDueServices(projectId?: string): Promise<{ expired: ProjectServiceView[]; expiringSoon: ProjectServiceView[] }>
  // 项目配置（运行配置项按服务 id 引用或直写值）
  getProjectConfig(projectId: string): Promise<ProjectConfig>
  setConfigItem(projectId: string, item: ConfigItem): Promise<ProjectConfig>
  removeConfigItem(projectId: string, key: string): Promise<ProjectConfig>
  /** 下发产物：配置项 → 运行面载荷（配置 + 到期 + 缓存/宽限，全由服务端给） */
  buildConfig(projectId: string): Promise<RuntimeConfigPayload>
  /** 用运行凭证换项目：命中返回项目与是否过期，未命中返回 null */
  resolveRuntime(runtimeId: string): Promise<{ project: Project; expired: boolean } | null>
  // 凭据（分级受控下发）
  registerCredential(input: NewCredentialInput): Promise<Credential>
  /** 按 scope 取凭据列表视图：一律脱敏（明文只走 revealCredential） */
  listCredentials(scope?: string, level?: CredentialLevel): Promise<CredentialView[]>
  rotateCredential(id: string, value: string): Promise<Credential>
  /** 按口令取凭据明文（每次取用写审计；无明文拒绝） */
  revealCredential(idOrName: string): Promise<{ id: string; name: string; kind: string; level: CredentialLevel; value: string }>
  // 帮助文档（公开可读内容）
  upsertHelpDoc(input: NewHelpDocInput & { id?: string }): Promise<HelpDoc>
  getHelpDoc(scope?: string): Promise<HelpDoc | null>
  // 帮助原子树（全局一份，可单条寻址；人经界面读写、AI 经公开 API 读）
  listHelpAtoms(): Promise<HelpAtom[]>
  upsertHelpAtom(input: Omit<NewHelpAtomInput, 'order'> & { id?: string; order?: number }): Promise<HelpAtom>
  moveHelpAtom(id: string, patch: { parentId?: string | null; order?: number }): Promise<HelpAtom>
  removeHelpAtom(id: string): Promise<void>
  getHelpTree(): Promise<{ scopes: readonly HelpScopeInfo[]; atoms: HelpAtom[]; tree: HelpAtomNode[]; checkRun: HelpCheckRun | null }>
  // 控制面登记（任何项目共用）
  upsertControlPlane(input: NewControlPlaneInput & { id?: string }): Promise<ControlPlane>
  listControlPlanes(): Promise<ControlPlane[]>
  getControlPlane(nameOrId: string): Promise<ControlPlane | null>
  // 信息流水（追加式台账：登记即落库，检索按类别/主体/关键词）
  /** 登记类别（说明必填 = 协作契约）；重名拒绝 */
  addLedgerCategory(name: string, description: string): Promise<LedgerCategoryReg>
  /** 修订类别说明（契约演化：名字是身份不可改，只动说明与 updatedAt；计数/时间不动）；类别未登记或说明为空拒绝 */
  updateLedgerCategory(name: string, description: string): Promise<LedgerCategoryReg>
  /** 登记流水（按项目：projectId 必填且项目必须存在，全局信息挂内置 global；类别必须先登记，未知类别拒绝并返回指引） */
  appendLedger(input: NewLedgerInput, by?: string): Promise<LedgerEntry>
  /** 检索流水：按项目/类别/状态/主体/关键词过滤，结果带 categoryName */
  searchLedger(query: LedgerQuery): Promise<(LedgerEntry & { categoryName: string })[]>
  /** 台账表格服务端分页查询：过滤/关键字/多键排序/偏移翻页/总数 */
  searchLedgerPage(query: LedgerPageQuery): Promise<LedgerPageResult>
  /** 台账表格服务端分组查询：组内排序、组键游标翻页、组不拆页 */
  searchLedgerGroups(query: LedgerGroupQuery): Promise<LedgerGroupResult>
  /** 当前条件命中的全部流水 id（只回 id，用于服务端全选结果） */
  searchLedgerKeys(query: LedgerQuery): Promise<LedgerKeysResult>
  /** 类别注册表：视图与检索的驱动源（含说明/计数/规则/首末时间）；projectId 缺省 = 全项目聚合 */
  listLedgerCategories(projectId?: string): Promise<LedgerCategoryView[]>
  /** 给已登记的类别绑/解绑清理规则（rule = null 解绑）；类别不存在拒绝 */
  setLedgerRule(category: string, rule: { kind: 'count' | 'days'; value: number } | null): Promise<LedgerCategoryReg>
  /** 规则清扫：对所有绑了规则的类别执行一遍（days 类规则不依赖写入也会触发） */
  sweepLedger(): Promise<{ removed: number }>
  /** 状态推进（协作闭环：open→doing→done 单向）；条目不存在拒绝，无状态条目从 open 起步 */
  /** 按 id 读一条流水（范围校验用；不存在返回 null） */
  getLedgerEntry(id: string): Promise<LedgerEntry | null>
  setLedgerStatus(id: string, status: string): Promise<LedgerEntry>
  /** 跟进/回复：以"协作留言"类别追加新条目并挂 refId 指向原条（继承原条所属项目）；原条或类别不存在拒绝 */
  replyLedger(refId: string, input: { summary: string; content?: string }, by?: string): Promise<LedgerEntry>
  /** 类别 × 状态统计（工作视图驱动源，按项目过滤；projectId 缺省 = 全项目） */
  ledgerStats(projectId?: string): Promise<Record<string, { open: number; doing: number; done: number; total: number }>>
  /** 登记一份专家交付物（引用 + 摘要，全文在 uri 指向的位置） */
  registerArtifact(input: NewArtifact): Promise<Artifact>
  /** 按项目列交付物（可按角色 / 类型过滤） */
  listArtifacts(projectId: string, filter?: { role?: string; kind?: string }): Promise<Artifact[]>
  /** 回放：从一份交付物沿前置引用追溯到源头 */
  artifactChain(rootId: string): Promise<Artifact[]>
  /** 项目是否已有终审通过的证据包 */
  hasAudit(projectId: string): Promise<boolean>
  // 用户表格视图跨设备同步（ownerId 由服务端根据登录主体注入，调用方无需传）
  getTableViewSync(storageKey: string, ownerId?: string): Promise<TableViewPrefs | null>
  saveTableViewSync(storageKey: string, prefs: TableViewPrefs, ownerId?: string): Promise<TableViewPrefs>
}

export function createDashboardService(deps: DashboardDeps): DashboardService {
  const { projects, tasks, leases, decisions, statuses, workspaces, logs, runtimeIds, ids, clock, logger } = deps
  const progress = deps.progress
  /** 随机字节：正式运行取系统随机；测试可注入固定序列 */
  const random = deps.random ?? randomBytes

  /** 每个项目保留最近多少条日志（写入时惰性清理，不依赖定时任务） */
  const LOG_KEEP = 100

  async function rawProject(projectId: string): Promise<Project> {
    const p = await projects.get(projectId)
    if (!p) throw new Error(`项目不存在：${projectId}`)
    return p
  }

  /** 写路径统一入口：归档 = 只读，除非显式 rawProject（仅归档/解除归档自身用） */
  async function requireProject(projectId: string): Promise<Project> {
    const p = await rawProject(projectId)
    if (p.archivedAt) throw new Error('项目已归档（只读）：要改动先解除归档')
    return p
  }

  /**
   * 对外项目视图：运行凭证（runtimeId）是**秘密**，只发给运行面持有者，
   * 任何经会话/令牌读到的项目对象都必须剥掉；否则成员能用它换到该项目的运行配置与密钥。
   */
  function publicProject(project: Project): Project {
    // 空串 = 对该调用者不提供运行凭证（真实凭证只在 register/rotate 的返回值里出现一次）。
    return { ...project, runtimeId: '' }
  }

  async function readStatus(projectId: string): Promise<CurrentStatus> {
    const s = await statuses.get(statusId(projectId))
    if (!s) return createInitialStatus(projectId, clock)
    // 只暴露当前口径字段（旧数据里可能还残留 phase，读取时收口，不再下发）
    return { id: s.id, projectId: s.projectId, summary: s.summary, next: s.next, updatedAt: s.updatedAt }
  }

  /** 自动进展记录（流程自动留痕：领取/更新/释放/交接，不要求人手工填） */
  async function autoProgress(projectId: string, actor: string, type: ProgressType, content: string, extra?: { taskId?: string; nextStep?: string; leaseToken?: number }): Promise<void> {
    if (!progress) return
    const who = actor.trim()
    const text = content.trim()
    if (!who || !text) return
    await progress.save({ id: ids.newId(), projectId, at: clock.now(), actor: who, type, taskId: extra?.taskId, nextStep: extra?.nextStep, leaseToken: extra?.leaseToken, content: text })
  }

  async function readActiveTasks(projectId: string): Promise<Task[]> {
    const page = await tasks.list({
      where: { projectId },
      orderBy: { field: 'updatedAt', direction: 'desc' },
    })
    return page.rows.filter((t) => t.status !== 'archived' && t.status !== 'done')
  }

  async function readWorkspaces(projectId: string): Promise<Workspace[]> {
    const page = await workspaces.list({ where: { projectId } })
    return page.rows.filter((w) => !isWorkspaceStale(w, clock.now()))
  }

  async function readLogs(projectId: string, limit = 20): Promise<LogEntry[]> {
    // 必须先在端口侧按项目过滤，再取 limit；否则别的项目的日志会挤占本项目的名额。
    const page = await logs.list({
      where: { projectId },
      orderBy: { field: 'at', direction: 'desc' },
    })
    return page.rows.filter((l) => l.projectId === projectId).slice(0, limit)
  }

  async function readProgress(projectId: string, limit = 50): Promise<ProgressEntry[]> {
    if (!progress) return []
    const page = await progress.list({ where: { projectId }, orderBy: { field: 'at', direction: 'desc' } })
    return page.rows
      .filter((e) => e.projectId === projectId)
      .sort((a, b) => b.at - a.at)
      .slice(0, limit)
  }

  async function readDecisions(projectId: string, limit = 50): Promise<Decision[]> {
    const page = await decisions.list({ where: { projectId }, orderBy: { field: 'dec', direction: 'desc' } })
    return page.rows
      .filter((d) => d.projectId === projectId)
      .sort((a, b) => b.dec - a.dec)
      .slice(0, limit)
  }

  function scopeTokens(task: Task): Set<string> {
    const text = [task.scope, task.boundary].filter(Boolean).join(',')
    const raw = text.split(/[\s,，;；、|/]+/).map((x) => x.trim().toLowerCase()).filter((x) => x.length >= 2)
    return new Set(raw)
  }

  function overlapWarnings(task: Task, others: readonly Task[]): string[] {
    const mine = scopeTokens(task)
    if (!mine.size) return []
    const warnings: string[] = []
    for (const other of others) {
      if (other.id === task.id) continue
      const theirs = scopeTokens(other)
      const shared = [...mine].filter((x) => theirs.has(x))
      if (!shared.length) continue
      warnings.push(`与任务「${other.goal}」${other.holder ? `（持有者 ${other.holder}）` : ''}工作范围重叠：${shared.slice(0, 4).join('、')}`)
    }
    return warnings.slice(0, 3)
  }

  async function lookupByRuntimeId(runtimeId: string): Promise<Project | null> {
    const key = runtimeId.trim()
    if (!key) return null
    const hit = await runtimeIds.get(key)
    if (!hit) return null
    const p = await projects.get(hit.projectId)
    return p && !p.archivedAt ? p : null
  }

  const resource = createResourceService({
    services: deps.services,
    serviceHistory: deps.serviceHistory,
    configs: deps.configs,
    credentials: deps.credentials,
    controlplanes: deps.controlplanes,
    adapterCatalog: deps.adapterCatalog,
    configSource: deps.configSource,
    ids,
    clock,
    logger,
    audit: deps.audit,
    requireProject,
    lookupByRuntimeId,
  })
  const help = createHelpService({
    helpdocs: deps.helpdocs,
    helpAtoms: deps.helpAtoms,
    helpChecks: deps.helpChecks,
    ids,
    clock,
  })
  const ledger = createLedgerService({
    ledger: deps.ledger,
    ledgerCategories: deps.ledgerCategories,
    ids,
    clock,
    logger,
    requireProject,
  })
  const artifacts = createArtifactService({ artifacts: deps.artifacts, ids, clock })
  const views = createViewsService({ tableViews: deps.tableViews, clock })

  return {
    // ---------- 项目登记 ----------
    async registerProject(input) {
      // 名称是人找回项目的唯一线索，必须唯一；重名直接拒，不猜。
      const name = input.name.trim()
      const existing = input.id ? await projects.get(input.id) : null
      if (existing) {
        // 带已登记标识再登记 = 更新基础档案（简介/仓库），运行凭证与状态不动
        if (input.expectedUpdatedAt != null && existing.updatedAt !== input.expectedUpdatedAt) {
          throw new Error(`项目已被他人修改（当前版本 ${existing.updatedAt}，你读到的是 ${input.expectedUpdatedAt}）：请刷新后重试`)
        }
        if (existing.archivedAt) throw new Error('项目已归档（只读）：要改动先解除归档')
        const clash = (await projects.list()).rows.find((p) => p.name === name && p.id !== existing.id)
        if (clash) throw new Error(`项目名称已被占用：${name}（已有项目 ${clash.id}）`)
        const saved: Project = {
          ...existing,
          name,
          summary: input.summary ?? existing.summary,
          repo: input.repo ?? existing.repo,
          updatedAt: clock.now(),
        }
        await projects.save(saved)
        logger?.info('更新项目档案', { id: saved.id, name: saved.name })
        return saved
      }
      const sameName = (await projects.list()).rows.find((p) => p.name === name)
      if (sameName) throw new Error(`项目名称已被占用：${name}（已有项目 ${sameName.id}）`)

      const runtimeId = encodeRuntimeId(random(32))
      const p = createProject({ clock, ids }, { ...input, runtimeId })
      await projects.save(p)
      await runtimeIds.save({ id: runtimeId, projectId: p.id, createdAt: clock.now() })
      // 当前状态与项目配置都是项目下的单例：登记时即落库，各会话读到的一致。
      await statuses.save(createInitialStatus(p.id, clock))
      logger?.info('登记项目', { id: p.id, name: p.name })
      // 登记/轮换是管理员动作（projects.manage + 审计）：这里把运行凭证交回一次，之后所有读接口都不再返回。
      return p
    },
    async archiveProject(projectId) {
      const p = await rawProject(projectId)
      if (p.archivedAt) throw new Error('项目已归档，无需重复归档')
      const at = clock.now()
      const saved = { ...p, archivedAt: at, updatedAt: at }
      // 顺序写两步：即便索引删除失败，凭证解析侧也已按 archivedAt 兜底拒绝，不会出现"归档还能用"
      await projects.save(saved)
      if (p.runtimeId) await runtimeIds.remove(p.runtimeId)
      logger?.info('归档项目', { id: p.id, name: p.name })
      return publicProject(saved)
    },
    async restoreProject(projectId) {
      const p = await rawProject(projectId)
      if (!p.archivedAt) throw new Error('项目未归档，无需解除')
      const runtimeId = encodeRuntimeId(random(32))
      const saved = { ...p, archivedAt: undefined, runtimeId, updatedAt: clock.now() }
      await projects.save(saved)
      await runtimeIds.save({ id: runtimeId, projectId: p.id, createdAt: clock.now() })
      logger?.info('解除项目归档', { id: p.id })
      return saved
    },
    async getProject(id) {
      const found = await projects.get(id)
      return found ? publicProject(found) : null
    },
    async findProjectByRuntimeId(runtimeId) {
      return lookupByRuntimeId(runtimeId)
    },
    async rotateRuntimeId(projectId) {
      const p = await requireProject(projectId)
      const next = encodeRuntimeId(random(32))
      await runtimeIds.save({ id: next, projectId: p.id, createdAt: clock.now() })
      // 旧凭证当场失效：删索引即可，项目内部键不变，数据一条不动。
      if (p.runtimeId && p.runtimeId !== next) await runtimeIds.remove(p.runtimeId)
      const saved = { ...p, runtimeId: next, updatedAt: clock.now() }
      await projects.save(saved)
      logger?.info('更换运行凭证', { id: p.id })
      return saved
    },
    async findProject(nameOrId) {
      const byId = await projects.get(nameOrId)
      if (byId) return byId
      // 运行凭证也是项目句柄：项目只存一个 ID，开发面接口同样认它
      const byRuntime = await lookupByRuntimeId(nameOrId)
      if (byRuntime) return byRuntime
      const matches = (await projects.list()).rows.filter((p) => p.name === nameOrId)
      if (matches.length > 1) throw new Error(`项目名称不唯一：${nameOrId}（请改用项目标识）`)
      return matches[0] ?? null
    },
    async listProjects(ids?: readonly string[]) {
      const page = await projects.list({ orderBy: { field: 'updatedAt', direction: 'desc' } })
      return page.rows
        .filter((p) => !p.archivedAt)
        .filter((p) => (ids ? new Set(ids).has(p.id) : true))
        .map(publicProject)
    },
    async listArchivedProjects() {
      const page = await projects.list({ orderBy: { field: 'updatedAt', direction: 'desc' }, limit: 1000 })
      return page.rows.filter((p) => Boolean(p.archivedAt)).map(publicProject)
    },
    async listOverviews() {
      // 一次取全量再在内存分组：项目数增长时避免"每项目 4 次查询"的 N+1。
      const [page, statusRows, taskRows, wsRows, logRows] = await Promise.all([
        projects.list({ orderBy: { field: 'updatedAt', direction: 'desc' }, limit: 1000 }),
        statuses.list(),
        tasks.list(),
        workspaces.list(),
        logs.list({ orderBy: { field: 'at', direction: 'desc' } }),
      ])
      const statusOf = new Map(statusRows.rows.map((row) => [row.projectId, row]))
      const activeCount = new Map<string, number>()
      for (const task of taskRows.rows) {
        if (task.status === 'archived' || task.status === 'done') continue
        activeCount.set(task.projectId, (activeCount.get(task.projectId) ?? 0) + 1)
      }
      const wsCount = new Map<string, number>()
      for (const ws of wsRows.rows) wsCount.set(ws.projectId, (wsCount.get(ws.projectId) ?? 0) + 1)
      const lastLog = new Map<string, number>()
      for (const log of logRows.rows) {
        if (!lastLog.has(log.projectId)) lastLog.set(log.projectId, log.at)
      }
      return page.rows.filter((project) => !project.archivedAt).map((project) => ({
        project: publicProject(project),
        status: statusOf.get(project.id) ?? createInitialStatus(project.id, clock),
        activeTaskCount: activeCount.get(project.id) ?? 0,
        workspaceCount: wsCount.get(project.id) ?? 0,
        lastLogAt: lastLog.get(project.id),
      }))
    },

    // ---------- 简报（接续中枢） ----------
    async brief(projectId) {
      const project = await requireProject(projectId)
      const [status, activeTasks, ws, recentLogs, recentProgress, recentDecisions] = await Promise.all([
        readStatus(projectId),
        readActiveTasks(projectId),
        readWorkspaces(projectId),
        readLogs(projectId, 10),
        readProgress(projectId, 10),
        readDecisions(projectId, 5),
      ])
      const brief: Brief = {
        project: publicProject(project),
        status,
        activeTasks,
        workspaces: ws,
        recentLogs,
        recentProgress,
        recentDecisions,
        activeSessions: ws,
      }
      return brief
    },

    async workbench(projectId) {
      const project = await requireProject(projectId)
      const [status, taskPage, progressRows, decisionRows, recentWs, recentLogs, rawServices, entries] = await Promise.all([
        readStatus(projectId),
        tasks.list({ where: { projectId }, orderBy: { field: 'updatedAt', direction: 'desc' } }),
        readProgress(projectId, 100),
        readDecisions(projectId, 200),
        readWorkspaces(projectId),
        readLogs(projectId, 10),
        resource.helpers.readRawServices(projectId),
        resource.helpers.readConfigEntries(projectId),
      ])
      const allTasks = taskPage.rows
        .filter((t) => t.projectId === projectId)
        .sort((a, b) => b.updatedAt - a.updatedAt)
      const activeTasks = allTasks.filter((t) => t.status !== 'archived' && t.status !== 'done')
      const brief: Brief = {
        project: publicProject(project),
        status,
        activeTasks,
        workspaces: recentWs,
        recentLogs,
        recentProgress: progressRows.slice(0, 10),
        recentDecisions: decisionRows.slice(0, 5),
        activeSessions: recentWs,
      }
      return {
        project: publicProject(project),
        brief,
        services: rawServices.map((s) => resource.helpers.toServiceView(s, entries)),
        config: resource.helpers.toConfigView(projectId, entries),
        tasks: allTasks,
        progress: progressRows,
        decisions: decisionRows,
        capabilities: SERVICE_CAPABILITIES,
        adapters: deps.adapterCatalog?.descriptors() ?? [],
      }
    },

    // ---------- 当前状态 ----------
    async getStatus(projectId) {
      await requireProject(projectId)
      return readStatus(projectId)
    },
    async reportProgress(projectId, patch) {
      await requireProject(projectId)
      const next = updateStatus(await readStatus(projectId), patch, clock)
      await statuses.save(next)
      logger?.info('更新进度', { projectId, ...patch })
      return next
    },

    // ---------- 任务卡 ----------
    async createTask(input) {
      await requireProject(input.projectId)
      const task = createTask({ ids, clock }, input)
      await tasks.save(task)
      logger?.info('建任务卡', { id: task.id, goal: task.goal })
      return task
    },
    async getTask(id) {
      return tasks.get(id)
    },
    async listTasks(projectId) {
      await requireProject(projectId)
      const page = await tasks.list({ where: { projectId }, orderBy: { field: 'updatedAt', direction: 'desc' } })
      return page.rows.filter((t) => t.projectId === projectId).sort((a, b) => b.updatedAt - a.updatedAt)
    },
    async listActiveTasks(projectId) {
      await requireProject(projectId)
      return readActiveTasks(projectId)
    },
    async updateTask(id, patch) {
      const task = await tasks.get(id)
      if (!task) throw new Error(`任务不存在：${id}`)
      const now = clock.now()
      const held = task.leaseToken != null
      if (patch.leaseToken != null && !held) throw new Error('租约已失效：任务已释放或已收尾，请刷新后重试')
      if (held && !patch.force) {
        if (patch.leaseToken == null) {
          throw new Error(`任务正由 ${task.holder ?? '其他会话'} 持有，请先释放租约或携带有效租约编号`)
        }
        if (patch.leaseToken !== task.leaseToken) {
          throw new Error('租约已失效：任务已被其他会话接管，请刷新后重试')
        }
      }
      if (patch.status && patch.status !== task.status) {
        assertMoveTask(task.status, patch.status)
      }
      const status = patch.status ?? task.status
      const closing = status === 'done' || status === 'archived'
      const holder = closing ? undefined : patch.holder ?? task.holder
      const scope = patch.scope !== undefined
        ? (patch.scope.trim() || undefined)
        : patch.boundary !== undefined
          ? (patch.boundary.trim() || undefined)
          : task.scope ?? task.boundary
      const next: Task = {
        ...task,
        goal: patch.goal?.trim() ?? task.goal,
        face: patch.face ?? task.face,
        scope,
        boundary: patch.boundary ?? task.boundary,
        branch: patch.branch !== undefined ? (patch.branch.trim() || undefined) : task.branch,
        resources: patch.resources !== undefined ? (patch.resources.trim() || undefined) : task.resources,
        dependsOn: patch.dependsOn ?? task.dependsOn,
        acceptance: patch.acceptance !== undefined ? (patch.acceptance.trim() || undefined) : task.acceptance,
        nextStep: patch.nextStep !== undefined ? (patch.nextStep.trim() || undefined) : task.nextStep,
        status,
        holder,
        leaseToken: closing ? undefined : task.leaseToken,
        leaseExpiresAt: closing ? undefined : task.leaseExpiresAt,
        updatedAt: now,
      }
      if (closing) {
        const activeLeases = (await leases.list({ where: { taskId: id } })).rows
          .filter((l) => isLeaseActive(l, now) || l.status === 'active')
        for (const l of activeLeases) await leases.save(releaseLease(l))
      }
      await tasks.save(next)
      if (!patch.noAutoProgress) {
        const actor = patch.actor?.trim() || holder || task.holder || '未知'
        const statusChanged = Boolean(patch.status && patch.status !== task.status)
        const nextChanged = patch.nextStep !== undefined && (patch.nextStep.trim() || undefined) !== task.nextStep
        if (statusChanged) {
          await autoProgress(next.projectId, actor, 'progress', `任务「${next.goal}」状态：${task.status} → ${status}${next.nextStep ? `；下一步：${next.nextStep}` : ''}`, { taskId: id, nextStep: next.nextStep, leaseToken: closing ? undefined : next.leaseToken })
        } else if (nextChanged) {
          await autoProgress(next.projectId, actor, 'progress', `任务「${next.goal}」下一步：${next.nextStep ?? '（清空）'}`, { taskId: id, nextStep: next.nextStep, leaseToken: next.leaseToken })
        }
      }
      logger?.info('更新任务', { id, status })
      return next
    },

    // ---------- 租约（fencing token 防旧会话覆盖新会话） ----------
    async claim(taskId, holderClues) {
      const holder = detectHolder(holderClues)
      const task = await tasks.get(taskId)
      if (!task) throw new Error(`任务不存在：${taskId}`)

      const now = clock.now()
      const all = (await leases.list({ where: { taskId } })).rows.filter((l) => l.taskId === taskId)
      const active = all.filter((l) => isLeaseActive(l, now))
      const other = active.find((l) => l.holder !== holder)
      if (other) throw new Error(`任务已被 ${other.holder} 持有（token ${other.token}）`)

      // token 对同一任务全生命周期单调递增：释放后重新领取也拿更大的 token。
      const lastToken = all.reduce((m, l) => Math.max(m, l.token), 0)
      const nextToken = lastToken + 1
      // 一个任务只留一条 active 租约：旧租约释放；过期租约被新持有者接管时标记 taken-over。
      const previous = all.filter((l) => l.status === 'active').sort((a, b) => b.token - a.token)
      for (const [i, l] of previous.entries()) {
        const takenOver = i === 0 && l.holder !== holder && !isLeaseActive(l, now)
        await leases.save(takenOver ? takeOverLease(l, holder, nextToken) : releaseLease(l))
      }

      const lease = acquireLease({ ids, clock }, STALE_MS[task.status], {
        taskId,
        holder,
        lastToken,
      })
      await leases.save(lease)

      const nextStatus = task.status === 'ready' ? 'doing' : task.status
      if (task.status === 'ready') assertMoveTask(task.status, nextStatus)
      const updatedTask: Task = {
        ...task,
        status: nextStatus,
        holder,
        leaseToken: lease.token,
        leaseExpiresAt: lease.expiresAt,
        updatedAt: now,
      }
      await tasks.save(updatedTask)
      const warnings = overlapWarnings(updatedTask, await readActiveTasks(updatedTask.projectId))
      await autoProgress(updatedTask.projectId, holder, 'start', `领取任务：${updatedTask.goal}`, { taskId, nextStep: updatedTask.nextStep, leaseToken: lease.token })
      const snapshot = await this.brief(updatedTask.projectId)
      logger?.info('领租约', { taskId, holder, token: lease.token })
      return { ...lease, snapshot, warnings }
    },
    async renewLease(taskId, leaseToken, ttlMs) {
      const task = await tasks.get(taskId)
      if (!task) throw new Error(`任务不存在：${taskId}`)
      if (task.leaseToken == null || task.leaseToken !== leaseToken) {
        throw new Error('租约已失效：任务已被其他会话接管，请刷新后重试')
      }
      const now = clock.now()
      if (task.leaseExpiresAt != null && task.leaseExpiresAt <= now) {
        throw new Error('租约已过期，请重新领取')
      }
      const activeLease = (await leases.list({ where: { taskId } })).rows
        .find((l) => l.taskId === taskId && l.status === 'active' && l.token === leaseToken)
      if (!activeLease) throw new Error('租约已失效：找不到对应的有效租约')
      const next = renewLease(activeLease, ttlMs ?? STALE_MS[task.status], clock)
      await leases.save(next)
      await tasks.save({ ...task, leaseExpiresAt: next.expiresAt, updatedAt: now })
      return next
    },
    async release(taskId, holderClues) {
      const holder = detectHolder(holderClues)
      const mine = (await leases.list({ where: { taskId } })).rows.filter(
        (l) => l.taskId === taskId && isLeaseActive(l, clock.now()) && l.holder === holder,
      )
      for (const l of mine) await leases.save(releaseLease(l))
      // 任务上的持有者同步清掉，否则简报会显示"已放租约但还在干"。
      const task = await tasks.get(taskId)
      if (task && (task.holder === holder || (task.leaseToken != null && mine.some((l) => l.token === task.leaseToken)))) {
        await tasks.save({ ...task, holder: undefined, leaseToken: undefined, leaseExpiresAt: undefined, updatedAt: clock.now() })
        await autoProgress(task.projectId, holder, 'handoff', `释放任务：${task.goal}${task.nextStep ? `；下一步：${task.nextStep}` : ''}`, { taskId, nextStep: task.nextStep })
      }
      logger?.info('放租约', { taskId, holder })
    },
    async forceReleaseTask(taskId, by = '人工') {
      const task = await tasks.get(taskId)
      if (!task) throw new Error(`任务不存在：${taskId}`)
      const now = clock.now()
      const rows = (await leases.list({ where: { taskId } })).rows.filter((l) => l.taskId === taskId && l.status === 'active')
      for (const l of rows) await leases.save(releaseLease(l))
      await tasks.save({ ...task, holder: undefined, leaseToken: undefined, leaseExpiresAt: undefined, updatedAt: now })
      await autoProgress(task.projectId, by, 'handoff', `人工释放任务：${task.goal}`, { taskId, nextStep: task.nextStep })
      try { await deps.audit?.('tasks.forceRelease', `${task.goal} by ${by}`) } catch { /* 审计不阻断 */ }
      logger?.info('人工释放租约', { taskId, by })
    },
    async startWork(projectId, input) {
      await requireProject(projectId)
      const actor = input.actor.trim()
      if (!actor) throw new Error('开工身份不能为空')
      if (input.goal?.trim()) {
        const task = await this.createTask({ projectId, goal: input.goal.trim(), scope: input.scope?.trim() || undefined })
        const held = await this.claim(task.id, { explicit: actor })
        return { ...held, task: (await tasks.get(task.id))!, created: true, source: 'goal' as const }
      }
      const ready = (await tasks.list({ where: { projectId } })).rows
        .filter((t) => t.projectId === projectId && t.status === 'ready' && t.holder == null && t.leaseToken == null)
        .sort((a, b) => a.createdAt - b.createdAt)[0]
      if (ready) {
        const held = await this.claim(ready.id, { explicit: actor })
        return { ...held, task: (await tasks.get(ready.id))!, created: false, source: 'task' as const }
      }
      const st = await readStatus(projectId)
      const goal = st.next.trim()
      if (!goal) throw new Error('没有可开始的任务，当前状态也没有下一步')
      const task = await this.createTask({ projectId, goal, scope: input.scope?.trim() || undefined })
      const held = await this.claim(task.id, { explicit: actor })
      return { ...held, task: (await tasks.get(task.id))!, created: true, source: 'next' as const }
    },
    async finishWork(taskId, input) {
      const task = await tasks.get(taskId)
      if (!task) throw new Error(`任务不存在：${taskId}`)
      const actor = input.actor.trim()
      if (!actor) throw new Error('收尾身份不能为空')
      const updated = await this.updateTask(taskId, {
        status: 'done', nextStep: input.nextStep, leaseToken: input.token, actor, noAutoProgress: true,
      })
      const prevStatus = await readStatus(task.projectId)
      const nextStatus = (input.summary?.trim() || input.next?.trim())
        ? updateStatus(prevStatus, { summary: input.summary?.trim() || undefined, next: input.next?.trim() || undefined }, clock)
        : prevStatus
      if (nextStatus !== prevStatus) await statuses.save(nextStatus)
      await autoProgress(task.projectId, actor, 'handoff', input.summary?.trim() || `完成任务：${task.goal}`, { taskId, nextStep: input.nextStep || updated.nextStep })
      logger?.info('收尾任务', { taskId, actor })
      return { task: updated, status: nextStatus }
    },

    // ---------- 进展记录（只增不改） ----------
    async addProgress(projectId, input) {
      await requireProject(projectId)
      if (!progress) throw new Error('进展记录存储未装配')
      const actor = input.actor.trim()
      if (!actor) throw new Error('写入身份不能为空')
      const content = input.content.trim()
      if (!content) throw new Error('内容不能为空')
      const types: ProgressType[] = ['start', 'change', 'progress', 'handoff']
      if (!types.includes(input.type)) throw new Error(`进展类型不合法：${input.type}`)
      let task: Task | null = null
      if (input.taskId) {
        task = await tasks.get(input.taskId)
        if (!task || task.projectId !== projectId) throw new Error(`任务不存在：${input.taskId}`)
        if (task.leaseToken != null) {
          if (input.leaseToken == null || input.leaseToken !== task.leaseToken) {
            throw new Error('关联任务的写入需要有效租约编号（任务可能已被接管）')
          }
        }
      }
      const entry: ProgressEntry = {
        id: ids.newId(),
        projectId,
        at: clock.now(),
        actor,
        type: input.type,
        taskId: input.taskId,
        content,
        nextStep: input.nextStep?.trim() || undefined,
        leaseToken: input.leaseToken,
      }
      await progress.save(entry)
      logger?.info('登记进展', { projectId, type: input.type, actor })
      return entry
    },
    async listProgress(projectId, limit = 100) {
      await requireProject(projectId)
      return readProgress(projectId, limit)
    },

    // ---------- 决策 ----------
    async addDecision(projectId, input) {
      await requireProject(projectId)
      const all = (await decisions.list({ where: { projectId } })).rows
        .filter((d) => d.projectId === projectId)
      const dec = nextDecisionNumber(all)
      const d = createDecision({ ids, clock }, projectId, dec, input)
      await decisions.save(d)
      logger?.info('记决策', { projectId, dec: d.dec, title: d.title })
      return d
    },
    async listDecisions(projectId) {
      await requireProject(projectId)
      return readDecisions(projectId, 200)
    },

    // ---------- 工作区（多设备协作） ----------
    async checkin(projectId, input) {
      await requireProject(projectId)
      const ws = checkinWorkspace({ clock }, { ...input, projectId })
      await workspaces.save(ws)
      return ws
    },
    async checkout(projectId, workspaceId) {
      await requireProject(projectId)
      const ws = await workspaces.get(workspaceId)
      if (!ws || ws.projectId !== projectId) throw new Error(`工作区不存在：${workspaceId}`)
      const left = markLeft(ws)
      await workspaces.save(left)
      return left
    },
    async listWorkspaces(projectId) {
      await requireProject(projectId)
      return readWorkspaces(projectId)
    },

    // ---------- 日志 ----------
    async log(projectId, holder, message, extra) {
      await requireProject(projectId)
      const entry: LogEntry = {
        id: ids.newId(),
        projectId,
        holder,
        message,
        progress: extra?.progress,
        next: extra?.next,
        at: clock.now(),
      }
      await logs.save(entry)
      // 写入时惰性清理：只保留最近 LOG_KEEP 条，避免 KV 无限增长。
      const page = await logs.list({ where: { projectId }, orderBy: { field: 'at', direction: 'desc' } })
      const overflow = page.rows.filter((l) => l.projectId === projectId).slice(LOG_KEEP)
      for (const old of overflow) await logs.remove(old.id)
    },
    async listLogs(projectId, limit) {
      await requireProject(projectId)
      return readLogs(projectId, limit)
    },

    // ---------- 领域分片：资源/帮助/信息流水/交付物（services/*） ----------
    ...resource.service,
    ...help,
    ...ledger,
    ...artifacts,
    ...views,
  }
}
