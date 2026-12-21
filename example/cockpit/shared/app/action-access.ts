/**
 * 动作访问策略单一清单（PDP 输入）：每个动作显式声明权限点与审计粒度。
 * 壳不做任何按名字猜权限的启发式；缺策略 = 拒绝（测试同时保证无漏项、无多余项）。
 */
import type { AuditMode, Condition, Effect } from '@kernel/domain/policy.ts'
import type { DataScope } from '@kernel/domain/scope.ts'

/** 项目自己的入口通道词汇（PEP 侧配置，不进判定模型）：公开 / 运行面凭证 / 任意已认证 / 仅会话 / 仅本人会话 */
export type ActionLevel = 'public' | 'project-id' | 'self' | 'authed' | 'manage'

export interface ProjectActionAccess {
  level: ActionLevel
  permission: string | null
  audit: AuditMode
  scope: DataScope
  conditions?: readonly Condition[]
  effect?: Effect
}

/** 项目动作的数据范围：未写 = 全量；隔离由项目策略显式声明（机制在内核） */
export type ActionScope = DataScope

export interface ShellActionAccess {
  level: 'public' | 'self' | 'authed' | 'manage'
  permission: string | null
  audit: AuditMode
  scope: DataScope
  conditions?: readonly Condition[]
  effect?: Effect
}

interface Rule<P extends string | null = string | null> { permission: P; audit: AuditMode; scope: DataScope }
const ALL: DataScope = { kind: 'all' }
const P = (permission: string, audit: AuditMode = 'none', scope: DataScope = ALL): Rule<string> => ({ permission, audit, scope })
const W = (permission: string, audit: AuditMode = 'write', scope: DataScope = ALL): Rule<string> => ({ permission, audit, scope })
const OPEN = (audit: AuditMode = 'none'): Rule<null> => ({ permission: null, audit, scope: ALL })

/** 项目动作（除 rpc 外）：permission 依据 PERMISSIONS 语义显式指定；level 与 actions.ts 声明一致（测试校验） */
export const PROJECT_ACTION_ACCESS: Record<string, Rule> = {
  list: OPEN(),
  // 项目清单按成员关系裁剪：管理员全量，成员只看到自己参与的项目（无成员关系 = 空清单，不是全集）
  projects: P('projects.view', 'none', { kind: 'member', field: 'id' }),
  'project.register': W('projects.manage'),
  brief: P('projects.view'),
  status: P('projects.view'),
  report: W('projects.manage'),
  'work.start': W('projects.manage'),
  'work.update': W('projects.manage'),
  'work.finish': W('projects.manage'),
  'tasks.list': P('projects.view'),
  'tasks.create': W('projects.manage'),
  'tasks.update': W('projects.manage'),
  claim: W('projects.manage'),
  release: W('projects.manage'),
  'decisions.create': W('projects.manage'),
  'decisions.list': P('projects.view'),
  checkin: W('projects.manage'),
  checkout: W('projects.manage'),
  'workspaces.list': P('projects.view'),
  log: W('projects.manage'),
  'logs.list': P('projects.view'),
  config: OPEN('all'),
  'adapters.list': P('services.view'),
  'services.list': P('services.view'),
  'services.upsert': W('services.manage'),
  'services.remove': W('services.manage'),
  'services.due': P('services.view'),
  controlplanes: OPEN(),
  'controlplane.upsert': W('projects.manage'),
  help: OPEN(),
  'help.atoms': OPEN(),
  'helpdoc.upsert': W('help.edit'),
  'help.atom.upsert': W('help.edit'),
  'help.atom.move': W('help.edit'),
  'help.atom.remove': W('help.edit'),
  'config.get': P('projects.view'),
  'config.set': W('projects.manage'),
  'config.remove': W('projects.manage'),
  'ledger.category.add': W('ledger.write'),
  'ledger.category.update': W('ledger.write'),
  'ledger.append': W('ledger.write'),
  'ledger.categories': P('ledger.read'),
  'ledger.rule.set': W('ledger.write'),
  'ledger.sweep': W('ledger.write'),
  'ledger.status.set': W('ledger.write'),
  'ledger.reply': W('ledger.write'),
  'ledger.stats': P('ledger.read'),
  'ledger.search': P('ledger.read'),
  'artifact.register': W('artifacts.manage'),
  'artifact.list': P('projects.view'),
  'artifact.chain': P('projects.view'),
  'artifact.audit': P('projects.view'),
}

