// A06 端侧数据访问层 · 统一出口
// 两个同端口实现：内存 mock（先）与 HttpDataSource（后，接 B07 wire）；配套 B07 wire mock 供端侧独立开发。
export { ConflictError, QueryError, TransportError } from './errors.mjs';
export { decodeCursor, encodeCursor, metricName } from './query_memory.mjs';
export { createMemoryDataSource } from './memory_data_source.mjs';
export { HttpDataSource } from './remote_data_source.mjs';
export { createB07MockServer, createMockFetch } from './mock_wire.mjs';
export { buildResourceUrl, stableStringify, wireRequest } from './http_wire.mjs';
export { CrudClient, CrudRequestError, createCrudClient } from './crud_client.mjs';
export { DataOpsClient, createDataOpsClient } from './data-ops-client.mjs';
export { OfflineClient, createOfflineClient } from './offline-client.mjs';
