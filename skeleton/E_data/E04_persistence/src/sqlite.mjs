/**
 * SQLite 适配器（E04 · sqlite）：node:sqlite 零新增依赖。
 * 提供两件：createSqliteStore（B07 server 契约的 SqlStore，标准 SQL 执行 + 事务）与
 * SqliteDataSource（JSON 行 DataSource，底层复用 SqlStore）。
 */
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { JsonSqlDataSource } from './sql-generic.mjs';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');

/**
 * @param {{ file?: string, database?: object }} [deps]
 * @returns {{ exec: Function, batch: Function, transaction?: Function, close?: Function }}
 */
export function createSqliteStore(deps = {}) {
  const file = deps.file ?? ':memory:';
  let db = deps.database;
  const owned = !db;
  if (!db) {
    if (file !== ':memory:' && !file.startsWith('file:')) {
      mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    }
    db = new DatabaseSync(file);
  }
  let txDepth = 0;

  const store = {
    async exec(text, params = []) {
      const stmt = db.prepare(text);
      const upper = text.trim().slice(0, 6).toUpperCase();
      // PRAGMA / RETURNING 也可能返回行，不能按纯写入丢掉
      if (upper.startsWith('SELECT') || upper.startsWith('PRAGMA') || /\bRETURNING\b/i.test(text)) {
        return stmt.all(...params).map((row) => ({ ...row }));
      }
      stmt.run(...params);
      return [];
    },
    async batch(statements) {
      for (const s of statements) await store.exec(s.text, s.params ?? []);
    },
    async transaction(work) {
      // 嵌套调用复用当前事务；只有最外层 BEGIN / COMMIT / ROLLBACK
      if (txDepth > 0) return work(store);
      db.exec('BEGIN IMMEDIATE');
      txDepth += 1;
      try {
        const result = await work(store);
        db.exec('COMMIT');
        return result;
      } catch (error) {
        try { db.exec('ROLLBACK'); } catch { /* 回滚失败不掩盖原始错误 */ }
        throw error;
      } finally {
        txDepth -= 1;
      }
    },
    database: db,
  };
  if (owned) store.close = () => db.close();
  return store;
}

/** JSON 行 SQLite DataSource：id 主键 + data JSON（可声明 versioned 启用版本 CAS）。 */
export class SqliteDataSource extends JsonSqlDataSource {
  constructor(deps) {
    const store = deps.sql ?? createSqliteStore({ file: deps.file, database: deps.database });
    super({ ...deps, sql: store });
    this.store = store;
    this._owns = !deps.sql;
  }

  async init() {
    await this.ensureSchema();
    return this;
  }

  close() {
    if (this._owns) this.store.close?.();
  }
}

export function createSqliteDataSource(deps) {
  return new SqliteDataSource(deps);
}