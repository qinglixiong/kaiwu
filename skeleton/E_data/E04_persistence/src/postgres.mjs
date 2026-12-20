/**
 * PostgreSQL 适配器（E04 · postgres）：驱动不进本层，组合根注入 query(text, params)（$1 占位）。
 * 一行一实体：id 主键，data JSONB/TEXT 存实体；versioned 时表带 version 列启用比较写。
 */
import { JsonSqlDataSource } from './sql-generic.mjs';

export class PostgresDataSource extends JsonSqlDataSource {
  /**
   * @param {{ query: (text: string, params?: readonly unknown[]) => Promise<object[]>, table: string, versioned?: boolean, fields?: readonly string[] }} deps
   */
  constructor(deps) {
    super({ query: deps.query, table: deps.table, versioned: deps.versioned, fields: deps.fields, placeholder: '$' });
  }

  async init() {
    await this.ensureSchema();
    return this;
  }
}

export function createPostgresDataSource(deps) {
  return new PostgresDataSource(deps);
}