/**
 * E04 持久化引擎层 · 关系型 DataSource（任何满足 SqlStore 形状的执行器之上）
 *
 * 层内标准：governance/J02_docs/层内结构/E04_持久化引擎层层内结构标准.md
 * 契约：contracts/D08_port/contracts/data-source.md；SqlStore 形状见 contracts/B07_contract/contracts/server.md
 * 依赖：E02 表声明/映射/SQL 编译（唯一源）、D04 query-kernel（游标/上限）、D06 乐观并发（版本与 409）
 * 迁移源：foundation/kernel/domain/relational.ts（RelationalSqlDataSource）
 *
 * 能力：get/list/save/remove + select/selectGrouped/selectKeys/aggregate（engine='sql'）+ transaction（若底层 SqlStore 提供）。
 * 版本语义：表声明 version 列才生效；比较写 WHERE id=? AND version=? RETURNING；不匹配 409。
 */
import { createMapper, hasVersionColumn } from '#e02';
import { buildSqlSource } from './sql-helpers.mjs';

function txSourceImpl(__ctx, txSql) {
  const { table, dialect } = __ctx;

  return createSqlDataSource({ sql: txSql, table, dialect });
}

export function createSqlDataSource({ sql, table, dialect: dialectOption } = {}) {
  const __ctx = {};
  if (!sql || typeof sql.exec !== 'function') throw new TypeError('createSqlDataSource 需要 sql.exec(text, params)');
  if (!table || !table.schema) throw new TypeError('createSqlDataSource 需要 E02 defineTable 产出的表声明');
  if ((table.schema.primaryKey ?? 'id') !== 'id') throw new TypeError('SQL DataSource 需要主键列为 id（自定义主键的表请用 SqlStore 手写）');
  const mapper = createMapper(table);
  const schema = table.schema;
  const tableName = schema.table;
  const dialect = dialectOption ?? sql.dialect ?? 'sqlite';
  const versioned = hasVersionColumn(table);
  const dataColumns = schema.columns.filter((c) => c.field !== 'id' && c.field !== 'version').map((c) => c.col);
  const selectableFields = mapper.fields;

  const txSource = (...args) => txSourceImpl(__ctx, ...args);

  Object.assign(__ctx, { sql, table, dialectOption, mapper, schema, tableName, dialect, versioned, dataColumns, selectableFields, txSource });
  const source = buildSqlSource(__ctx);
  Object.assign(__ctx, { source });
  return Object.freeze(source);
}
