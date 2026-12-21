/** 服务端应用壳通用端口：请求、响应、KV、数据源工厂；零 IO。 */
import type { DataSource, Entity } from './data-source.ts'

export interface NormalizedRequest {
  method: string
  action: string
  query: Record<string, string>
  headers: Record<string, string>
  cookies: Record<string, string>
  body: Record<string, unknown>
}

export interface ApiCookie {
  name: string
  value: string
  options?: Record<string, unknown>
}

export interface ApiResult {
  status: number
  body: unknown
  text?: boolean
  cookies?: ApiCookie[]
  /** 项目/应用壳声明的响应头（如公开只读接口的 Cache-Control）；部署层负责落地。 */
  headers?: Record<string, string>
}

export interface KeyValueStore {
  get(key: string): Promise<string | null>
  set(key: string, value: string): void
  delete(key: string): void
  listKeys(): Promise<string[]>
}

/**
 * 通用 SQL 端口（007）：地基只提供连接与执行，不拥有任何表。
 * DDL 与表结构归项目层（schema 注册表），适配器只负责把 SQL 送到具体数据库。
 * exec 返回 SELECT 的行（对象数组）；带 RETURNING 的写语句也返回命中的行（比较写靠它判断是否命中）；
 * 纯写入（无 SELECT/PRAGMA/RETURNING）返回空数组。
 */
export interface SqlStore {
  exec(text: string, params?: readonly unknown[]): Promise<Record<string, unknown>[]>
  /** 顺序执行一批语句（适配器保证逐条落地，失败即抛）；用于幂等 DDL 与迁移。 */
  batch(statements: { text: string; params?: readonly unknown[] }[]): Promise<void>
  /** 事务（可选）：把一组读写包在同一个事务里，抛错自动回滚；不支持的适配器不实现。 */
  transaction?<R>(work: (tx: SqlStore) => Promise<R>): Promise<R>
}

export type SourceFactory = <T extends Entity>(collection: string) => DataSource<T>

/** 地基服务端标准入口：部署组合根用统一参数装配各项目 API（003）。 */
export type ServerApiFactory = (deps: {
  bootstrap: string
  db: KeyValueStore
  source: SourceFactory
  /** 部署平台注入的本地私有 env；项目按自己的键前缀取管理凭据。 */
  env: Record<string, string>
}) => (req: NormalizedRequest) => Promise<ApiResult>
