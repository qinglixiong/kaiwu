/**
 * IndexedDB 数据适配器（纯静态部署用）：实现 DataSource 端口，底层用 Dexie。
 * 需要 `pnpm install`（dexie）且只在浏览器环境运行。
 */

import { Dexie } from 'dexie'
import type { DataSource, Entity, Id, ListQuery, Page } from '../../kernel/ports/data-source.ts'
import { paginateOffset } from '../../kernel/domain/pagination.ts'
import { compareValues } from '../../kernel/domain/compare.ts'

interface Row<T> {
  id: Id
  value: T
}

export class IndexedDbDataSource<T extends Entity> implements DataSource<T> {
  private readonly db: Dexie
  private readonly tableName: string

  constructor(dbName: string, store: string) {
    this.db = new Dexie(dbName)
    this.tableName = store
    this.db.version(1).stores({ [store]: 'id' })
  }

  private table() {
    return this.db.table<Row<T>, Id>(this.tableName)
  }

  async get(id: Id): Promise<T | null> {
    const row = await this.table().get(id)
    return row ? row.value : null
  }

  async list(query: ListQuery = {}): Promise<Page<T>> {
    let arr = (await this.table().toArray()).map((r) => r.value)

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

    return { rows: paginateOffset(arr, query.offset ?? 0, query.limit ?? arr.length) }
  }

  async save(entity: T): Promise<void> {
    await this.table().put({ id: entity.id, value: entity })
  }

  async remove(id: Id): Promise<void> {
    await this.table().delete(id)
  }
}
