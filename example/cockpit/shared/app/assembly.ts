/**
 * 项目装配（自包含）：用组合根注入的能力实例化领域服务，并收敛页面可用的运行时形状。
 * 只装配 Service，不注册 action——action 胶水依赖 req/auth，属组合根职责。
 * 只 import 内核端口与自己项目，不碰 backends / frontends。
 */

import type { DataSource, Entity } from '@kernel/ports/data-source.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { Clock } from '@kernel/ports/clock.ts'
import type { Logger } from '@kernel/ports/logger.ts'
import type { AdapterCatalog } from '@kernel/ports/service-adapter.ts'
import type { RuntimeConfigSource } from './config-provider.ts'
import { createDashboardService, type DashboardService } from './service.ts'
import type { AdminApi } from './admin.ts'

/**
 * 页面可用能力契约：组合根装配产出，页面从项目公开面取用。
 * 具体服务实例或远程代理由组合根决定，页面不认识 entry。
 */
export interface ShellRuntime {
  dashboard: DashboardService
  admin?: AdminApi
}

export interface DashboardAssemblyDeps {
  source: <T extends Entity>(collection: string) => DataSource<T>
  ids: IdGenerator
  clock: Clock
  logger?: Logger
  /** 随机字节；测试可注入固定值 */
  random?: (n: number) => Uint8Array
  configSource?: RuntimeConfigSource
  /** 敏感动作审计（凭据明文取用等） */
  audit?: (action: string, label: string) => Promise<void>
  /** 服务适配器目录（用于服务列表脱敏适配器密钥字段） */
  adapterCatalog?: AdapterCatalog
}

/** 返回一个工厂：组合根在拿到数据源后调用它得到 Service 实例。 */
export function assembleDashboard(deps: DashboardAssemblyDeps): DashboardService {
  const source = <T extends Entity>(collection: string) => deps.source<T>(collection)
  return createDashboardService({
    projects: source('projects'),
    tasks: source('tasks'),
    leases: source('leases'),
    decisions: source('decisions'),
    statuses: source('statuses'),
    workspaces: source('workspaces'),
    logs: source('logs'),
    services: source('services'),
    serviceHistory: source('service_history'),
    configs: source('configs'),
    progress: source('progress'),
    helpdocs: source('helpdocs'),
    helpAtoms: source('help_atoms'),
    helpChecks: source('help_checks'),
    controlplanes: source('controlplanes'),
    runtimeIds: source('runtime_ids'),
    ledger: source('ledger'),
    // 集合名避让：不能以 ledger 开头，否则 KV 键前缀与流水表重叠（注册行会被当成流水捞出来）
    ledgerCategories: source('ledgerreg'),
    // 专家交付物登记（黑板制品区）：独立集合，字段契约见地基 kernel/domain/artifact.ts
    artifacts: source('artifacts'),
    // 用户表格视图偏好：按账号跨设备同步
    tableViews: source('tableviews'),
    ids: deps.ids,
    clock: deps.clock,
    logger: deps.logger,
    random: deps.random,
    configSource: deps.configSource,
    audit: deps.audit,
    adapterCatalog: deps.adapterCatalog,
  })
}
