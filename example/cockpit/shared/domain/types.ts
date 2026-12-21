/**
 * 驾驶舱领域类型 —— 以"项目"为中心。
 * 驾驶舱 = 项目的"接续中枢"：登记项目身份 + 记录作业流程（状态/任务/租约/决策/协作/日志）。
 * 任何 AI 会话/设备/工具，打开一个项目，就能拿到"它是什么 + 现在到哪 + 谁在干 + 下一步"。
 * 领域类型只依赖 DataSource 的 Entity/Id，不认识任何电器。
 */

import type { Entity, Id } from '@kernel/ports/data-source.ts'
import type { TableViewPrefs } from '@kernel/domain/table-view.ts'
import type { HelpScope } from './help-scopes.ts'

/** 项目档案（登记 / 身份）——只回答“这个项目是什么、代码在哪里” */
export interface Project extends Entity {
  id: Id
  /** 项目名称（唯一） */
  name: string
  /** 一句话简介 */
  summary: string
  /** 仓库地址：跨设备 clone 的唯一入口 */
  repo: string
  /** 对外运行凭证：32 位随机串，取配置用；换掉即旧凭证立即失效 */
  runtimeId: string
  /** 归档时间：归档 = 只读保留（历史、流水、交付物都还在），不再出现在默认列表、运行凭证失效 */
  archivedAt?: number
  /** 授权到期时间（毫秒）；空 = 长期有效 */
  expiresAt?: number
  createdAt: number
  updatedAt: number
}

/** 任务状态：越接近"正在做"，允许原地停留的时间越短 */
export type TaskStatus = 'ready' | 'doing' | 'verifying' | 'done' | 'blocked' | 'archived'

/** 分拣：哪一面（控制面 / 平台面 / 项目面）——"项目"已由 projectId 表达 */
export type Face = 'control' | 'platform' | 'project'

/** 任务卡：挂在项目下的最小施工单元 */
export interface Task extends Entity {
  id: Id
  projectId: Id
  /** 目标：一句话说清要做什么 */
  goal: string
  /** 分拣：哪一面 */
  face: Face
  /** 工作范围边界（可读描述：涉及目录、模块或事项） */
  scope?: string
  /** 兼容旧字段：等同 scope（旧数据可能只有 boundary） */
  boundary?: string
  /** 工作分支 */
  branch?: string
  /** 运行资源声明（环境 / 端口 / 服务等） */
  resources?: string
  /** 前置任务（可选，多选任务 id） */
  dependsOn?: string[]
  /** 验收：怎么算做完 */
  acceptance?: string
  /** 唯一下一步（保持任务可被任何会话接手） */
  nextStep?: string
  status: TaskStatus
  /** 持有者：当前谁在干（detectHolder 的结果，如 "codebuddy@mac"） */
  holder?: string
  /** 当前有效租约编号（写入任务时必须匹配；旧编号拒绝） */
  leaseToken?: number
  /** 租约到期时间（毫秒） */
  leaseExpiresAt?: number
  createdBy?: string
  createdAt: number
  updatedAt: number
}

/** 租约状态 */
export type LeaseStatus = 'active' | 'released' | 'expired' | 'taken-over'

/** 租约：谁在干这件事的"带编号的锁"，防并发覆盖 */
export interface Lease extends Entity {
  id: Id
  taskId: Id
  holder: string
  /** fencing token：单调递增，旧会话拿旧 token 无法覆盖新会话 */
  token: number
  status: LeaseStatus
  startedAt: number
  expiresAt: number
}

/** 决策：一次不可逆 / 方向性的拍板，DEC 按项目单调编号 */
export interface Decision extends Entity {
  id: Id
  projectId: Id
  /** 决策编号，从 1 起按项目单调递增 */
  dec: number
  title: string
  content: string
  /** 记录人/会话 */
  actor?: string
  /** 更正/撤销时指向原决策编号 */
  refDec?: number
  createdAt: number
}

/** 开发过程进展记录（开工声明 / 修改登记 / 进展 / 交接）：只增不改 */
export type ProgressType = 'start' | 'change' | 'progress' | 'handoff'

