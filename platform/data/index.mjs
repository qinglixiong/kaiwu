// data 系统门面（试点，ADR-0046）：按层命名空间聚合 9 个数据层，避免同名导出冲突。
// 项目用法：import * as data from '#platform/data';（例如 data.orm、data.persistence）
export * as repository from './E01_repository/src/index.mjs';
export * as orm from './E02_orm/src/index.mjs';
export * as cache from './E03_cache/src/index.mjs';
export * as persistence from './E04_persistence/src/index.mjs';
export * as readModel from './E05_read_model/src/index.mjs';
export * as eventStore from './E06_event_store/src/index.mjs';
export * as searchIndex from './E07_search_index/src/index.mjs';
export * as migration from './E08_migration/src/index.mjs';
export * as replication from './E09_replication/src/index.mjs';
