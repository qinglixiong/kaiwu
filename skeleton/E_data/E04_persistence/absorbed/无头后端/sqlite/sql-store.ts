/**
 * SQLite SqlStore 适配器（007）：node:sqlite 直执行，标准 SQL 语义。
 * 语句逐条落地，exec 返回 SELECT 行；与 Turso 适配器同一套 SQL 可互换。
 */
import { createRequire } from 'node:module'
import type { SqlStore } from '../../kernel/ports/server.ts'

const require = createRequire(import.meta.url)
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: unknown }

interface Statement {
  run(...args: unknown[]): unknown
  all(...args: unknown[]): unknown[]
}
interface Database {
  exec(sql: string): void
  prepare(sql: string): Statement
}

export function createSqliteStore(deps: { file?: string; database?: Database }): SqlStore {
  const db: Database = deps.database
    ?? new (DatabaseSync as new (file: string) => Database)(deps.file ?? ':memory:')
  let txDepth = 0
  const store: SqlStore = {
    async exec(text, params = []) {
      const stmt = db.prepare(text)
      const upper = text.trim().slice(0, 6).toUpperCase()
      // PRAGMA 也返回行（列演进探测靠它）；漏掉会让缺列探测拿到空集、ALTER 必撞重复列
      // RETURNING 同样产出行（比较写/唯一约束抢锁靠它判断是否命中），不能当成纯写入丢掉
      if (upper.startsWith('SELECT') || upper.startsWith('PRAGMA') || /\bRETURNING\b/i.test(text)) {
        return stmt.all(...params) as Record<string, unknown>[]
      }
      stmt.run(...params)
      return []
    },
    async batch(statements) {
      for (const s of statements) await store.exec(s.text, s.params ?? [])
    },
    async transaction(work) {
      // 嵌套调用直接复用当前事务；只有最外层负责 BEGIN / COMMIT / ROLLBACK。
      if (txDepth > 0) return work(store)
      db.exec('BEGIN IMMEDIATE')
      txDepth += 1
      try {
        const result = await work(store)
        db.exec('COMMIT')
        return result
      } catch (error) {
        try { db.exec('ROLLBACK') } catch { /* 回滚失败不掩盖原始错误 */ }
        throw error
      } finally {
        txDepth -= 1
      }
    },
  }
  return store
}
