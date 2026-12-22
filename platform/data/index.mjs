// data 系统门面（ADR-0048）：项目唯一稳定入口，按层命名空间导出（不扁平合并，避免同名碰撞）。
// 项目用法：import { repository, orm, persistence } from '#platform/data';（例如 orm.defineModel、persistence.createJsonFileStore）
// 平台层间依赖仍走 #层码 正门（如 #e02 / #e04）。
export * as repository from './E01_repository/src/index.mjs';
export * as orm from './E02_orm/src/index.mjs';
export * as cache from './E03_cache/src/index.mjs';
export * as persistence from './E04_persistence/src/index.mjs';
export * as readModel from './E05_read_model/src/index.mjs';
export * as eventStore from './E06_event_store/src/index.mjs';
export * as searchIndex from './E07_search_index/src/index.mjs';
export * as migration from './E08_migration/src/index.mjs';
export * as replication from './E09_replication/src/index.mjs';
