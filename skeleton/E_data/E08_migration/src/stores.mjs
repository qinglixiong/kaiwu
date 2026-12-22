/**
 * E08 迁移层 · 多 store 路由迁移（allow_migrate 式）
 *
 * 层内标准：J_governance/J02_docs/层内结构/E08_数据库迁移层层内结构标准.md
 * 契约锚：D_domain/D08_port/contracts/multi-source.md（迁移按写 store 路由；allow_migrate 式）
 *  - 路由表单一源：复用 E01 defineRepositoryRoutes 编译声明表，或直接消费已编译投影（C05/E01 形状）；
 *  - 表声明按 collection 找到 writeStore；迁移可带 collection（只跑该集合写 store）或不带（全局，逐个允许的 SQL store）；
 *  - allowMigrate(store, target) 返回 false 跳过并记录（支持 async）；
 *  - 非关系型 store（无 sql）不执行，记录在 report.nonSqlStores，不假装成功。
 */
import { defineRepositoryRoutes } from '#e01';
import { MigrationError, runSchemaMigrations, validateMigrations } from './migrator.mjs';
import { ensureSchema } from './schema-sync.mjs';

function normalizeStores(stores) {
  if (!Array.isArray(stores) || stores.length === 0) {
    throw new MigrationError('STORES_REQUIRED', 'migrateStores 需要 stores 数组（[{ name, sql?, dialect? }]）');
  }
  const byName = new Map();
  for (const raw of stores) {
    if (!raw || typeof raw !== 'object') throw new MigrationError('STORE_INVALID', 'store 定义必须是对象');
    const { name, sql, dialect } = raw;
    if (typeof name !== 'string' || !name.trim()) throw new MigrationError('STORE_NAME_INVALID', 'store 必须有非空 name');
    if (byName.has(name)) throw new MigrationError('STORE_DUPLICATE', `store 名重复：${name}`, { name });
    if (sql !== undefined && sql !== null && typeof sql.exec !== 'function') {
      throw new MigrationError('STORE_SQL_INVALID', `store ${name} 的 sql 不符合 SqlStore 形状（需要 exec）`);
    }
    const resolvedDialect = dialect ?? sql?.dialect ?? 'sqlite';
    if (sql && !['sqlite', 'postgres'].includes(resolvedDialect)) {
      throw new MigrationError('DIALECT_UNSUPPORTED', `store ${name} 的方言不支持：${String(resolvedDialect)}`);
    }
    byName.set(name, { name, sql: sql ?? null, dialect: sql ? resolvedDialect : null });
  }
  return byName;
}

function pushTo(map, key, value) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function writeStoreOf(compiled, collection, context) {
  let rule;
  try {
    rule = compiled.require(collection);
  } catch (error) {
    throw new MigrationError(context.code, `${context.label}未在路由表登记：${collection}`, { collection });
  }
  const name = rule?.writeStore ?? rule?.store;
  if (typeof name !== 'string' || !name) {
    throw new MigrationError(context.code, `${context.label}的路由规则缺少 writeStore/store：${collection}`, { collection });
  }
  return name;
}

/**
 * 按写 store 分派：声明式同步表结构 + 版本化执行迁移。
 * @param {{
 *   stores: Array<{ name: string, sql?: object, dialect?: 'sqlite'|'postgres' }>,
 *   routes: object,
 *   tables?: object[],
 *   migrations?: object[],
 *   allowMigrate?: (storeName: string, target: object) => boolean | Promise<boolean>,
 *   now?: () => number,
 *   historyTable?: string,
 * }} options
 */
async function collectTableTargets({ tables, compiled, storeMap, allowed }) {
  const tableTargets = new Map();
  const skippedTables = new Map();
  const nonSqlTables = new Map();
  for (const table of tables) {
    if (!table || !table.schema || !Array.isArray(table.schema.columns)) {
      throw new MigrationError('TABLE_INVALID', 'tables 里存在不合法的表声明（需要 E02 defineTable 产出）');
    }
    if (typeof table.collection !== 'string' || !table.collection.trim()) {
      throw new MigrationError('TABLE_COLLECTION_MISSING', `表 ${table.schema.table} 缺少 collection，无法按路由表定位写 store`);
    }
    const storeName = writeStoreOf(compiled, table.collection, { code: 'TABLE_ROUTE_MISSING', label: `表 ${table.schema.table} 的集合` });
    const store = storeMap.get(storeName);
    if (!store) throw new MigrationError('STORE_NOT_FOUND', `集合 ${table.collection} 路由到未注册 store：${storeName}`, { collection: table.collection, store: storeName });
    if (!(await allowed(storeName, { kind: 'table', collection: table.collection, table: table.schema.table }))) {
      pushTo(skippedTables, storeName, table.collection);
      continue;
    }
    if (!store.sql) {
      pushTo(nonSqlTables, storeName, table.collection);
      continue;
    }
    pushTo(tableTargets, storeName, table);
  }
  return { tableTargets, skippedTables, nonSqlTables };
}

