/**
 * 内存数据适配器：实现 DataSource 端口。测试/演示用，零依赖。
 */

import type { DataSource, Entity, Id, ListQuery, Page } from '../../kernel/ports/data-source.ts'
import { paginateCursor, paginateOffset } from '../../kernel/domain/pagination.ts'
import { compareValues } from '../../kernel/domain/compare.ts'

export class MemoryDataSource<T extends Entity> implements DataSource<T> {
  private rows = new Map<Id, T>()

  async get(id: Id): Promise<T | null> {
    return this.rows.get(id) ?? null
  }

  async list(query: ListQuery = {}): Promise<Page<T>> {
    let arr = [...this.rows.values()]

    if (query.where) {
      const where = query.where
      arr = arr.filter((r) =>
        Object.entries(where).every(([k, v]) => (r as Record<string, unknown>)[k] === v),
      )
    }

    if (query.orderBy) {
      const { field, direction } = query.orderBy
      arr = [...arr].sort((a, b) => {
        const av = (a as Record<string, unknown>)[field]
        const bv = (b as Record<string, unknown>)[field]
        const cmp = compareValues(av, bv)
        return direction === 'desc' ? -cmp : cmp
      })
    }

    const limit = query.limit ?? arr.length
    if (query.cursor != null) {
      const { rows, nextCursor } = paginateCursor(arr, (r) => r.id, query.cursor, limit)
      return { rows, nextCursor }
    }
    return { rows: paginateOffset(arr, query.offset ?? 0, limit) }
  }

  async save(entity: T): Promise<void> {
    // 深拷贝，隔离外部修改
    this.rows.set(entity.id, structuredClone(entity))
  }

  async remove(id: Id): Promise<void> {
    this.rows.delete(id)
  }

  async transaction<R>(work: (tx: DataSource<T>) => Promise<R>): Promise<R> {
    // 内存单实例无并发写，串行即可；真实事务语义由 SQL 适配器提供
    return work(this)
  }
}
