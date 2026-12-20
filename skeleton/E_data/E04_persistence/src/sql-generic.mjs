/**
 * SQL 通用 JSON 行适配器（E04 · sql 通用）：把任意"执行一行一 JSON 的 SQL"后端统一成 DataSource 端口。
 * 一行一实体：id 主键，data 存 JSON；声明 versioned 时表带 version 列并启用乐观锁比较写。
 * 查询在适配器内按 E02 纯函数等价求值并诚实标注 engine='memory'（不伪称数据库下推）。
 */
import { ConflictError, initialVersion, nextVersion } from '../../E02_orm/src/consistency.mjs';
import {
  runAggregateInMemory,
  runGroupedQueryInMemory,
  runKeyQueryInMemory,
  runListInMemory,
  runQueryInMemory,
} from '../../E02_orm/src/query-model.mjs';

export function safeTableName(name) {
  if (typeof name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`SQL 表名不合法：${name}`);
  return name;
}

export function ensureJsonTableSql(table, options = {}) {
  const t = safeTableName(table);
  return `CREATE TABLE IF NOT EXISTS ${t} (id TEXT PRIMARY KEY, data TEXT NOT NULL${options.versioned ? ', version INTEGER NOT NULL DEFAULT 1' : ''})`;
}

function toDollarPlaceholders(text) {
  let i = 0;
  return text.replace(/\?/g, () => `$${++i}`);
}

export class JsonSqlDataSource {
  /**
   * @param {{ query?: Function, sql?: object, table: string, versioned?: boolean, fields?: readonly string[], placeholder?: '?' | '$' }} options
   */
  constructor(options) {
    this.opts = options;
    this.table = safeTableName(options.table);
    this.versioned = options.versioned === true;
    this.placeholder = options.placeholder ?? '?';
    if (options.fields) this.fields = Object.freeze([...options.fields]);
    this.sql = options.sql;
    if (options.sql) {
      this._exec = (text, params) => options.sql.exec(text, params);
      if (options.sql.transaction) {
        this.transaction = (work) => options.sql.transaction((txStore) => work(
          new JsonSqlDataSource({ ...options, sql: txStore }),
        ));
      }
    } else if (typeof options.query === 'function') {
      this._exec = (text, params) => options.query(this.placeholder === '$' ? toDollarPlaceholders(text) : text, params);
    } else {
      throw new Error('JsonSqlDataSource 需要注入 sql（SqlStore）或 query 函数');
    }
  }

  ensureSchema() {
    return this._exec(ensureJsonTableSql(this.table, { versioned: this.versioned }), []);
  }

  _entity(raw) {
    if (!raw || raw.data == null) return null;
    let entity;
    try {
      entity = typeof raw.data === 'string' ? JSON.parse(raw.data) : raw.data;
    } catch {
      return null;
    }
    if (!entity || typeof entity !== 'object') return null;
    if (this.versioned && raw.version != null) entity.version = Number(raw.version);
    return entity;
  }

  async _loadAll() {
    const selectCols = this.versioned ? 'data, version' : 'data';
    const rows = await this._exec(`SELECT ${selectCols} FROM ${this.table}`, []);
    return rows.map((r) => this._entity(r)).filter((r) => r != null);
  }

  async get(id) {
    const selectCols = this.versioned ? 'data, version' : 'data';
    const rows = await this._exec(`SELECT ${selectCols} FROM ${this.table} WHERE id = ?`, [id]);
    return this._entity(rows[0]);
  }

  async list(query = {}) {
    const page = runListInMemory(await this._loadAll(), query, { fields: this.fields });
    return page.nextCursor !== undefined ? page : { rows: page.rows };
  }

  async select(spec = {}) {
    return runQueryInMemory(await this._loadAll(), spec, { fields: this.fields });
  }

  async selectGrouped(spec) {
    return runGroupedQueryInMemory(await this._loadAll(), spec, { fields: this.fields });
  }

  async selectKeys(spec = {}) {
    return runKeyQueryInMemory(await this._loadAll(), spec, { fields: this.fields });
  }

  async aggregate(spec) {
    return runAggregateInMemory(await this._loadAll(), spec, { fields: this.fields });
  }

  async save(entity, options = {}) {
    if (!this.versioned) {
      await this._exec(
        `INSERT INTO ${this.table} (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data`,
        [entity.id, JSON.stringify(entity)],
      );
      return;
    }
    const data = JSON.stringify(entity);
    if (options?.expectVersion === undefined) {
      const updated = await this._exec(
        `UPDATE ${this.table} SET data = ?, version = version + 1 WHERE id = ? RETURNING version`,
        [data, entity.id],
      );
      if (updated.length) {
        entity.version = Number(updated[0].version);
        return;
      }
      await this._exec(`INSERT INTO ${this.table} (id, data, version) VALUES (?, ?, ?)`, [entity.id, data, initialVersion()]);
      entity.version = initialVersion();
      return;
    }
    const expected = options.expectVersion;
    const bumped = nextVersion(expected);
    const updated = await this._exec(
      `UPDATE ${this.table} SET data = ?, version = ? WHERE id = ? AND version = ? RETURNING id`,
      [data, bumped, entity.id, expected],
    );
    if (updated.length) {
      entity.version = bumped;
      return;
    }
    const existing = await this._exec(`SELECT version FROM ${this.table} WHERE id = ?`, [entity.id]);
    if (!existing.length) {
      await this._exec(`INSERT INTO ${this.table} (id, data, version) VALUES (?, ?, ?)`, [entity.id, data, initialVersion()]);
      entity.version = initialVersion();
      return;
    }
    throw new ConflictError(
      `记录已被其他写入更新（期望版本 ${expected}，当前 ${existing[0].version}），请重读后再改`,
      expected,
      Number(existing[0].version),
    );
  }

  async remove(id) {
    await this._exec(`DELETE FROM ${this.table} WHERE id = ?`, [id]);
  }
}

export function createJsonSqlDataSource(options) {
  return new JsonSqlDataSource(options);
}