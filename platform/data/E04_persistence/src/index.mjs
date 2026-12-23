/**
 * E04 持久化引擎层 · 统一出口
 * 层内标准：governance/J02_docs/层内结构/E04_持久化引擎层层内结构标准.md
 *
 * 八种 DataSource 实例（同一契约）：
 *  - memory：createMemoryDataSource（测试/演示假面）
 *  - sqlite：createSqliteStore（node:sqlite，B07 SqlStore）→ createSqlDataSource
 *  - sql 通用：createSqlDataSource({ sql: 任何 { exec, transaction? } 执行器, table })
 *  - postgres：createPostgresStore / translatePlaceholders → createSqlDataSource
 *  - turso：createTursoStore / startTursoTransaction（Hrana v2）→ createSqlDataSource
 *  - kv：createKvDataSource（热铁盒 Database 形状）
 *  - local：createLocalDataSource（原生 IndexedDB）
 *  - remote：createHttpDataSource（B07 remote-wire）
 * 集合级 CRUD：createJsonFileStore / createSqliteFileStore（collection-store 形状，不经 DataSource 端口）。
 * 适配器能力声明单一事实源：capabilities.mjs（ADAPTER_CAPABILITIES / getCapability / listCapabilities）。
 */
export { createMemoryDataSource } from './memory.mjs';
export { runList, fieldsOfTable } from './list.mjs';
export { assertWritableEntity, planVersionedSave } from './versioning.mjs';
export { createSqlDataSource } from './sql.mjs';
export { createSqliteStore } from './sqlite.mjs';
export { createPostgresStore, translatePlaceholders } from './postgres.mjs';
export { createTursoStore, startTursoTransaction } from './turso.mjs';
export { createKvDataSource, keyPart } from './kv.mjs';
export { createLocalDataSource } from './local.mjs';
export { createHttpDataSource } from './remote.mjs';
export { createJsonFileStore } from './json_file_store.mjs';
export { createSqliteFileStore } from './sqlite_file_store.mjs';
export { createOutboxStore } from './outbox-store.mjs';
export {
  ADAPTER_CAPABILITIES,
  ADAPTER_IDS,
  ADAPTER_SHAPES,
  PUSHDOWN_MODES,
  ENGINES,
  CORE_TAGS,
  getCapability,
  listCapabilities,
} from './capabilities.mjs';
