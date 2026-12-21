/**
 * 热铁盒 KV 数据适配器：实现 DataSource 端口，跑在热铁盒云函数里。
 *
 * 平台约束（docs.retiehe.com/host/database.html）：
 * - 值是字符串、≤65535 字符 → 实体一律 JSON.stringify；
 * - get / listKeys 异步，set / delete 同步；
 * - 键名只允许 ASCII 字母/数字/_/- → 用 `keyPart` 把非法字符（如 status: 的冒号）转成 `-`。
 *
 * 业务与领域代码永远不认识这个文件——它们只认 DataSource 端口。
 */

import type { DataSource, Entity, Id, ListQuery, Page } from '../../kernel/ports/data-source.ts'
import { compareValues } from '../../kernel/domain/compare.ts'
import { paginateCursor, paginateOffset } from '../../kernel/domain/pagination.ts'
import {
  runAggregateInMemory,
  runGroupedQueryInMemory,
  runKeyQueryInMemory,
  runQueryInMemory,
  type AggregateRow,
  type AggregateSpec,
  type GroupedQueryPage,
  type GroupedQuerySpec,
  type KeyPage,
  type KeyQuerySpec,
  type QueryPage,
  type QuerySpec,
} from '../../kernel/domain/query.ts'

/** 热铁盒注入的 Database 实例（只用到这几个方法） */
export interface HotboxDatabase {
  get(key: string): Promise<string | null>
  /** 可选批量读取：远端 KV 一次查回多个键，避免 list() 逐键往返；没有实现的运行时退回并行 get。 */
  getMany?(keys: readonly string[]): Promise<Map<string, string | null>>
  set(key: string, value: string): void
  delete(key: string): void
  listKeys(): Promise<string[]>
}

type DatabaseCtor = new (name: string) => HotboxDatabase

/** 读取热铁盒注入的全局 Database；不在云函数里时明确报错。 */
export function getHotboxDatabase(name: string): HotboxDatabase {
  const ctor = (globalThis as unknown as { Database?: DatabaseCtor }).Database
  if (!ctor) throw new Error('热铁盒 Database 全局不存在（只能在热铁盒云函数中运行）')
  return new ctor(name)
}

/** 键名片段：只保留 ASCII 字母/数字/_/-，其余转 `-`（如 `status:p1` → `status-p1`）。 */
export function keyPart(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, '-')
}

export class HotboxDataSource<T extends Entity> implements DataSource<T> {
  private readonly db: HotboxDatabase
  private readonly prefix: string

  constructor(db: HotboxDatabase, collection: string) {
    this.db = db
    this.prefix = `hs_${collection}_`
  }

  private key(id: Id): string {
    return this.prefix + keyPart(id)
  }

  async get(id: Id): Promise<T | null> {
    const raw = await this.db.get(this.key(id))
    if (raw == null) return null
    try {
      return JSON.parse(raw) as T
    } catch {
      return null
    }
  }

  /** KV 无服务端索引：所有查询共用一次批量读取，随后在适配器内按内核语义等价求值。 */
  private async loadAll(): Promise<T[]> {
    const allKeys = await this.db.listKeys()
    const keys = allKeys.filter((key) => key.startsWith(this.prefix))
    const rows: T[] = []
    let entries: [string, string | null][]
    if (this.db.getMany) {
      const map = await this.db.getMany(keys)
      entries = keys.map((key) => [key, map.get(key) ?? null])
    } else {
      // 热铁盒注入的本地 KV 没有 getMany：小并发批量读，仍远快于逐个串行往返。
      entries = []
      for (let i = 0; i < keys.length; i += 20) {
        const chunk = keys.slice(i, i + 20)
        const values = await Promise.all(chunk.map((key) => this.db.get(key)))
        chunk.forEach((key, j) => entries.push([key, values[j] ?? null]))
      }
    }
    for (const [, raw] of entries) {
      if (raw == null) continue
      try {
        rows.push(JSON.parse(raw) as T)
      } catch {
        // 非本集合 JSON 的脏键跳过
      }
    }

    return rows
  }

  async list(query: ListQuery = {}): Promise<Page<T>> {
    let arr = await this.loadAll()
    if (query.where) {
      const where = query.where
      arr = arr.filter((r) =>
        Object.entries(where).every(([k, v]) => (r as Record<string, unknown>)[k] === v),
      )
    }
    if (query.orderBy) {
      const { field, direction } = query.orderBy
      arr = [...arr].sort((a, b) => {
        const cmp = compareValues(
          (a as Record<string, unknown>)[field],
          (b as Record<string, unknown>)[field],
        )
        return direction === 'desc' ? -cmp : cmp
      })
    }

    const limit = query.limit ?? arr.length
    if (query.cursor != null) {
      const { rows: page, nextCursor } = paginateCursor(arr, (r) => String(r.id), query.cursor, limit)
      return { rows: page, nextCursor }
    }
    return { rows: paginateOffset(arr, query.offset ?? 0, limit) }
  }

  async select(spec: QuerySpec = {}): Promise<QueryPage<T>> {
    return runQueryInMemory(await this.loadAll(), spec)
  }

  async selectGrouped(spec: GroupedQuerySpec): Promise<GroupedQueryPage<T>> {
    return runGroupedQueryInMemory(await this.loadAll(), spec)
  }

  async selectKeys(spec: KeyQuerySpec = {}): Promise<KeyPage> {
    return runKeyQueryInMemory(await this.loadAll(), spec)
  }

  async aggregate(spec: AggregateSpec): Promise<AggregateRow[]> {
    return runAggregateInMemory(await this.loadAll(), spec)
  }

  async save(entity: T): Promise<void> {
    this.db.set(this.key(entity.id), JSON.stringify(entity))
  }

  async remove(id: Id): Promise<void> {
    this.db.delete(this.key(id))
  }

  async transaction<R>(work: (tx: DataSource<T>) => Promise<R>): Promise<R> {
    // 热铁盒 KV 无事务：单文件串行执行，语义退化为"照常执行"。
    return work(this)
  }
}
