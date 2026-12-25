// I02 代码生成层公开面（S26：资源契约生成器；S27：v2 完整骨架 + E08 迁移计划）。
export {
  tableFromContract,
  menuSeedFromContract,
  openApiFromContract,
  openApiForContracts,
  contractSuitePlan,
  resourceScaffold,
  resourceScaffoldFull,
  isV2Contract,
} from './resource-kit.mjs';
export { aiToolsFromContract } from '#b07';
export { migrationFromContract, migrateContracts } from './resource-migration.mjs';

export { contractDxPlan } from './contract-dx-kit.mjs';
export {
  routeTableFromOpenApi,
  contractDraftFromOpenApi,
  OpenApiDraftError,
} from './openapi-draft.mjs';
