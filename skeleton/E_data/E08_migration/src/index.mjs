/**
 * E08 迁移层 · 统一出口
 * 层内标准：E_data/E08_migration/docs/层内结构标准.md
 */
export { MigrationError, runSchemaMigrations, validateMigrations } from './migrator.mjs';
export { SUPPORTED_DIALECTS, ensureSchema } from './schema-sync.mjs';
export { migrateStores } from './stores.mjs';