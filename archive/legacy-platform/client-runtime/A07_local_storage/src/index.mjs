// A07 端侧存储层 · 统一出口
// 两个同端口本地适配器：localStorage（偏好/缓存/离线数据）与 IndexedDB（结构化本地持久化）；
// 均实现 D08 DataSource 端口，接缝可注入，适配器不藏业务规则。
export { ConflictError, QueryError } from './errors.mjs';
export { createLocalStorageDataSource } from './local_storage_source.mjs';
export { createIndexedDbDataSource } from './indexed_db_source.mjs';
