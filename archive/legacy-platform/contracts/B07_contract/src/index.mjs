/**
 * B07 契约层公开面：资源契约与 CRUD 动作协议。
 * 既有 server.md / remote-wire.md 仍为独立冻结契约；本入口只新增资源声明能力。
 */
export {
  RESOURCE_CONTRACT_SCHEMA,
  FIELD_TYPES,
  RELATION_TYPES,
  V2_COMMON_VERBS,
  V2_SPECIAL_VERBS,
  ContractError,
  defineResourceContract,
  isResourceContract,
  fieldOf,
  permissionsOf,
  actionOf,
  actionsOf,
  allVerbsOf,
  allActionsOf,
  workflowActionsOf,
  writableFieldsOf,
  publicFieldsOf,
  virtualFieldsOf,
  useCaseOf,
  automationsOf,
  approvalOf,
} from './resource-contract.mjs';
export { relationOf, relationsOf, sensitiveFieldsOf, readPermissionOf, writePermissionOf } from './resource-contract-accessors.mjs';
export { aiToolsFromContract, aiToolNameOf } from './resource-ai.mjs';
export { systemAdminContracts, systemAdminContractsByName } from './system-contracts.mjs';

export {
  CRUD_VERBS,
  ProtocolError,
  createCrudProtocol,
  describeCrudActions,
} from './crud-protocol.mjs';
export {
  ContractDxError,
  contractDraftFromTable,
  renderContractSource,
  lintContract,
  formatLintReport,
  analyzeContractImpact,
  deriveContractBundle,
  defineContractVersion,
  assertContractUsable,
  diffContractVersions,
} from './contract-dx.mjs';
export {
  ModuleGraphError,
  defineModuleManifest,
  validateModuleGraph,
  composeModules,
  moduleManifestDigest,
} from './module-manifest.mjs';

export {
  ACTION_ERROR_CODES,
  ACTION_ERROR_SCHEMA,
  isActionErrorCode,
  httpStatusForActionCode,
  actionCodeForHttpStatus,
  actionErrorBody,
  isActionErrorBody,
} from './action-error-contract.mjs';