/** rpc 的每个方法独立按最细权限点把关，不再使用粗粒度正则/前缀归类 */
export const RPC_METHOD_ACCESS: Record<string, Rule<string>> = {
  registerProject: W('projects.manage'),
  getProject: P('projects.view'),
  findProject: P('projects.view'),
  findProjectByRuntimeId: P('projects.view'),
  rotateRuntimeId: W('projects.manage'),
  archiveProject: W('projects.manage'),
  restoreProject: W('projects.manage'),
  listProjects: P('projects.view'),
  // 归档位是管理面视图（与归档/解除归档同一权限点），不向普通成员开放
  listArchivedProjects: W('projects.manage'),
  // 跨项目聚合视图：按成员关系裁剪；通用 rpc 分发不带裁剪，因此只对全量主体（管理员）放行
  listOverviews: P('projects.view', 'none', { kind: 'member', field: 'id' }),
  brief: P('projects.view'),
  // 项目工作台：成员授权模型落地前只对全量主体放行（避免按 id 越权读取他人项目）
  workbench: P('projects.view', 'none', { kind: 'member', field: 'id' }),
  getStatus: P('projects.view'),
  reportProgress: W('projects.manage'),
  createTask: W('projects.manage'),
  getTask: P('projects.view'),
  listTasks: P('projects.view'),
  listActiveTasks: P('projects.view'),
  updateTask: W('projects.manage'),
  claim: W('projects.manage'),
  renewLease: W('projects.manage'),
  release: W('projects.manage'),
  forceReleaseTask: W('projects.manage'),
  startWork: W('projects.manage'),
  finishWork: W('projects.manage'),
  addProgress: W('projects.manage'),
  listProgress: P('projects.view'),
  addDecision: W('projects.manage'),
  listDecisions: P('projects.view'),
  checkin: W('projects.manage'),
  checkout: W('projects.manage'),
  listWorkspaces: P('projects.view'),
  log: W('projects.manage'),
  listLogs: P('projects.view'),
  listProjectServices: P('services.view'),
  listAllProjectServices: P('services.view'),
  registerProjectService: W('services.manage'),
  updateProjectService: W('services.manage'),
  removeProjectService: W('services.manage'),
  listServiceHistory: P('services.view'),
  listDueServices: P('services.view'),
  getServiceReferences: P('services.view'),
  revealProjectServiceSecret: W('credentials.reveal', 'all'),
  getProjectConfig: P('projects.view'),
  setConfigItem: W('projects.manage'),
  removeConfigItem: W('projects.manage'),
  buildConfig: P('projects.view'),
  resolveRuntime: P('projects.view'),
  upsertHelpDoc: W('help.edit'),
  getHelpDoc: P('help.view'),
  listHelpAtoms: P('help.view'),
  upsertHelpAtom: W('help.edit'),
  moveHelpAtom: W('help.edit'),
  removeHelpAtom: W('help.edit'),
  getHelpTree: P('help.view'),
  upsertControlPlane: W('projects.manage'),
  listControlPlanes: P('projects.view'),
  getControlPlane: P('projects.view'),
  addLedgerCategory: W('ledger.write'),
  appendLedger: W('ledger.write'),
  searchLedger: P('ledger.read'),
  searchLedgerPage: P('ledger.read'),
  searchLedgerGroups: P('ledger.read'),
  searchLedgerKeys: P('ledger.read'),
  listLedgerCategories: P('ledger.read'),
  setLedgerRule: W('ledger.write'),
  sweepLedger: W('ledger.write'),
  setLedgerStatus: W('ledger.write'),
  replyLedger: W('ledger.write'),
  ledgerStats: P('ledger.read'),
  updateLedgerCategory: W('ledger.write'),
  registerArtifact: W('artifacts.manage'),
  listArtifacts: P('projects.view'),
  artifactChain: P('projects.view'),
  hasAudit: P('projects.view'),
  // 个人表格视图跨设备同步：read 只缓存跳过（见 cache-policy bypass），write 仍拒绝只读令牌
  getTableViewSync: P('projects.view'),
  saveTableViewSync: W('projects.view'),
}

/**
 * 壳动作策略（账户/权限/令牌/审计/自助）：login/setup/me/logout 等认证入口在 server-api 前置处理并手写事件；
 * 其余全部在此显式声明，handleAccountRoutes 前由统一拦截器判定。
 */
export const SHELL_ACTION_ACCESS: Record<string, ShellActionAccess> = {
  'accounts.list': { level: 'manage', ...P('accounts.view') },
  'accounts.create': { level: 'manage', ...W('accounts.invite') },
  'relations.list': { level: 'manage', ...P('accounts.view') },
  'relations.set': { level: 'manage', ...W('accounts.role') },
  'accounts.password': { level: 'manage', ...W('accounts.reset') },
  'accounts.ban': { level: 'manage', ...W('accounts.ban') },
  'accounts.invite': { level: 'manage', ...W('accounts.invite') },
  'accounts.setRole': { level: 'manage', ...W('accounts.role') },
  'accounts.resetPassword': { level: 'manage', ...W('accounts.reset') },
  'accounts.revoke': { level: 'manage', ...W('accounts.ban') },
  'accounts.approve': { level: 'manage', ...W('accounts.invite') },
  'accounts.reject': { level: 'manage', ...W('accounts.invite') },
  'tokens.list': { level: 'manage', ...P('settings.view') },
  'tokens.create': { level: 'manage', ...W('settings.manage') },
  'tokens.revoke': { level: 'manage', ...W('settings.manage') },
  'audit.list': { level: 'manage', ...P('audit.view', 'all') },
  'audit.export': { level: 'manage', ...P('audit.view', 'all') },
  'settings.get': { level: 'manage', ...P('settings.view') },
  'settings.update': { level: 'manage', ...W('settings.manage') },
  'roles.list': { level: 'manage', ...P('roles.view') },
  'roles.upsert': { level: 'manage', ...W('roles.manage') },
  'roles.remove': { level: 'manage', ...W('roles.manage') },
  'sessions.list': { level: 'self', ...OPEN() },
  'sessions.revokeOthers': { level: 'self', ...OPEN('write') },
  'auth.changePassword': { level: 'self', ...OPEN('write') },
  // 两步验证自助管理：本人会话 + 密码/验证码二次确认；全量写审计
  'auth.mfa.enable': { level: 'self', ...OPEN('write') },
  'auth.mfa.confirm': { level: 'self', ...OPEN('write') },
  'auth.mfa.disable': { level: 'self', ...OPEN('write') },
  'auth.register': { level: 'public', ...OPEN('write') },
  'auth.forgot': { level: 'public', ...OPEN('write') },
  'auth.reset': { level: 'public', ...OPEN('write') },
}
