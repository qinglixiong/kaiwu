/**
 * Turso KV 适配器：实现 HotboxDatabase 形状，供 full-server 复用云函数动作分发。
 * set/delete 按接口同步返回，内部排队执行 HTTP；get/listKeys 先等待队列落地，保证读已写。
 */
import type { HotboxDatabase } from '../kv/data.ts'
import { createTursoSql } from './http.ts'

export interface TursoKeyValue extends HotboxDatabase {
  flush(): Promise<void>
}

export function createTursoKeyValue(deps: { url: string; token: string; fetch?: typeof fetch; assumeReady?: boolean }): TursoKeyValue {
  const sql = createTursoSql(deps)
  // 热铁盒每次冷启动都会实例化一次：表已存在时可跳过 CREATE TABLE 这一往返。
  let queue: Promise<unknown> = deps.assumeReady
    ? Promise.resolve()
    : sql('CREATE TABLE IF NOT EXISTS hs_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)')

  const enqueue = (text: string, params: unknown[]): void => {
    queue = queue.then(() => sql(text, params), () => sql(text, params))
  }
  const flush = async (): Promise<void> => { await queue }

  return {
    async get(key) {
      await flush()
      const rows = await sql('SELECT value FROM hs_kv WHERE key = ?', [key])
      const value = rows[0]?.value
      return typeof value === 'string' ? value : null
    },
    async getMany(keys) {
      await flush()
      const out = new Map<string, string | null>()
      for (let i = 0; i < keys.length; i += 80) {
        const chunk = keys.slice(i, i + 80)
        if (!chunk.length) continue
        const placeholders = chunk.map(() => '?').join(',')
        const rows = await sql(`SELECT key, value FROM hs_kv WHERE key IN (${placeholders})`, chunk)
        for (const row of rows) {
          const value = row.value
          out.set(String(row.key), typeof value === 'string' ? value : null)
        }
      }
      return out
    },
    set(key, value) {
      enqueue(
        'INSERT INTO hs_kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        [key, value],
      )
    },
    delete(key) {
      enqueue('DELETE FROM hs_kv WHERE key = ?', [key])
    },
    async listKeys() {
      await flush()
      const rows = await sql('SELECT key FROM hs_kv')
      return rows.map((r) => String(r.key)).filter(Boolean)
    },
    flush,
  }
}
