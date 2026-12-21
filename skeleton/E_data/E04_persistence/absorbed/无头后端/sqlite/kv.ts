/**
 * SQLite KV 适配器：实现云函数注入的 HotboxDatabase 形状，供 full-server 复用同一套动作分发。
 * get/listKeys 异步，set/delete 同步，与热铁盒运行时语义一致。
 */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import type { HotboxDatabase } from '../kv/data.ts'

interface Statement { get(...args: unknown[]): unknown; all(...args: unknown[]): unknown[]; run(...args: unknown[]): unknown }
interface Database { exec(sql: string): void; prepare(sql: string): Statement; close(): void }

const require = createRequire(import.meta.url)
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (file: string) => Database }

export function createSqliteKeyValue(file: string): HotboxDatabase & { close(): void } {
  mkdirSync(path.dirname(path.resolve(file)), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec('CREATE TABLE IF NOT EXISTS hs_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
  return {
    async get(key) {
      const row = db.prepare('SELECT value FROM hs_kv WHERE key = ?').get(key) as { value?: string } | undefined
      return row?.value ?? null
    },
    async getMany(keys) {
      const out = new Map<string, string | null>()
      const stmt = db.prepare('SELECT value FROM hs_kv WHERE key = ?')
      for (const key of keys) {
        const row = stmt.get(key) as { value?: string } | undefined
        out.set(key, row?.value ?? null)
      }
      return out
    },
    set(key, value) {
      db.prepare('INSERT INTO hs_kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .run(key, value)
    },
    delete(key) {
      db.prepare('DELETE FROM hs_kv WHERE key = ?').run(key)
    },
    async listKeys() {
      return db.prepare('SELECT key FROM hs_kv').all().map((r) => (r as { key: string }).key)
    },
    close() { db.close() },
  }
}
