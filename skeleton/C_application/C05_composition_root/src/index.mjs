export { composeApplication } from './composition-root.mjs';
export {
  STORE_KINDS,
  createCrossStorePolicy,
  createSourceResolver,
  createStoreRegistry,
  defineRoutes,
} from './routing.mjs';
export { DEPLOYMENT_KINDS, DEPLOYMENT_PROFILES, profileFor } from './deployment.mjs';
export { LIFECYCLE_TRANSITIONS, createLifecycle } from './lifecycle.mjs';
export { CompositionError, isCompositionError } from './errors.mjs';
export { createCrudApplication } from './crud-wiring.mjs';
export {
  createSessionActorResolver,
  createAuthPolicy,
  sessionTokenFromRequest,
} from './crud-auth.mjs';
export {
  createCrudEventStoreSink,
  searchFieldsOf,
  createCrudSearchBridge,
  toReadModelEvent,
  createCrudReadModelBridge,
  createCrudEventFeed,
  syncCrudReplicaSnapshot,
  syncCrudReplicaFromEvents,
} from './crud-integrations.mjs';
export { aiToolsFromContract, createCrudToolkit } from './crud-ai.mjs';
export { createSystemAdminBridge } from './crud-system.mjs';
export { CONNECTOR_MANIFEST, createConnectorRegistry, createWebhookConnector, createAutomationEngine, createOutboxWorker } from './crud-automation.mjs';
export { createTenantQuotaManager, createRateLimiter, createEventCacheInvalidator, createDataOperationsBridge } from './crud-data-ops.mjs';

export { createAiOperationsBridge, createMcpGateway } from './crud-ai-ops.mjs';
export { assembleModules } from './crud-modules.mjs';
export { createTenantConsoleBridge } from './crud-tenant-ops.mjs';
export { OfflineSyncError, createOfflineSyncBridge } from './crud-offline.mjs';
