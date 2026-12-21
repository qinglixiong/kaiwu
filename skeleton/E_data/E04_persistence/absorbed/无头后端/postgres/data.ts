/**
 * Postgres 数据适配器：实现 DataSource 端口。
 * 驱动不进地基：组合根注入 query(text, params)，本项目只生成 SQL 与映射 JSON。
 * 一行一实体：id 主键，data JSONB/TEXT 存实体。
 */
import type { DataSource, Entity, Id, ListQuery, Page } from '../../kernel/ports/data-source.ts'
import { compareValues } from '../../kernel/domain/compare.ts'
import { paginateCursor, paginateOffset } from '../../kernel/domain/pagination.ts'

export interface SqlQuery {
  (text: string, params?: readonly unknown[]): Promise<unknown[]>
}

function safeName(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`Postgres 表名不合法：${name}`)
  return name
}

export class PostgresDataSource<T extends Entity> implements DataSource<T> {
  private readonly query: SqlQuery
  private readonly table: string

  constructor(deps: { query: SqlQuery; table: string }) {
    this.query = deps.query
    this.table = safeName(deps.table)
  }

  private row(value: unknown): T | null {
    const data = (value as { data?: unknown } | undefined)?.data
    if (typeof data !== 'string' && typeof data !== 'object') return null
    try { return (typeof data === 'string' ? JSON.parse(data) : data) as T } catch { return null }
  }

  async get(id: Id): Promise<T | null> {
    const rows = await this.query(`SELECT data FROM ${this.table} WHERE id = $1`, [id])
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
      `INSERT INTO ${this.table} (id, data) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
      [entity.id, JSON.stringify(entity)],
    )
  }

  async remove(id: Id): Promise<void> {
    await this.query(`DELETE FROM ${this.table} WHERE id = $1`, [id])
  }
}
