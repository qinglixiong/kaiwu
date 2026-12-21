/**
 * DataSource 端口（插座）——数据层的唯一契约。
 * 业务只认这个"插座"，不认 IndexedDB / HTTP / SQL / 内存。
 * 切部署形态 = 换一个实现此接口的适配器，业务与领域代码零改动。
 */

import type { AggregateRow, AggregateSpec, GroupedQueryPage, GroupedQuerySpec, KeyPage, KeyQuerySpec, QueryPage, QuerySpec } from '../domain/query.ts'

export type Id = string

/** 所有可持久化实体都带 id */
export interface Entity {
  id: Id
}

export interface ListQuery {
  /** 简单等值过滤；更复杂查询由具体适配器扩展 */
  where?: Record<string, unknown>
  orderBy?: { field: string; direction: 'asc' | 'desc' }
  limit?: number
  offset?: number
  /** 大表游标分页：优先于 offset */
  cursor?: string
}

/** 写入选项：期望版本用于乐观锁（表声明了 version 列才生效） */
export interface SaveOptions {
  expectVersion?: number
}

export interface Page<T> {
  rows: T[]
  nextCursor?: string
}

export interface DataSource<T extends Entity> {
  get(id: Id): Promise<T | null>
  list(query?: ListQuery): Promise<Page<T>>
  save(entity: T, options?: SaveOptions): Promise<void>
  remove(id: Id): Promise<void>
  /** 多操作原子工作单元；内存适配器直接串行执行，SQL 适配器包真实事务 */
  transaction?<R>(work: (tx: DataSource<T>) => Promise<R>): Promise<R>
  /**
   * 结构化查询（过滤/排序/关键字/键集游标）：能下推就下推，不能下推的适配器不实现，
   * 由 querySource 走等价内存求值。业务一律用 querySource/aggregateSource，不判断适配器类型。
   */
  select?(spec: QuerySpec): Promise<QueryPage<T>>
  /** 分组查询下推（组聚合 + 组键游标 + 组内排序）：不能下推时由 groupedQuerySource 走等价内存求值 */
  selectGrouped?(spec: GroupedQuerySpec): Promise<GroupedQueryPage<T>>
  /** 匹配结果键查询下推（只返回 id，按 id 升序键集游标）：供服务端「选择全部结果」使用 */
  selectKeys?(spec: KeyQuerySpec): Promise<KeyPage>
  /** 分组聚合（count/sum/avg/min/max）：大批量统计走数据库，不把行拉进内存 */
  aggregate?(spec: AggregateSpec): Promise<AggregateRow[]>
  /** 可查询字段白名单：声明后未知字段一律报错，避免"条件写错却静默返回全集" */
  readonly fields?: readonly string[]
}