export interface ProgressEntry extends Entity {
  id: Id
  projectId: Id
  at: number
  /** 写入身份：会话/人 */
  actor: string
  type: ProgressType
  /** 可选关联任务 */
  taskId?: Id
  /** 做了什么 / 准备改什么 / 影响范围 */
  content: string
  nextStep?: string
  /** 关联任务写入时携带的租约编号（用于校验） */
  leaseToken?: number
}

/** 当前状态（挂在项目下，单例）——"现在进展到哪了" */
export interface CurrentStatus extends Entity {
  id: Id
  projectId: Id
  /** 当前进展（一句话） */
  summary: string
  /** 下一步（下一个 AI 从这里接） */
  next: string
  updatedAt: number
}

/** 工作区（挂在项目下）——"谁在哪个设备、哪个分支、在改什么" */
export interface Workspace extends Entity {
  id: Id
  projectId: Id
  /** 设备描述 */
  device: string
  /** 当前分支 */
  branch: string
  /** 一句话在做什么 */
  doing: string
  /** 本地活跃会话数 */
  sessions: number
  /** 最后活动时间（毫秒） */
  seen: number
  /** 是否已离开 */
  left: boolean
}

/** 工作日志（挂在项目下） */
export interface LogEntry extends Entity {
  id: Id
  projectId: Id
  holder: string
  message: string
  progress?: string
  next?: string
  at: number
}

/** 简报：AI 开工时一次拿全"接续所需"（随处可续的核心接口） */
export interface Brief {
  project: Project
  status: CurrentStatus
  activeTasks: Task[]
  workspaces: Workspace[]
  recentLogs: LogEntry[]
  recentProgress: ProgressEntry[]
  recentDecisions: Decision[]
  /** 活跃会话只读提示（由工作区心跳自动维护） */
  activeSessions: Workspace[]
}

/** 领取租约结果：租约 + 协作快照 + 范围重叠软提示 */
export interface ClaimResult extends Lease {
  snapshot: Brief
  warnings: string[]
}

/** 项目服务（含凭据）：项目子表，凭据各项目独立，不设全局服务实例与项目绑定表 */
export type ServiceStatus = 'enabled' | 'disabled'

export interface ProjectService extends Entity {
  id: Id
  /** 所属项目（项目主表外键，必经） */
  projectId: Id
  /** 项目内唯一名称，如 '生产主库' */
  name: string
  /** 能力（服务类型）：mail / sms / database / storage / deploy / … */
  kind: string
  /** 所选适配器 key（来自代码只读目录；可空=通用凭据） */
  adapter?: string
  /** 用途说明 */
  note: string
  /** 密钥明文（集中存库；列表一律脱敏，取用写审计） */
  secret: string
  /** 启用/停用：只是是否可选用的开关，不做数量限制、不自动选默认 */
  status: ServiceStatus
  /** 结构版本 */
  schemaVer: number
  /** 弹性扩展位（适配器非敏感配置放 attrs.config） */
  attrs?: Record<string, unknown>
  /** 到期时间 / 密钥应轮换时间（可选） */
  expiresAt?: number
  rotateAt?: number
  /** 软删标记（删除不物理抹除，历史由 service_history 承接） */
  deletedAt?: number
  createdAt: number
  updatedAt: number
}

/** 兼容别名 */
export type ServiceSecret = ProjectService

/** 列表/接口视图：密钥一律脱敏；被引用情况来自运行配置 */
export interface ProjectServiceView {
  id: Id
  projectId: Id
  name: string
  kind: string
  adapter?: string
  note: string
  hasSecret: boolean
  status: ServiceStatus
  attrs?: Record<string, unknown>
  expiresAt?: number
  rotateAt?: number
  referenceKeys: string[]
  createdAt: number
  updatedAt: number
}

/** 项目↔服务关联（已废弃，仅兼容旧类型引用；新代码不使用） */
export interface ServiceBinding extends Entity {
  id: Id
  projectId: Id
  serviceId: Id
  note?: string
  createdAt: number
  updatedAt: number
}

/** 服务登记历史（追加留痕）：每次变更存改前值快照 */
export interface ServiceHistory extends Entity {
  id: Id
  projectId?: Id
  serviceId: Id
  /** 变更者：'人' / 'AI' / 项目 id */
  by: string
  at: number
  prev: ProjectService
}

