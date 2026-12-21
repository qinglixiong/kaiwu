/**
 * 服务端动作表：项目把自己的 HTTP 动作词汇与处理器声明在这里，
 * 云函数壳（deploys/<目标>/server/api.ts）只做认证 / 会话 / 审计 / 分发，
 * 不认识任何业务动作——新项目提供 actions.ts + assembly.ts 即可上云，壳零改动。
 *
 * 响应约定：
 *  - run 返回值默认按 JSON body 下发；
 *  - 需要文本下发（如 env 的 text 格式）用 textOut() 包一层，壳经 isTextOut() 识别；
 *  - 需要 4xx/5xx 语义时抛 ActionHttpError（如项目不存在 404），其余错误一律 400。
 */
import type { ConfigItem, LedgerStatus, Project } from '../domain/types.ts'
import { isHelpScope } from '../domain/help-scopes.ts'
import { DASHBOARD_RPC_METHODS, type DashboardService } from './service.ts'
import { SERVICE_CAPABILITIES, type AdapterCatalog } from '@kernel/ports/service-adapter.ts'
import type { ScopeSubject } from '@kernel/domain/scope.ts'
import { scopeValues } from '@kernel/domain/scope.ts'
import { PROJECT_ACTION_ACCESS, RPC_METHOD_ACCESS } from './action-access.ts'

export type DashboardActionLevel = 'public' | 'project-id' | 'authed' | 'manage'

export interface DashboardActionContext {
  /** 认证身份标签（会话 = admin，AI 口令 = note）；未认证时为空 */
  holder: string
  headers: Record<string, string>
  query: Record<string, string>
  /** 运行面身份：由请求头 X-Project-Id 带来的运行凭证（level = project-id 时存在） */
  projectId?: string
  /** 服务适配器目录（代码即目录的生成物，由组合根经端口注入；项目不认识具体适配器实现） */
  catalog: AdapterCatalog
  /** 数据范围主体（由壳按策略与运行数据构造；动作只按声明裁剪，不自己认角色） */
  viewer?: ScopeSubject | null
}

export interface DashboardAction {
  /**
   * 权限级别，壳按此把关（项目词汇不进壳）：
   *  - public：不认证，任何人可调（如接口目录 list）
   *  - project-id：只要请求头 X-Project-Id（运行面取配置）
   *  - authed：管理员会话或 AI 口令
   *  - manage：仅管理员会话
   */
  level: DashboardActionLevel
  run(svc: DashboardService, args: Record<string, unknown>, ctx: DashboardActionContext): Promise<unknown>
}

export { ActionHttpError, isTextOut, textOut, type TextOut } from './errors.ts'
import { ActionHttpError } from './errors.ts'

function str(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v)
}

function num(v: unknown): number | undefined {
  if (v == null || v === '') return undefined
  const n = Number(v)
  return Number.isFinite(n) ? n : undefined
}

/** 变更留痕的"谁"：带项目上下文记项目 id，否则按 AI 令牌记 'AI'（004） */
function ctxActor(ctx: { projectId?: string }): string {
  return ctx.projectId || 'AI'
}

async function resolveProject(svc: DashboardService, nameOrId: string): Promise<Project> {
  const project = await svc.findProject(nameOrId)
  if (!project) throw new ActionHttpError(404, `项目不存在：${nameOrId}`)
  return project
}

function holderClues(args: Record<string, unknown>, headers: Record<string, string>) {
  return {
    explicit: str(args.holder) || str(args.explicit) || undefined,
    tool: str(args.tool) || headers['x-tool'] || undefined,
    host: str(args.host) || headers['x-host'] || undefined,
  }
}

const RPC_METHODS = new Set<string>(DASHBOARD_RPC_METHODS)

