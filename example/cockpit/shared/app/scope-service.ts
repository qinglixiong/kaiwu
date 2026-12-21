/**
 * 服务边界的数据范围执行点（PEP）：项目行的"能不能看"在服务调用处一次判完。
 *
 * 为什么在这里：动作处理器、通用 rpc 分发、将来的新入口最后都会落到 DashboardService 的方法上；
 * 把校验挂在服务边界，新增动作不会因为"忘了写检查"而越权（默认失败关闭）。
 *
 * 规则来源只有一处：PROJECT_ACTION_ACCESS.projects.scope（与项目清单裁剪同一份声明）。
 * 越界一律按 404 处理——不向调用方泄露"这个项目存在但你不能看"。
 */
import type { DashboardService } from './service.ts'
import type { ScopeSubject } from '@kernel/domain/scope.ts'
import { inScope } from '@kernel/domain/scope.ts'
import { PROJECT_ACTION_ACCESS } from './action-access.ts'
import { ActionHttpError } from './errors.ts'

/** 项目行的数据范围：与 projects 清单使用同一份声明 */
export const PROJECT_ROW_SCOPE = PROJECT_ACTION_ACCESS.projects?.scope ?? { kind: 'member', field: 'id' }

/** 服务方法绑定的资源：新增带项目维度的方法必须在这里登记（测试守着未登记即失败） */
export type ServiceBinding =
  | 'project'
  | 'project-input'
  | 'project-ref'
  | 'projects-query'
  | 'runtime'
  | 'task'
  | 'service'
  | 'ledger'
  | 'artifact'
  | 'project-or-global'
  | 'global'
  | 'self'

export const SERVICE_BINDINGS: Readonly<Record<string, ServiceBinding>> = {
  // 第一个参数就是项目 id
  brief: 'project',
  getStatus: 'project',
  reportProgress: 'project',
  listTasks: 'project',
  listActiveTasks: 'project',
  startWork: 'project',
  addProgress: 'project',
  listProgress: 'project',
  addDecision: 'project',
  listDecisions: 'project',
  checkin: 'project',
  checkout: 'project',
  listWorkspaces: 'project',
  log: 'project',
  listLogs: 'project',
  registerProjectService: 'project',
  listProjectServices: 'project',
  listServicesRaw: 'project',
  revealProjectServiceSecret: 'project',
  getProjectConfig: 'project',
  setConfigItem: 'project',
  removeConfigItem: 'project',
  buildConfig: 'project',
  listArtifacts: 'project',
  hasAudit: 'project',
  workbench: 'project',
  rotateRuntimeId: 'project',
  archiveProject: 'project',
  restoreProject: 'project',
  // 按项目名/标识查询（含仓库地址）：命中后按 id 判可见
  findProject: 'project-ref',
  getProject: 'project-ref',
  // 项目清单：带 ids 就逐个核对，不带 ids 只对全量主体放行
  listProjects: 'projects-query',
  listArchivedProjects: 'projects-query',
  // 运行标识 → 项目：解析后按项目判
  resolveRuntime: 'runtime',
  // 项目 id 在入参对象上
  createTask: 'project-input',
  appendLedger: 'project-input',
  registerArtifact: 'project-input',
  registerService: 'project-input',
  // 第一个参数是任务 id：先查到所属项目再判
  getTask: 'task',
  updateTask: 'task',
  claim: 'task',
  renewLease: 'task',
  release: 'task',
  forceReleaseTask: 'task',
  finishWork: 'task',
  // 第一个参数是服务 id
  updateProjectService: 'service',
  removeProjectService: 'service',
  listServiceHistory: 'service',
  getServiceReferences: 'service',
  // 第一个参数是流水条目 id
  setLedgerStatus: 'ledger',
  replyLedger: 'ledger',
  // 第一个参数是交付物根 id
  artifactChain: 'artifact',
  // 项目可选：给了项目就判项目，没给就是跨项目视图（只对全量主体放行）
  searchLedger: 'project-or-global',
  searchLedgerPage: 'project-or-global',
  searchLedgerGroups: 'project-or-global',
  searchLedgerKeys: 'project-or-global',
  ledgerStats: 'project-or-global',
  listServices: 'project-or-global',
  listDueServices: 'project-or-global',
  // 跨项目聚合 / 全局治理：只对全量主体放行（流水清理与保留规则会影响所有项目）
  listOverviews: 'global',
  listAllProjectServices: 'global',
  sweepLedger: 'global',
  setLedgerRule: 'global',
  // 个人视图同步：归属由登录主体注入（服务端追加 ownerId，不接受客户端传归属）
  getTableViewSync: 'self',
  saveTableViewSync: 'self',
}

/** self 方法的客户端可见参数个数：超出部分丢弃，ownerId 一律由 viewer 追加 */
const SELF_ARG_COUNT: Readonly<Record<string, number>> = {
  getTableViewSync: 1,
  saveTableViewSync: 2,
}

function projectIdOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/** 项目可见性：失败关闭（无主体 / 无成员关系 / 未知规则都算不可见） */
export function canSeeProject(viewer: ScopeSubject | null | undefined, projectId: string): boolean {
  if (!projectId) return false
  return inScope(PROJECT_ROW_SCOPE, viewer, { id: projectId })
}

