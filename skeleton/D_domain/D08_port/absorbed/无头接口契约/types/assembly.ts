/**
 * 模块组装端口（内核）：纯类型，无部署开关、无业务类型。
 * 组合根注入通用能力，模块用它们造出领域服务返回。
 */

import type { DataSource } from './data-source.ts'
import type { IdGenerator } from './id.ts'
import type { Clock } from './clock.ts'
import type { Logger } from './logger.ts'

/** 组合根交给模块的能力；具体实体类型由模块在自己的 assembly 里收窄。 */
export interface AssemblyContext {
  /** 按集合名取数据源；实现由组合根按部署/配置选，模块不认识 */
  source: <T extends { id: string }>(collection: string) => DataSource<T>
  ids: IdGenerator
  clock: Clock
  logger?: Logger
}


/** 浏览器读缓存规则（项目声明，地基通用实现消费；不包含具体业务方法名）。 */
export interface RemoteReadCacheRule {
  /** 数据在这段时间内直接命中内存缓存（毫秒） */
  ttlMs: number
  /** TTL 过期后允许作为旧数据兜底/后台刷新的额外窗口（毫秒） */
  staleMs?: number
}

export interface RemoteCachePolicy {
  /** 读方法 → 缓存规则；未列出的方法不缓存 */
  reads?: Record<string, RemoteReadCacheRule>
  /** 写方法 → 成功后失效的读资源；'*' 表示全部清空 */
  writes?: Record<string, readonly string[] | '*'>
  /** 明确绕过缓存的敏感/特殊方法（用于策略完整性与审计，不参与缓存） */
  bypass?: readonly string[]
}
