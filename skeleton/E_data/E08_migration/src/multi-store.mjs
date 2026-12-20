/**
 * 多库迁移路由（E08 · allow_migrate 式，对齐 Django multiple databases）：
 *  - 每个 store 各自维护 schema_migrations，互不污染；
 *  - 路由优先级：显式 allowMigrate(store, migration) 返回 bool → migration.stores 白名单 →
 *    路由表默认（migration 写 collection/aggregate 时只迁其写库 writeStore ?? storeName）→ 默认允许；
 *  - 只迁声明了 sql 能力且注册了 sqlStore 的 store；被路由跳过的 store 不建历史表、不动库。
 */
import { runMigrations, validateMigrations } from './migration.mjs';

/**
 * @param {{ allowMigrate?: (store: object, migration: object) => boolean | undefined, routes?: object }} [options]
 */
export function createMigrationRouter(options = {}) {
  const { allowMigrate, routes } = options;
  if (allowMigrate != null && typeof allowMigrate !== 'function') throw new Error('allowMigrate 必须是函数');
  return {
    allowMigrate(store, migration) {
      const explicit = allowMigrate ? allowMigrate(store, migration) : undefined;
      if (explicit === true || explicit === false) return explicit;
      if (Array.isArray(migration.stores)) return migration.stores.includes(store.name);
      if (routes && (migration.collection != null || migration.aggregate != null)) {
        const lookup = migration.aggregate != null ? { aggregate: migration.aggregate } : { collection: migration.collection };
        const entry = routes.find(lookup);
        if (!entry) throw new Error(`迁移 ${migration.id} 引用的路由未登记：${migration.aggregate ?? migration.collection}`);
        return (entry.writeStore ?? entry.storeName) === store.name;
      }
      return undefined;
    },
  };
}

/**
 * 在多个 store 上按路由执行迁移。
 * @param {{ registry: object, migrations: object[], router?: object, routes?: object, historyTable?: string, now?: Function, stores?: string[], continueOnError?: boolean }} options
 */
export async function runMigrationsAcrossStores(options) {
  const {
    registry,
    migrations,
    router,
    routes,
    historyTable,
    now,
    stores,
    continueOnError = false,
  } = options ?? {};
  if (!registry) throw new Error('runMigrationsAcrossStores 需要 registry');
  const list = validateMigrations(migrations ?? []);
  const effectiveRouter = router ?? createMigrationRouter({ routes });
  if (typeof effectiveRouter.allowMigrate !== 'function') throw new Error('router 需实现 allowMigrate(store, migration)');
  const descriptors = stores ? stores.map((name) => registry.descriptor(name)) : registry.descriptors();
  const candidates = descriptors.filter((desc) => {
    const impl = registry.impl(desc.name);
    const capable = desc.capabilities.includes('migrate') || desc.capabilities.includes('sql');
    return capable && impl.sqlStore != null;
  });

  const report = { stores: {} };
  for (const desc of candidates) {
    const allowed = [];
    const skippedByRouter = [];
    for (const migration of list) {
      const decision = effectiveRouter.allowMigrate(desc, migration);
      if (decision === false) skippedByRouter.push(migration.id);
      else allowed.push(migration);
    }
    const entry = { applied: [], skipped: [], skippedByRouter };
    report.stores[desc.name] = entry;
    if (allowed.length === 0) continue;
    try {
      const result = await runMigrations(registry.impl(desc.name).sqlStore, {
        migrations: allowed,
        historyTable,
        now,
      });
      entry.applied = result.applied;
      entry.skipped = result.skipped;
    } catch (error) {
      entry.error = error instanceof Error ? error.message : String(error);
      if (continueOnError) continue;
      if (error && typeof error === 'object') {
        error.store = desc.name;
        error.report = report;
      }
      throw error;
    }
  }
  return report;
}