/** 由 server-api 直接路由（不经过动作表）的接口名；接口目录校验以此为据，防止目录与实现漂移 */
export const BESPOKE_ACTIONS = new Set<string>([
  'settings.get', 'settings.update',
  'roles.list', 'roles.upsert', 'roles.remove',
  'accounts.invite', 'accounts.setRole', 'accounts.resetPassword', 'accounts.revoke', 'accounts.approve', 'accounts.reject',
  'auth.register', 'sessions.list', 'sessions.revokeOthers',
])

/**
 * 对外接口目录：`list` 接口原样返回它。
 * 名字必须存在于 DASHBOARD_ACTIONS（有测试守着，避免目录与实现漂移）。
 * auth：none = 公开；session = 管理员会话或 AI 口令；project-id = 请求头 X-Project-Id。
 */
export const DASHBOARD_API_CATALOG = [
  { name: 'list', method: 'GET', auth: 'none', description: '列出全部接口' },
  { name: 'help', method: 'GET', auth: 'none', description: '接入帮助：新设备按这份流程开工' },
  { name: 'projects', method: 'GET', auth: 'session', description: '项目表：驾驶舱第一层，所有项目（按更新时间倒序）' },
  { name: 'project.register', method: 'POST', auth: 'session', description: '登记项目（项目标识、名称、简介、仓库地址；名称唯一；带已登记标识则为更新档案；自动发运行凭证并建初始状态）' },
  { name: 'brief', method: 'GET', auth: 'session', description: '读现场：一次拿到项目身份与仓库地址、当前状态、任务预约、进展、决策（任何 AI 开工先读它）' },
  { name: 'work.start', method: 'POST', auth: 'session', description: '一句话开工：指定 goal 则建任务并领取；不指定则自动领取一个就绪任务，没有就按当前状态的下一步创建并领取；自动记进展' },
  { name: 'work.update', method: 'POST', auth: 'session', description: '更新当前任务（带租约号）：状态、下一步、范围；可同时带 summary/next 更新项目当前状态；自动记进展' },
  { name: 'work.finish', method: 'POST', auth: 'session', description: '收尾交接：完成任务、更新项目当前状态（进展+下一步）、自动写交接记录并释放预约' },
  { name: 'tasks.list', method: 'GET', auth: 'session', description: '查看项目任务预约清单' },
  { name: 'decisions.create', method: 'POST', auth: 'session', description: '追加一条项目决策（标题、内容及原因、记录人）' },
  { name: 'decisions.list', method: 'GET', auth: 'session', description: '查看项目决策记录' },
  { name: 'config', method: 'GET', auth: 'project-id', description: '取项目运行时配置（项目凭运行凭证只读拉取）' },
  { name: 'config.get', method: 'GET', auth: 'session', description: '管理面：查看某项目的配置项清单' },
  { name: 'config.set', method: 'POST', auth: 'session', description: '管理面：新增/修改某项目的配置项（需项目配置管理权限）' },
  { name: 'config.remove', method: 'POST', auth: 'session', description: '管理面：删除某项目的配置项（需项目配置管理权限）' },
  { name: 'controlplanes', method: 'GET', auth: 'none', description: '控制面登记：新环境据此拉取 AGENTS' },
  { name: 'controlplane.upsert', method: 'POST', auth: 'session', description: '登记或更新控制面版本' },
  { name: 'adapters.list', method: 'GET', auth: 'session', description: '服务适配器目录（能力 → 可用适配器与配置字段声明；来自代码即目录的生成投影）' },
  { name: 'settings.get', method: 'GET', auth: 'session', description: '系统设置与通道状态（注册策略、身份字段开关；通道由项目服务绑定推导）' },
  { name: 'settings.update', method: 'POST', auth: 'session', description: '更新系统设置（需 settings.manage）' },
  { name: 'roles.list', method: 'GET', auth: 'session', description: '角色与权限点清单（RBAC）' },
  { name: 'roles.upsert', method: 'POST', auth: 'session', description: '新建/更新角色与权限点（需 roles.manage）' },
  { name: 'roles.remove', method: 'POST', auth: 'session', description: '删除自定义角色（需 roles.manage）' },
  { name: 'accounts.invite', method: 'POST', auth: 'session', description: '邀请建号：邮箱通道可用发设密邮件，否则返回一次性初始口令（首次登录强制改密）' },
  { name: 'accounts.setRole', method: 'POST', auth: 'session', description: '修改账号角色（需 accounts.role）' },
  { name: 'accounts.resetPassword', method: 'POST', auth: 'session', description: '管理员协助重置：邮箱通道可用发设密邮件，否则发一次性初始口令（需 accounts.reset）' },
  { name: 'accounts.revoke', method: 'POST', auth: 'session', description: '强制账号下线（吊销该账号全部会话）' },
  { name: 'accounts.approve', method: 'POST', auth: 'session', description: '审批制：通过自助注册申请' },
  { name: 'accounts.reject', method: 'POST', auth: 'session', description: '审批制：拒绝自助注册申请' },
  { name: 'auth.register', method: 'POST', auth: 'none', description: '自助注册（受注册策略开关控制：closed 拒绝 / approval 待审批 / open 直接激活）' },
  { name: 'sessions.list', method: 'GET', auth: 'session', description: '我的登录设备列表（当前会话标记）' },
  { name: 'sessions.revokeOthers', method: 'POST', auth: 'session', description: '退出其他设备' },
  { name: 'services.list', method: 'GET', auth: 'session', description: '项目服务总览（跨项目只读汇总；新增/修改在项目内「服务与配置」）' },
  { name: 'services.upsert', method: 'POST', auth: 'session', description: '在项目内登记/更新项目服务与凭据（必须带 projectId）' },
  { name: 'services.remove', method: 'POST', auth: 'session', description: '软删项目服务（被运行配置引用时拒绝）' },
  { name: 'services.due', method: 'GET', auth: 'session', description: '已过期与 7 天内将到期的项目服务（提醒依据）' },
  { name: 'ledger.category.add', method: 'POST', auth: 'session', description: '登记信息类别（说明必填：存什么、内容怎么写——AI 检索与写入前先读它）；重名拒绝' },
  { name: 'ledger.category.update', method: 'POST', auth: 'session', description: '修订类别说明（契约演化：名字是身份不可改，只动说明）；类别未登记或说明为空拒绝' },
  { name: 'ledger.append', method: 'POST', auth: 'session', description: '登记一条信息流水（必须挂项目 projectId；类别必须已登记，未知类别拒绝并返回指引；存端零排除）' },
  { name: 'ledger.search', method: 'GET', auth: 'session', description: '检索信息流水（按项目 projectId / 类别 / 主体 / 状态 / 关键词，最新在前；结果带类别名）' },
  { name: 'ledger.categories', method: 'GET', auth: 'session', description: '类别注册表：视图与检索的驱动源（含说明、计数与清理规则）' },
  { name: 'ledger.rule.set', method: 'POST', auth: 'session', description: '给已登记类别绑/解绑清理规则（count 条数 / days 天数 / none 永久）' },
  { name: 'ledger.sweep', method: 'POST', auth: 'session', description: '规则清扫：对所有绑规则类别执行一遍' },
  { name: 'ledger.status.set', method: 'POST', auth: 'session', description: '流水状态单向推进 open→doing→done（协作闭环）；无状态条目从 open 起步' },
  { name: 'ledger.reply', method: 'POST', auth: 'session', description: '跟进/回复：以协作留言类追加新条目挂 refId 指向原条（追加语义，原条不动）' },
  { name: 'ledger.stats', method: 'GET', auth: 'session', description: '类别 × 状态统计（工作视图驱动源，按项目 projectId；缺省全项目）：各类 open/doing/done/total' },
  { name: 'artifact.register', method: 'POST', auth: 'session', description: '登记一份专家交付物（角色/类型/uri+commit+校验/判定/证据包/前置引用；全文在 uri，不塞摘要）' },
  { name: 'artifact.list', method: 'GET', auth: 'session', description: '按项目列交付物（可按角色/类型过滤）——黑板制品区的检索面' },
  { name: 'artifact.chain', method: 'GET', auth: 'session', description: '回放：从一份交付物沿前置引用追溯到源头（防环）' },
  { name: 'artifact.audit', method: 'GET', auth: 'session', description: '项目是否已有终审通过的证据包（证据全 pass 且无待人工门）' },
] as const

