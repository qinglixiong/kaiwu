/**
 * E01 仓储层 · 统一出口
 * 层内标准：J_governance/J02_docs/层内结构/E01_仓储层层内结构标准.md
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
