/**
 * SQL JSON 行适配器：把任意“执行一行一 JSON 的 SQL”后端统一成 DataSource 端口。
 * 过滤、排序、分页沿用内核纯函数；后端只负责 SQL 执行，不认识业务。
 */
import type { DataSource, Entity, Id, ListQuery, Page } from '../../kernel/ports/data-source.ts'
import { compareValues } from '../../kernel/domain/compare.ts'
import { paginateCursor, paginateOffset } from '../../kernel/domain/pagination.ts'

export interface SqlQuery {
  (text: string, params?: readonly unknown[]): Promise<unknown[]>
}

export function safeTableName(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`SQL 表名不合法：${name}`)
  return name
}

export class JsonSqlDataSource<T extends Entity> implements DataSource<T> {
  protected readonly query: SqlQuery
  protected readonly table: string

  constructor(deps: { query: SqlQuery; table: string }) {
    this.query = deps.query
    this.table = safeTableName(deps.table)
  }

  protected row(value: unknown): T | null {
    const data = (value as { data?: unknown } | undefined)?.data
    if (typeof data === 'string') {
      try { return JSON.parse(data) as T } catch { return null }
    }
    return data && typeof data === 'object' ? data as T : null
  }

  async get(id: Id): Promise<T | null> {
    const rows = await this.query(`SELECT data FROM ${this.table} WHERE id = ?`, [id])
    return this.row(rows[0])
  }

  async list(query: ListQuery = {}): Promise<Page<T>> {
    const rows = await this.query(`SELECT data FROM ${this.table}`)
    let arr = rows.map((r) => this.row(r)).filter((r): r is T => r != null)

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
      const { rows: page, nextCursor } = paginateCursor(arr, (r) => r.id, query.cursor, limit)
      return { rows: page, nextCursor }
    }
    return { rows: paginateOffset(arr, query.offset ?? 0, limit) }
  }

  async save(entity: T): Promise<void> {
    await this.query(
      `INSERT INTO ${this.table} (id, data) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data`,
      [entity.id, JSON.stringify(entity)],
    )
  }

  async remove(id: Id): Promise<void> {
    await this.query(`DELETE FROM ${this.table} WHERE id = ?`, [id])
  }
}
