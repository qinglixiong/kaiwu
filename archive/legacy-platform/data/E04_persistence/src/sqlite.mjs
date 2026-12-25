/**
 * E04 持久化引擎层 · SQLite 驱动（node:sqlite，零第三方依赖）
 *
 * 层内标准：governance/J02_docs/层内结构/E04_持久化引擎层层内结构标准.md
 * SqlStore 形状（contracts/B07_contract/contracts/server.md）：{ exec(text, params) → rows, batch(statements), transaction?(work) }
 * 迁移源：foundation/backends/sqlite/sql-store.ts
 *
 * 约定：
 *  - SELECT / PRAGMA / WITH / 带 RETURNING 的语句返回行数组，其余返回 []；
 *  - transaction 用 BEGIN IMMEDIATE，嵌套时复用最外层（回调内继续用同一 store）；
 *  - 所有 SQL 一律 `?` 占位符（SQLite 原生）。
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function isRowReturning(sqlText) {
  return /^(SELECT|PRAGMA|WITH)\b/i.test(sqlText) || /\bRETURNING\b/i.test(sqlText);
}

/**
 * @param {{ file?: string, database?: object }} options
 *   file: ':memory:'（缺省）或磁盘文件路径（自动建父目录）；database: 可注入现成的 DatabaseSync 形状对象。
 */
export function createSqliteStore(options = {}) {
  const { DatabaseSync } = require('node:sqlite');
  const file = options.file ?? ':memory:';
  let db = options.database ?? null;
  if (!db) {
    if (file !== ':memory:') {
      const full = resolve(file);
      mkdirSync(dirname(full), { recursive: true });
      db = new DatabaseSync(full);
    } else {
      db = new DatabaseSync(':memory:');
    }
  }
  let depth = 0;
  const store = {
    dialect: 'sqlite',
    file,

    async exec(text, params = []) {
      const stmt = db.prepare(text);
      if (isRowReturning(text)) return stmt.all(...params);
      stmt.run(...params);
      return [];
    },

    async batch(statements) {
      for (const item of statements) {
        if (Array.isArray(item)) await store.exec(item[0], item[1] ?? []);
        else if (typeof item === 'string') await store.exec(item, []);
        else await store.exec(item.text ?? item.sql, item.params ?? []);
      }
    },

    async transaction(work) {
      if (typeof work !== 'function') throw new TypeError('transaction 需要回调 work(store)');
      if (depth > 0) return work(store);
      db.exec('BEGIN IMMEDIATE');
      depth += 1;
      try {
        const result = await work(store);
        db.exec('COMMIT');
        return result;
      } catch (error) {
        try { db.exec('ROLLBACK'); } catch { /* 回滚失败不掩盖原错误 */ }
        throw error;
      } finally {
        depth -= 1;
      }
    },

    close() {
      try { db.close(); } catch { /* 已关闭则忽略 */ }
    },
  };
  return store;
}