async function collectMigrationTargets({ migrationList, compiled, storeMap, allowed }) {
  const migrationTargets = new Map();
  const skippedMigrations = new Map();
  const nonSqlMigrations = new Map();
  for (const migration of migrationList) {
    if (migration.collection !== undefined) {
      if (typeof migration.collection !== 'string' || !migration.collection.trim()) {
        throw new MigrationError('MIGRATION_COLLECTION_INVALID', `迁移 ${migration.id} 的 collection 必须是非空字符串`);
      }
      const storeName = writeStoreOf(compiled, migration.collection, { code: 'MIGRATION_ROUTE_MISSING', label: `迁移 ${migration.id} 的集合` });
      const store = storeMap.get(storeName);
      if (!store) throw new MigrationError('STORE_NOT_FOUND', `迁移 ${migration.id} 路由到未注册 store：${storeName}`, { migration: migration.id, store: storeName });
      if (!(await allowed(storeName, { kind: 'migration', migration }))) {
        pushTo(skippedMigrations, storeName, migration.id);
        continue;
      }
      if (!store.sql) {
        pushTo(nonSqlMigrations, storeName, migration.id);
        continue;
      }
      pushTo(migrationTargets, storeName, migration);
    } else {
      // 全局迁移：逐个 SQL store 过 allowMigrate；非 SQL store 不参与 schema DDL
      for (const store of storeMap.values()) {
        if (!store.sql) continue;
        if (!(await allowed(store.name, { kind: 'migration', migration }))) {
          pushTo(skippedMigrations, store.name, migration.id);
          continue;
        }
        pushTo(migrationTargets, store.name, migration);
      }
    }
  }
  return { migrationTargets, skippedMigrations, nonSqlMigrations };
}

export async function migrateStores(options = {}) {
  const { tables = [], migrations = [], allowMigrate = () => true, now = () => Date.now(), historyTable } = options;
  if (typeof allowMigrate !== 'function') throw new MigrationError('ALLOW_MIGRATE_INVALID', 'allowMigrate 必须是函数');
  const storeMap = normalizeStores(options.stores);
  if (!options.routes || typeof options.routes !== 'object') throw new MigrationError('ROUTES_REQUIRED', 'migrateStores 需要 routes（声明表或已编译路由投影）');
  const compiled = typeof options.routes.require === 'function' && typeof options.routes.names === 'function'
    ? options.routes
    : defineRepositoryRoutes(options.routes, { has: (name) => storeMap.has(name) });

  // 先全局校验迁移清单（id/重复/升序/up），避免某 store 过滤后才漏检
  const migrationList = validateMigrations(migrations);
  const allowed = async (storeName, target) => Boolean(await allowMigrate(storeName, target));

  const { tableTargets, skippedTables, nonSqlTables } = await collectTableTargets({ tables, compiled, storeMap, allowed });

  const { migrationTargets, skippedMigrations, nonSqlMigrations } = await collectMigrationTargets({ migrationList, compiled, storeMap, allowed });

  const reportStores = [];
  for (const store of storeMap.values()) {
    if (!store.sql) continue;
    const storeTables = tableTargets.get(store.name) ?? [];
    const ensured = [];
    if (storeTables.length) {
      await ensureSchema(store.sql, storeTables, { dialect: store.dialect });
      for (const table of storeTables) ensured.push(table.collection);
    }
    const storeMigrations = migrationTargets.get(store.name) ?? [];
    const migrationReport = storeMigrations.length
      ? await runSchemaMigrations(store.sql, {
        migrations: storeMigrations,
        now,
        ...(historyTable !== undefined ? { historyTable } : {}),
      })
      : { applied: [], skipped: [] };
    reportStores.push({
      store: store.name,
      dialect: store.dialect,
      tables: { ensured, skippedByPolicy: skippedTables.get(store.name) ?? [] },
      migrations: {
        applied: migrationReport.applied,
        skipped: migrationReport.skipped,
        skippedByPolicy: skippedMigrations.get(store.name) ?? [],
      },
    });
  }

  const nonSqlStores = [];
  for (const store of storeMap.values()) {
    if (store.sql) continue;
    const t = nonSqlTables.get(store.name) ?? [];
    const m = nonSqlMigrations.get(store.name) ?? [];
    if (t.length || m.length) nonSqlStores.push({ store: store.name, tables: t, migrations: m });
  }
  return { stores: reportStores, nonSqlStores };
}