/** 项目运行配置项（视图形状；表中一行一条） */
export interface ConfigItem {
  /** 环境变量名，如 'DATABASE_URL' */
  key: string
  /** 展示名，如 '数据库连接' */
  label: string
  /** 自有值（与 fromServiceId 二选一） */
  value?: string
  /** 引用本项目某条服务的凭据（按服务 id 关联，改名不断链；与 value 二选一） */
  fromServiceId?: string
  /** 旧格式兼容：按服务名称引用（仅迁移兜底，不再写入） */
  fromShared?: string
  note?: string
}

/** 运行配置存储行（project_configs 表，一行一条配置项） */
export interface ConfigEntry extends Entity {
  id: Id
  projectId: Id
  key: string
  label: string
  value?: string
  fromServiceId?: Id
  fromShared?: string
  note?: string
  createdAt: number
  updatedAt: number
}

/** 项目配置视图：一个项目的全部运行配置项 */
export interface ProjectConfig {
  id: Id
  projectId: Id
  items: ConfigItem[]
  updatedAt: number
}

/** 项目总览行（列表页用）：项目 + 状态 + 活跃任务/工作区 + 最后活动 */
export interface ProjectOverview {
  project: Project
  status: CurrentStatus
  activeTaskCount: number
  workspaceCount: number
  lastLogAt?: number
}

// ============================================================
// 凭据 / 帮助文档（协作与自动化真正需要的最小登记，见 文档/决策/002-项目ID即运行凭证.md）
// 只定义数据形状，不绑定任何存储后端——领域只认 DataSource 端口。
// 注意：驾驶舱不登记"地基/技术形态"——项目用什么组合是项目自己的自由，驾驶舱只管开发过程。
// ============================================================

/** 凭据敏感级别：L1 可公开下发 / L2 可轮换、默认脱敏 / L3 私钥，永不入存储、现场生成 */
export type CredentialLevel = 'L1' | 'L2' | 'L3'

/** 凭据：登记一次、按级受控下发、随存储迁移 */
export interface Credential extends Entity {
  id: Id
  name: string
  /** vcs | cloud | database | mail | deploy | … */
  kind: string
  level: CredentialLevel
  /** global 或 project:<id> */
  scope: string
  /** L1 明文；L2 密文/占位；L3 恒为空（禁入） */
  value: string
  /** 公钥指纹等可公开校验值（L3 只存这个） */
  fingerprint?: string
  rotatable?: boolean
  rotatedAt?: number
  expiresAt?: number
  note?: string
  createdAt: number
  updatedAt: number
}

/** 帮助文档（旧版单篇）：保留兼容已发出去的接入链接，新内容走 HelpAtom */
export interface HelpDoc extends Entity {
  id: Id
  /** global 或 project:<id> */
  scope: string
  title: string
  content: string
  /** 上线后的公开路由地址 */
  url?: string
  updatedAt: number
}

/**
 * 帮助原子：驾驶舱全局一份，可按 id 单独寻址的原子知识条目。
 * 两级树：parentId=null 是主题节点，否则是主题下的条目叶子。
 * 三个作用域（architecture/development/operations）各自成册；不挂具体项目维度——
 * 其他项目/AI 经公开 API 读取，不在各自项目里复制。
 */
export interface HelpAtom extends Entity {
  id: Id
  /** null=主题；否则指向所属主题的 id */
  parentId: string | null
  /** 所属作用域；主题决定分组，叶子与所属主题保持一致 */
  scope: HelpScope
  /** 同级排序号 */
  order: number
  title: string
  /** Markdown 正文 */
  content: string
  /** 读者标记（默认 both，供界面展示，不影响下发） */
  audience: 'human' | 'ai' | 'both'
  updatedAt: number
  /** 存储内部标记：默认条目被管理员删除后的墓碑；合并后不对外返回 */
  deleted?: boolean
}

/** 通用控制面登记：新环境通过驾驶舱拿到它去拉 AGENTS，不保存控制面内容本身。 */
export interface ControlPlane extends Entity {
  id: Id
  name: string
  /** 控制面 Git 仓库地址 */
  repo: string
  /** 当前版本（tag / commit / 语义版本均可） */
  version: string
  /** 仓库内入口路径，如 AGENTS/README.md */
  entry: string
  status: 'active' | 'deprecated'
  description: string
  updatedAt: number
}

