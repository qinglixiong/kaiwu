/**
 * I02 代码生成层 · 契约 → E08 迁移计划与幂等同步（S27）。
 * 只生成/编排迁移语句，不在业务进程里偷偷自动建表；由调用方显式执行。
 */
import { defineTable, tableCreateSql } from '#e02';
import { runSchemaMigrations, ensureSchema } from '#e08';
import { tableFromContract } from './resource-kit.mjs';

/** 单份契约 → E08 迁移条目 {id, checksum, up(txSql)}。 */
export function migrationFromContract(contract, options = {}) {
  const tableDef = tableFromContract(contract, options);
  const table = defineTable(tableDef);
  const id = options.id ?? `create_${tableDef.schema.table}`;
  if (typeof id !== 'string' || !/^[a-zA-Z0-9._-]+$/.test(id)) throw new TypeError(`迁移 id 不合法：${String(id)}`);
  const sqlText = tableCreateSql(table);
  return Object.freeze({
    id,
    checksum: options.checksum ?? id,
    table: tableDef.schema.table,
    sql: sqlText,
    async up(tx) {
      if (!tx || typeof tx.exec !== 'function') throw new TypeError('迁移 up 需要事务执行器 tx.exec');
      await tx.exec(sqlText, []);
    },
  });
}

/**
 * 一组契约 → 版本化建表迁移 + 声明式补列同步。
 * 返回 { migrations: {applied, skipped}, schema: {tables, addedColumns}, tables }。
 */
export async function migrateContracts(sql, contracts, options = {}) {
  if (!sql || typeof sql.exec !== 'function') throw new TypeError('migrateContracts 需要 SqlStore（exec）');
  if (!Array.isArray(contracts) || contracts.length === 0) throw new TypeError('migrateContracts 需要契约数组');
  const migrations = contracts
    .map((contract) => migrationFromContract(contract, { tableName: options.tables?.[contract.name] }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const report = await runSchemaMigrations(sql, {
    migrations,
    ...(options.historyTable ? { historyTable: options.historyTable } : {}),
    now: typeof options.now === 'function' ? options.now : () => options.now ?? Date.now(),
  });
  const tables = contracts.map((contract) => defineTable(tableFromContract(contract, { tableName: options.tables?.[contract.name] })));
  const schema = await ensureSchema(sql, tables, { dialect: options.dialect ?? 'sqlite' });
  return { migrations: report, schema, tables: schema.tables, migrationList: migrations };
}
