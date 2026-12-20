/**
 * E08 迁移层 · 声明式同步（由 E02 表声明幂等建表、探测缺列只做加法、补索引）
 *
 * 层内标准：J_governance/J02_docs/层内结构/E08_数据库迁移层层内结构标准.md
 * 迁移源：foundation/kernel/domain/relational.ts（syncTableSchemas；旧版只支持 SQLite PRAGMA）
 * 升级：按 dialect 分派探测 SQL（sqlite: PRAGMA table_info；postgres: information_schema.columns）；
 *       给已有表补 NOT NULL 且无默认值的列直接拒绝（旧行无法满足约束，破坏性变更走版本化迁移）。
 */
import { tableAddColumnSql, tableCreateSql } from '../../E02_orm/src/index.mjs';
import { MigrationError } from './migrator.mjs';

export const SUPPORTED_DIALECTS = Object.freeze(['sqlite', 'postgres']);

async function runStatements(sql, statements) {
  if (!statements.length) return;
  if (typeof sql.batch === 'function') {
    await sql.batch(statements);
    return;
  }
  for (const item of statements) await sql.exec(item.text ?? item, item.params ?? []);
}

async function existingColumns(sql, table, dialect) {
  if (dialect === 'postgres') {
    const rows = await sql.exec('SELECT column_name FROM information_schema.columns WHERE table_name = ?', [table]);
    return new Set((rows ?? []).map((row) => String(row.column_name ?? row.name ?? '')));
  }
  const rows = await sql.exec(`PRAGMA table_info(${table})`, []);
  return new Set((rows ?? []).map((row) => String(row.name ?? row.column_name ?? '')));
}

/**
 * 声明式同步一组表（只做加法）。返回 { tables: [...表名], addedColumns: n }。
 * @param {{ exec: Function, batch?: Function, dialect?: string }} sql
 * @param {object[]} tables E02 defineTable 产出的表声明
 * @param {{ dialect?: 'sqlite'|'postgres' }} [options]
 */
export async function ensureSchema(sql, tables, options = {}) {
  if (!sql || typeof sql.exec !== 'function') throw new TypeError('ensureSchema 需要 SqlStore 形状（exec）');
  if (!Array.isArray(tables)) throw new MigrationError('TABLES_INVALID', 'ensureSchema 的 tables 必须是数组');
  const dialect = options.dialect ?? sql.dialect ?? 'sqlite';
  if (!SUPPORTED_DIALECTS.includes(dialect)) {
    throw new MigrationError('DIALECT_UNSUPPORTED', `不支持的 SQL 方言：${String(dialect)}（只支持 sqlite / postgres）`);
  }
  const defs = tables.map((table, index) => {
    if (!table || !table.schema || !Array.isArray(table.schema.columns)) {
      throw new MigrationError('TABLE_INVALID', `第 ${index} 个表声明不合法（需要 E02 defineTable 产出）`);
    }
    return table;
  });
  await runStatements(sql, defs.map((table) => ({ text: tableCreateSql(table) })));

  let addedColumns = 0;
  for (const table of defs) {
    const { schema } = table;
    const existing = await existingColumns(sql, schema.table, dialect);
    for (const column of schema.columns) {
      if (existing.has(column.col)) continue;
      if (column.notNull && column.default === undefined) {
        throw new MigrationError(
          'COLUMN_NOT_NULL_WITHOUT_DEFAULT',
          `给已有表 ${schema.table} 补非空列 ${column.col} 必须带默认值（旧行无法满足约束；破坏性变更请走版本化迁移）`,
          { table: schema.table, column: column.col },
        );
      }
      await sql.exec(tableAddColumnSql(schema.table, column), []);
      addedColumns += 1;
    }
  }
  // 索引必须在补列之后建：索引可能引用新增列，过早建会因旧表缺列失败。
  const indexes = defs.flatMap((table) => (table.schema.ddl ?? []).map((text) => ({ text })));
  await runStatements(sql, indexes);
  return { tables: defs.map((table) => table.schema.table), addedColumns };
}