export const DASHBOARD_ACTIONS: Record<string, DashboardAction> = {
  'list': {
    level: 'public',
    async run() {
      return { version: 1, apis: DASHBOARD_API_CATALOG }
    },
  },

  'projects': {
    level: 'authed',
    async run(svc, _args, ctx) {
      const ids = scopeValues(PROJECT_ACTION_ACCESS.projects?.scope, ctx.viewer)
      if (ids === 'deny') return { projects: [] }
      return { projects: await svc.listProjects(ids === 'all' ? undefined : ids) }
    },
  },

  'project.register': {
    level: 'authed',
    async run(svc, args) {
      const id = str(args.id) || undefined
      const repo = str(args.repo).trim()
      if (!repo && !(id && await svc.getProject(id))) throw new ActionHttpError(400, '仓库地址必填：跨设备的 AI 靠它 clone 仓库')
      return { project: await svc.registerProject({
        id,
        name: str(args.name),
        summary: str(args.summary) || undefined,
        repo: repo || undefined,
      }) }
    },
  },

  'brief': {
    level: 'authed',
    async run(svc, args, ctx) {
      const project = await resolveProject(svc, str(args.project) || ctx.query.project || '')
      return await svc.brief(project.id)
    },
  },

  'status': {
    level: 'authed',
    async run(svc, args, ctx) {
      const project = await resolveProject(svc, str(args.project) || ctx.query.project || '')
      return await svc.getStatus(project.id)
    },
  },

  'report': {
    level: 'authed',
    async run(svc, args) {
      const project = await resolveProject(svc, str(args.project))
      const patch = (args.patch && typeof args.patch === 'object' ? args.patch : args) as Record<string, unknown>
      return await svc.reportProgress(project.id, {
        summary: patch.summary == null ? undefined : str(patch.summary),
        next: patch.next == null ? undefined : str(patch.next),
      })
    },
  },

  'work.start': {
    level: 'authed',
    async run(svc, args, ctx) {
      const project = await resolveProject(svc, str(args.project))
      return await svc.startWork(project.id, {
        actor: str(args.actor) || ctx.holder,
        goal: str(args.goal) || undefined,
        scope: str(args.scope) || undefined,
      })
    },
  },

  'work.update': {
    level: 'authed',
    async run(svc, args, ctx) {
      const taskId = str(args.task || args.id)
      if (!taskId) throw new ActionHttpError(400, '缺少任务 id')
      const token = num(args.token ?? args.leaseToken)
      const task = await svc.updateTask(taskId, {
        status: args.status == null ? undefined : (str(args.status) as never),
        nextStep: args.nextStep == null ? undefined : str(args.nextStep),
        scope: args.scope == null ? undefined : str(args.scope),
        goal: args.goal == null ? undefined : str(args.goal),
        leaseToken: token,
        actor: str(args.actor) || ctx.holder,
      })
      const status = args.summary != null || args.next != null
        ? await svc.reportProgress(task.projectId, {
          summary: args.summary == null ? undefined : str(args.summary),
          next: args.next == null ? undefined : str(args.next),
        })
        : undefined
      return { task, status }
    },
  },

  'work.finish': {
    level: 'authed',
    async run(svc, args, ctx) {
      const taskId = str(args.task || args.id)
      if (!taskId) throw new ActionHttpError(400, '缺少任务 id')
      return await svc.finishWork(taskId, {
        actor: str(args.actor) || ctx.holder,
        token: num(args.token ?? args.leaseToken),
        summary: str(args.summary) || undefined,
        nextStep: str(args.nextStep) || undefined,
        next: str(args.next) || undefined,
      })
    },
  },

  'tasks.list': {
    level: 'authed',
    async run(svc, args) {
      const project = await resolveProject(svc, str(args.project))
      return { tasks: await svc.listTasks(project.id) }
    },
  },

  'tasks.create': {
    level: 'authed',
    async run(svc, args) {
      const project = await resolveProject(svc, str(args.project))
      return await svc.createTask({
        projectId: project.id,
        goal: str(args.goal),
        face: (str(args.face) || 'project') as 'control' | 'platform' | 'project',
        boundary: str(args.boundary) || undefined,
        acceptance: str(args.acceptance) || undefined,
        nextStep: str(args.nextStep) || undefined,
      })
    },
  },

  'tasks.update': {
    level: 'authed',
    async run(svc, args) {
      return await svc.updateTask(str(args.id), {
        goal: args.goal == null ? undefined : str(args.goal),
        status: args.status == null ? undefined : (str(args.status) as never),
        nextStep: args.nextStep == null ? undefined : str(args.nextStep),
        holder: args.holder == null ? undefined : str(args.holder),
      })
    },
  },

  'claim': {
    level: 'authed',
    async run(svc, args, ctx) {
      return await svc.claim(str(args.task), holderClues(args, ctx.headers))
    },
  },

  'release': {
    level: 'authed',
    async run(svc, args, ctx) {
      await svc.release(str(args.task), holderClues(args, ctx.headers))
      return { ok: true }
    },
  },

  'decisions.create': {
    level: 'authed',
    async run(svc, args) {
      const project = await resolveProject(svc, str(args.project))
      return await svc.addDecision(project.id, { title: str(args.title), content: str(args.content) })
    },
  },

  'decisions.list': {
    level: 'authed',
    async run(svc, args) {
      const project = await resolveProject(svc, str(args.project))
      return { decisions: await svc.listDecisions(project.id) }
    },
  },

  'checkin': {
    level: 'authed',
    async run(svc, args, ctx) {
      const project = await resolveProject(svc, str(args.project))
      const holder = ctx.holder
      const workspace = await svc.checkin(project.id, {
        id: str(args.id) || `ws-${holder}`,
        device: str(args.device) || '未知设备',
        branch: str(args.branch) || '未指定',
        doing: str(args.doing) || '未说明',
        sessions: num(args.sessions) ?? 1,
      })
      if (str(args.log)) {
        await svc.log(project.id, holder, str(args.log), {
          progress: str(args.progress) || undefined,
          next: str(args.next) || undefined,
        })
      }
      let status
      if (args.progress != null || args.next != null) {
        status = await svc.reportProgress(project.id, {
          summary: args.progress == null ? undefined : str(args.progress),
          next: args.next == null ? undefined : str(args.next),
        })
      }
      return { workspace, status }
    },
  },

  'checkout': {
    level: 'authed',
    async run(svc, args) {
      const project = await resolveProject(svc, str(args.project))
      return await svc.checkout(project.id, str(args.ws) || str(args.id))
    },
  },

  'workspaces.list': {
    level: 'authed',
    async run(svc, args) {
      const project = await resolveProject(svc, str(args.project))
      return { workspaces: await svc.listWorkspaces(project.id) }
    },
  },

  'log': {
    level: 'authed',
    async run(svc, args, ctx) {
      const project = await resolveProject(svc, str(args.project))
      await svc.log(project.id, str(args.holder) || ctx.holder, str(args.message), {
        progress: str(args.progress) || undefined,
        next: str(args.next) || undefined,
      })
      return { ok: true }
    },
  },

  'logs.list': {
    level: 'authed',
    async run(svc, args) {
      const project = await resolveProject(svc, str(args.project))
      return { logs: await svc.listLogs(project.id, num(args.limit) ?? 20) }
    },
  },

  'config': {
    level: 'project-id',
    async run(svc, _args, ctx) {
      const hit = await svc.resolveRuntime(str(ctx.projectId))
      if (!hit) throw new ActionHttpError(404, 'project_not_found')
      if (hit.expired) throw new ActionHttpError(402, 'expired')
      return await svc.buildConfig(hit.project.id)
    },
  },

  'adapters.list': {
    level: 'authed',
    async run(_svc, _args, ctx) {
      return { capabilities: SERVICE_CAPABILITIES, adapters: ctx.catalog.descriptors() }
    },
  },

  'services.list': {
    level: 'authed',
    async run(svc) {
      return { services: await svc.listAllProjectServices() }
    },
  },

  'services.upsert': {
    level: 'authed',
    async run(svc, args, ctx) {
      const project = await resolveProject(svc, str(args.projectId || args.project))
      const attrs = (args.attrs && typeof args.attrs === 'object' && !Array.isArray(args.attrs)) ? args.attrs as Record<string, unknown> : undefined
      const expiresAt = typeof args.expiresAt === 'number' ? args.expiresAt : undefined
      const rotateAt = typeof args.rotateAt === 'number' ? args.rotateAt : undefined
      const adapter = args.adapter == null ? undefined : str(args.adapter).trim()
      const capability = adapter ? ctx.catalog.capabilityOf(adapter) : undefined
      if (adapter && !ctx.catalog.has(adapter)) {
        const all = ctx.catalog.descriptors().map((d) => d.key)
        throw new Error(`未知适配器：${adapter}（可选：${all.join(' / ') || '暂无'}）`)
      }
      const kind = args.kind == null ? undefined : str(args.kind)
      const status = args.status === 'disabled' ? 'disabled' : args.status === 'enabled' ? 'enabled' : undefined
      if (str(args.id)) {
        return await svc.updateProjectService(str(args.id), {
          name: args.name == null ? undefined : str(args.name),
          kind: kind ?? capability,
          adapter,
          note: args.note == null ? undefined : str(args.note),
          secret: args.secret == null ? undefined : str(args.secret),
          status,
          attrs,
          expiresAt,
          rotateAt,
        }, ctxActor(ctx))
      }
      return await svc.registerProjectService(project.id, {
        name: str(args.name),
        kind: kind || capability || '未分类',
        adapter,
        note: args.note == null ? undefined : str(args.note),
        secret: str(args.secret),
        status,
        attrs,
        expiresAt,
        rotateAt,
      }, ctxActor(ctx))
    },
  },

  'services.remove': {
    level: 'authed',
    async run(svc, args, ctx) {
      await svc.removeProjectService(str(args.id), ctxActor(ctx))
      return { ok: true }
    },
  },

  'services.due': {
    level: 'authed',
    async run(svc, args) {
      return await svc.listDueServices(args.projectId == null ? undefined : str(args.projectId))
    },
  },

  // ---------- 凭据 / 帮助文档（协作与自动化最小登记） ----------
  'controlplanes': {
    level: 'public',
    async run(svc) {
      return { controlplanes: await svc.listControlPlanes() }
    },
  },

  'controlplane.upsert': {
    level: 'manage',
    async run(svc, args) {
      return await svc.upsertControlPlane({
        id: str(args.id) || undefined,
        name: str(args.name),
        repo: str(args.repo),
        version: str(args.version),
        entry: str(args.entry) || 'AGENTS/README.md',
        status: str(args.status) === 'deprecated' ? 'deprecated' : 'active',
        description: str(args.description) || undefined,
      })
    },
  },

  'help': {
    level: 'public',
    async run(svc, args, ctx) {
      const scope = str(args.scope) || ctx.query.scope || 'global'
      // 新：下发原子树（全局一份）；旧 helpDoc 保留兼容已发出去的接入链接
      const { scopes, atoms, tree, checkRun } = await svc.getHelpTree()
      return { scopes, atoms, tree, checkRun, helpDoc: await svc.getHelpDoc(scope) }
    },
  },
  'help.atoms': {
    level: 'public',
    async run(svc) {
      return await svc.getHelpTree()
    },
  },
  'helpdoc.upsert': {
    level: 'authed',
    async run(svc, args) {
      return await svc.upsertHelpDoc({
        id: str(args.id) || undefined, scope: str(args.scope) || 'global',
        title: str(args.title), content: str(args.content), url: str(args.url) || undefined,
      })
    },
  },
  'help.atom.upsert': {
    level: 'authed',
    async run(svc, args) {
      return await svc.upsertHelpAtom({
        id: str(args.id) || undefined,
        parentId: args.parentId === undefined ? undefined : (str(args.parentId) || null),
        scope: isHelpScope(str(args.scope)) ? str(args.scope) as 'architecture' | 'development' | 'operations' : undefined,
        order: args.order === undefined ? undefined : Number(args.order),
        title: str(args.title),
        content: str(args.content),
        audience: str(args.audience) as 'human' | 'ai' | 'both' || undefined,
      })
    },
  },
  'help.atom.move': {
    level: 'authed',
    async run(svc, args) {
      return await svc.moveHelpAtom(str(args.id), {
        ...(args.parentId === undefined ? {} : { parentId: str(args.parentId) || null }),
        ...(args.order === undefined ? {} : { order: Number(args.order) }),
      })
    },
  },
  'help.atom.remove': {
    level: 'authed',
    async run(svc, args) {
      await svc.removeHelpAtom(str(args.id))
      return { ok: true }
    },
  },

  'config.get': {
    level: 'authed',
    async run(svc, args) {
      const project = await resolveProject(svc, str(args.project))
      return await svc.getProjectConfig(project.id)
    },
  },

  'config.set': {
    level: 'authed',
    async run(svc, args) {
      const project = await resolveProject(svc, str(args.project))
      const raw = (args.item && typeof args.item === 'object' ? args.item : args) as Record<string, unknown>
      const item: ConfigItem = {
        key: str(raw.key),
        label: str(raw.label),
        value: raw.value === undefined || raw.value === null || raw.value === '' ? undefined : str(raw.value),
        fromServiceId: raw.fromServiceId === undefined || raw.fromServiceId === null || raw.fromServiceId === '' ? undefined : str(raw.fromServiceId),
        fromShared: raw.fromShared === undefined || raw.fromShared === null || raw.fromShared === '' ? undefined : str(raw.fromShared),
        note: str(raw.note) || undefined,
      }
      return await svc.setConfigItem(project.id, item)
    },
  },

  'config.remove': {
    level: 'authed',
    async run(svc, args) {
      const project = await resolveProject(svc, str(args.project))
      return await svc.removeConfigItem(project.id, str(args.key))
    },
  },

  // ---------- 信息流水（005 v2：一张表通吃、存端零排除、类别先行、规则驱动清理） ----------
  'ledger.category.add': {
    level: 'authed',
    async run(svc, args) {
      return { category: await svc.addLedgerCategory(str(args.name), str(args.description)) }
    },
  },

  'ledger.category.update': {
    level: 'authed',
    async run(svc, args) {
      return { category: await svc.updateLedgerCategory(str(args.name), str(args.description)) }
    },
  },

  'ledger.append': {
    level: 'authed',
    async run(svc, args, ctx) {
      return await svc.appendLedger({
        projectId: str(args.projectId),
        category: str(args.category),
        subject: str(args.subject) || undefined,
        summary: str(args.summary),
        content: str(args.content),
        status: (str(args.status) || undefined) as LedgerStatus | undefined,
        refId: str(args.refId) || undefined,
      }, ctxActor(ctx))
    },
  },

  'ledger.categories': {
    level: 'authed',
    async run(svc) {
      return { categories: await svc.listLedgerCategories() }
    },
  },

  'ledger.rule.set': {
    level: 'authed',
    async run(svc, args) {
      const kind = str(args.kind)
      const rule = kind && kind !== 'none' && Number(args.value) > 0
        ? { kind: kind as 'count' | 'days', value: Number(args.value) }
        : null
      return await svc.setLedgerRule(str(args.category), rule)
    },
  },

  'ledger.sweep': {
    level: 'authed',
    async run(svc) {
      return await svc.sweepLedger()
    },
  },

  'ledger.status.set': {
    level: 'authed',
    async run(svc, args) {
      return { entry: await svc.setLedgerStatus(str(args.id), str(args.status)) }
    },
  },

  'ledger.reply': {
    level: 'authed',
    async run(svc, args, ctx) {
      return {
        entry: await svc.replyLedger(str(args.refId), {
          summary: str(args.summary),
          content: str(args.content),
        }, ctxActor(ctx)),
      }
    },
  },

  'ledger.stats': {
    level: 'authed',
    async run(svc, args, ctx) {
      const q = { ...ctx.query, ...args }
      return { stats: await svc.ledgerStats(str(q.projectId) || undefined) }
    },
  },

  'ledger.search': {
    level: 'authed',
    async run(svc, args, ctx) {
      // GET 检索：动作参数只带 body，query 参数从 ctx 兜底（body 优先）
      const q = { ...ctx.query, ...args }
      return {
        entries: await svc.searchLedger({
          projectId: str(q.projectId) || undefined,
          category: str(q.category) || undefined,
          categories: Array.isArray(q.categories) ? q.categories.map(String).filter(Boolean) : undefined,
          subject: str(q.subject) || undefined,
          status: (str(q.status) || undefined) as LedgerStatus | undefined,
          statuses: Array.isArray(q.statuses) ? q.statuses.map(String).filter(Boolean) as LedgerStatus[] : undefined,
          q: str(q.q) || undefined,
          limit: num(q.limit),
        }),
      }
    },
  },

  'artifact.register': {
    level: 'authed',
    async run(svc, args) {
      return { artifact: await svc.registerArtifact({
        projectId: str(args.projectId), role: str(args.role) as never, kind: str(args.kind),
        summary: str(args.summary), uri: str(args.uri),
        commit: args.commit ? str(args.commit) : undefined,
        checksum: args.checksum ? str(args.checksum) : undefined,
        verdict: args.verdict ? str(args.verdict) as never : undefined,
        evidence: Array.isArray(args.evidence) ? args.evidence as never : undefined,
        refIds: Array.isArray(args.refIds) ? args.refIds.map(String) : undefined,
        requiresHuman: Boolean(args.requiresHuman),
      }) }
    },
  },

  'artifact.list': {
    level: 'authed',
    async run(svc, args, ctx) {
      const q = { ...ctx.query, ...args }
      return { artifacts: await svc.listArtifacts(str(q.projectId), {
        role: str(q.role) || undefined, kind: str(q.kind) || undefined,
      }) }
    },
  },

  'artifact.chain': {
    level: 'authed',
    async run(svc, args, ctx) {
      const q = { ...ctx.query, ...args }
      return { chain: await svc.artifactChain(str(q.rootId)) }
    },
  },

  'artifact.audit': {
    level: 'authed',
    async run(svc, args, ctx) {
      const q = { ...ctx.query, ...args }
      return { passed: await svc.hasAudit(str(q.projectId)) }
    },
  },

  // 通用 RPC：人用界面把 DashboardService 方法名 + 参数直接转过来（同一套服务端规则）
  'rpc': {
    level: 'authed',
    async run(svc, args, ctx) {
      const method = str(args.method)
      if (!RPC_METHODS.has(method)) throw new ActionHttpError(400, `不支持的方法：${method}`)
      // 通用分发不带数据范围：声明了范围的方法只对全量主体放行，避免按 id 越权或泄露跨项目聚合
      const scope = RPC_METHOD_ACCESS[method]?.scope
      if (scope && scope.kind !== 'all' && !ctx.viewer?.global) {
        throw new ActionHttpError(403, `方法 ${method} 需要按数据范围裁剪，当前身份不可用`)
      }
      const callArgs = Array.isArray(args.args) ? (args.args as unknown[]) : []
      const fn = (svc as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[method]
      return { result: await fn.apply(svc, callArgs) }
    },
  },
}
