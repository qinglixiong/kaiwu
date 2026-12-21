/**
 * SQLite 数据适配器：实现 DataSource 端口，底层用 Node 自带 node:sqlite（无新增依赖）。
 * 一行一实体：id 为主键，data 存 JSON。由组合根注入文件路径和表名。
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import type { DataSource, Entity, Id, ListQuery, Page } from '../../kernel/ports/data-source.ts'
import { compareValues } from '../../kernel/domain/compare.ts'
import { paginateCursor, paginateOffset } from '../../kernel/domain/pagination.ts'

interface Statement {
  get(...args: unknown[]): unknown
  all(...args: unknown[]): unknown[]
  run(...args: unknown[]): unknown
}
interface Database {
  exec(sql: string): void
  prepare(sql: string): Statement
  close(): void
}
interface Row { data: string }

const require = createRequire(import.meta.url)
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (file: string) => Database }

function safeName(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`SQLite 表名不合法：${name}`)
  return name
}

export class SqliteDataSource<T extends Entity> implements DataSource<T> {
  private readonly db: Database
  private readonly table: string

  constructor(deps: { file: string; table: string }) {
    mkdirSync(path.dirname(path.resolve(deps.file)), { recursive: true })
    this.table = safeName(deps.table)
    this.db = new DatabaseSync(deps.file)
    this.db.exec(`CREATE TABLE IF NOT EXISTS ${this.table} (id TEXT PRIMARY KEY, data TEXT NOT NULL)`)
  }

  private row(value: unknown): T | null {
    const data = (value as Row | undefined)?.data
    if (typeof data !== 'string') return null
    try { return JSON.parse(data) as T } catch { return null }
  }

  async get(id: Id): Promise<T | null> {
    return this.row(this.db.prepare(`SELECT data FROM ${this.table} WHERE id = ?`).get(id))
  }

  async list(query: ListQuery = {}): Promise<Page<T>> {
    let arr = this.db.prepare(`SELECT data FROM ${this.table}`).all()
      .map((r) => this.row(r)).filter((r): r is T => r != null)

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
    this.db.prepare(`INSERT INTO ${this.table} (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data`)
      .run(entity.id, JSON.stringify(entity))
  }

  async remove(id: Id): Promise<void> {
    this.db.prepare(`DELETE FROM ${this.table} WHERE id = ?`).run(id)
  }

  async transaction<R>(work: (tx: DataSource<T>) => Promise<R>): Promise<R> {
    return work(this)
  }

  close(): void { this.db.close() }
}