function assertProject(viewer: ScopeSubject | null | undefined, projectId: string, what = '项目'): void {
  if (!projectId) throw new ActionHttpError(400, `缺少${what} id`)
  if (!canSeeProject(viewer, projectId)) throw new ActionHttpError(404, `${what}不存在：${projectId}`)
}

function assertGlobal(viewer: ScopeSubject | null | undefined, what: string): void {
  if (!viewer?.global) throw new ActionHttpError(403, `${what}需要全量数据范围，当前身份不可用`)
}

/**
 * 用数据范围主体包一层服务：项目维度的调用先判范围，再按原签名转发。
 * 只包登记过的方法；其它方法原样透传（与项目无关的域能力不受影响）。
 */
export function scopedService(svc: DashboardService, viewer: ScopeSubject | null | undefined): DashboardService {
  const raw = svc as unknown as Record<string, (...args: unknown[]) => unknown>
  const cache = new Map<string, unknown>()

  const call = async (name: string, args: unknown[]): Promise<unknown> => {
    await guard(name, args)
    const binding = SERVICE_BINDINGS[name]
    const finalArgs = binding === 'self'
      ? [...args.slice(0, SELF_ARG_COUNT[name] ?? 0), viewer?.actorId ?? '']
      : args
    return await raw[name]!.apply(svc, finalArgs)
  }

  const guard = async (name: string, args: unknown[]): Promise<void> => {
    const binding = SERVICE_BINDINGS[name]
    if (!binding) return
    switch (binding) {
      case 'project':
        return assertProject(viewer, projectIdOf(args[0]))
      case 'project-ref': {
        const ref = projectIdOf(args[0])
        if (!ref) throw new ActionHttpError(400, '缺少项目标识')
        const hit = await raw.findProject!.call(svc, ref) as { id?: string } | null
        if (!hit) throw new ActionHttpError(404, `项目不存在：${ref}`)
        return assertProject(viewer, projectIdOf(hit.id))
      }
      case 'projects-query': {
        const ids = args[0]
        if (!Array.isArray(ids)) return assertGlobal(viewer, '项目全量清单')
        for (const id of ids) assertProject(viewer, projectIdOf(id))
        return
      }
      case 'runtime': {
        const runtimeId = projectIdOf(args[0])
        if (!runtimeId) throw new ActionHttpError(400, '缺少运行标识')
        const hit = await raw.resolveRuntime!.call(svc, runtimeId) as { project?: { id?: string } } | null
        if (!hit?.project) throw new ActionHttpError(404, `运行标识不存在：${runtimeId}`)
        return assertProject(viewer, projectIdOf(hit.project.id))
      }
      case 'project-input': {
        const input = (args[0] ?? {}) as { projectId?: unknown }
        return assertProject(viewer, projectIdOf(input.projectId))
      }
      case 'task': {
        const taskId = projectIdOf(args[0])
        if (!taskId) throw new ActionHttpError(400, '缺少任务 id')
        const task = await raw.getTask!.call(svc, taskId) as { projectId?: string } | null
        if (!task) throw new ActionHttpError(404, `任务不存在：${taskId}`)
        return assertProject(viewer, projectIdOf(task.projectId), '任务所属项目')
      }
      case 'service': {
        const serviceId = projectIdOf(args[0])
        if (!serviceId) throw new ActionHttpError(400, '缺少服务 id')
        const services = await raw.listAllProjectServices!.call(svc) as { id: string; projectId: string }[]
        const hit = services.find((s) => s.id === serviceId)
        if (!hit) throw new ActionHttpError(404, `服务不存在：${serviceId}`)
        return assertProject(viewer, hit.projectId, '服务所属项目')
      }
      case 'ledger': {
        const entryId = projectIdOf(args[0])
        if (!entryId) throw new ActionHttpError(400, '缺少流水条目 id')
        const entry = await raw.getLedgerEntry!.call(svc, entryId) as { projectId?: string } | null
        if (!entry) throw new ActionHttpError(404, `流水条目不存在：${entryId}`)
        return assertProject(viewer, projectIdOf(entry.projectId))
      }
      case 'artifact': {
        const rootId = projectIdOf(args[0])
        if (!rootId) throw new ActionHttpError(400, '缺少交付物根 id')
        const chain = await raw.artifactChain!.call(svc, rootId) as { projectId?: string }[]
        const first = chain[0]
        if (!first) throw new ActionHttpError(404, `交付物不存在：${rootId}`)
        return assertProject(viewer, projectIdOf(first.projectId))
      }
      case 'project-or-global': {
        const arg = args[0]
        const projectId = typeof arg === 'string'
          ? projectIdOf(arg)
          : projectIdOf((arg as { projectId?: unknown } | undefined)?.projectId)
        if (projectId) return assertProject(viewer, projectId)
        return assertGlobal(viewer, '跨项目视图')
      }
      case 'global':
        return assertGlobal(viewer, '跨项目聚合')
      case 'self':
        if (!viewer?.actorId) throw new ActionHttpError(403, '需要登录身份')
        return
      default:
        return
    }
  }

  return new Proxy(svc as object, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver)
      if (typeof prop !== 'string' || typeof value !== 'function') return value
      if (!SERVICE_BINDINGS[prop]) return value
      const cached = cache.get(prop)
      if (cached) return cached
      const wrapped = (...args: unknown[]) => call(prop, args)
      cache.set(prop, wrapped)
      return wrapped
    },
  }) as DashboardService
}