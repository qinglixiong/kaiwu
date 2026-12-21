/**
 * Turso SqlStore 适配器（007）：复用 Hrana HTTP 执行器，标准 SQL 语义。
 * 与 SQLite 适配器同一套 SQL 可互换；batch 顺序执行，失败即抛。
 */
import { createTursoSql, createTursoSqlBatch, startTursoTransaction, type TursoSql } from './http.ts'
import type { SqlStore } from '../../kernel/ports/server.ts'

export function createTursoStore(deps: { url: string; token: string; fetch?: typeof fetch }): SqlStore {
  const sql: TursoSql = createTursoSql(deps)
  const batch = createTursoSqlBatch(deps)
  const store: SqlStore = {
    async exec(text, params = []) {
      return sql(text, params)
    },
    batch,
    async transaction(work) {
      const tx = await startTursoTransaction(deps)
      const txStore: SqlStore = {
        exec: (text, params) => tx.exec(text, params),
        batch: async (statements) => {
          for (const s of statements) await tx.exec(s.text, s.params ?? [])
        },
        transaction: (nested) => nested(txStore),
      }
      try {
        const result = await work(txStore)
        await tx.finish(true)
        return result
      } catch (error) {
        try { await tx.finish(false) } catch { /* 回滚失败不掩盖原始错误 */ }
        throw error
      }
    },
  }
  return store
}
