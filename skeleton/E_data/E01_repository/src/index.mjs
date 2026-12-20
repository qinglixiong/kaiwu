/**
 * E01 仓储层 · 统一出口
 * 层内标准：E_data/E01_repository/docs/层内结构标准.md
 */
export {
  RepositoryError,
  createRepository,
  createSplitRepository,
  isDataSourceLike,
} from './repository.mjs';
export {
  STORE_KINDS,
  bindRepositories,
  createStoreRegistry,
  defineRepositoryRoutes,
} from './bindings.mjs';