/** 信息流水类别：名称即语义标识；写入前必须先在类别表登记（005 v2：类别先行，程序护栏挡随意写） */
export type LedgerCategory = string

/** 流水状态（协作闭环：登记→处理→完成，单向推进）；缺省 = 无状态（纯留痕类条目） */
export type LedgerStatus = 'open' | 'doing' | 'done'

/** 信息流水（追加式，只增不改）：任何会话/AI/项目的任何信息都登记到这一张表，结构与检索按需提取 */
export interface LedgerEntry extends Entity {
  id: Id
  /** 所属项目外键（必经：流水按项目分类；跨项目/全局信息挂内置 global） */
  projectId: Id
  /** 类别外键 = categoryId(类别名)；类别名通过类别表关联取得，不冗余存储 */
  category: LedgerCategory
  /** 归属主体：该项目的具体对象 / 会话标识 / 'global' */
  subject: string
  /** 摘要头：一句话压缩，用于索引 */
  summary: string
  /** 内容：纯文本为主，可写 JSON */
  content: string
  /** 登记者：'人' / 'AI' / 项目 id（审计字段） */
  by: string
  at: number
  /** 协作状态；缺省 = 无状态（留痕类条目不受影响） */
  status?: LedgerStatus
  /** 关联原条目 id（跟进/回复挂在原条详情里汇聚展示）；缺省 = 独立条目 */
  refId?: Id
  /** 乐观锁版本（表声明了 version）：状态推进按读到的版本比较写，撞车直接报冲突 */
  version?: number
}

/** 类别清理规则（005）：挂在类别注册上，可绑可不绑；不绑 = 永久保留 */
export interface LedgerRule {
  /** count = 只保留最近 value 条；days = 只保留最近 value 天 */
  kind: 'count' | 'days'
  value: number
}

/**
 * 类别注册表（AI 协作的入口，人工建立）：写入与检索前先读它。
 * 说明是必填的"协作契约"——这类信息存什么、内容按什么约定写；视图与检索从这里驱动，不全量拉取去重。
 */
export interface LedgerCategoryReg extends Entity {
  /** 存储标识 = categoryId(name)（ASCII 安全编码，避免 KV 键名清洗把中文类别撞成同一键） */
  id: Id
  /** 类别名（原样中文） */
  name: string
  /** 类别说明（必填）：存什么信息、summary/content 按什么约定写；AI 检索与写入前先读 */
  description: string
  /** 清理规则；缺省 = 永久保留 */
  rule?: LedgerRule
  updatedAt: number
}

/** 类别展示投影：count/firstAt/lastAt 一律读时从流水行实时聚合（条目是唯一事实，派生值不落库） */
export interface LedgerCategoryView extends LedgerCategoryReg {
  /** 该类当前条目数（实时聚合） */
  count: number
  firstAt: number
  lastAt: number
}

/**
 * 运行凭证索引：id = 项目 runtimeId，指向项目内部键。
 * 让取配置按 runtimeId 一次 get 命中，不用扫全表；换 ID 就是删旧行写新行。
 */
/** 用户表格视图偏好（跨设备同步）：按 ownerId + storageKey 唯一一行；prefs 是内核视图快照偏好 */
export interface UserTableViewRecord extends Entity {
  id: Id
  ownerId: string
  storageKey: string
  prefs: TableViewPrefs
  updatedAt: number
}

export interface RuntimeIndex extends Entity {
  id: Id
  projectId: Id
  createdAt: number
}

/** 运行面下发载荷：取配置的唯一返回形状（只加字段，不删不改名） */
export interface RuntimeConfigPayload {
  project: { id: Id; name: string }
  config: Record<string, string>
  /** 授权到期时间（毫秒）；空 = 长期有效 */
  expiresAt?: number
  cacheDays: number
  graceDays: number
}

/**
 * 专家交付物：字段唯一事实源在地基 foundation/kernel/domain/artifact.ts（规则 §20 R18）。
 * 这里只重导出，驾驶舱不另立一套字段——改字段先改地基源。
 */
export type {
  Artifact,
  ArtifactRole,
  Verdict,
  Evidence,
  NewArtifact,
} from '@kernel/domain/artifact.ts'
export { auditPassed } from '@kernel/domain/artifact.ts'
