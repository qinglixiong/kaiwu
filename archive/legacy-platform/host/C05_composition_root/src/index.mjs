export { composeApplication } from './composition-root.mjs';
export {
  STORE_KINDS,
  createCrossStorePolicy,
  createSourceResolver,
  createStoreRegistry,
  defineRoutes,
} from './routing.mjs';
export {
  DEPLOYMENT_KINDS,
  DEPLOYMENT_PROFILES,
  profileFor,
  TOPOLOGY_KINDS,
  TOPOLOGY_PROFILES,
  topologyFor,
  ASSEMBLY_TOPOLOGIES,
  resolveAssemblyTopology,
} from './deployment.mjs';
export {
  normalizeAdapter,
  isCompatible,
  eligibleVariants,
  selectVariant,
  CAPABILITY_KEYS,
  capabilitiesOf,
  instanceCompatible,
  checkCombination,
  INSTANCE_PORTS,
  describeInstance,
  validateAssembly,
} from './compatibility.mjs';
export {
  resolveCorsPolicy,
  evaluateOrigin,
  corsHeaders,
  handlePreflight,
} from './topology-cors.mjs';
export { LIFECYCLE_TRANSITIONS, createLifecycle } from './lifecycle.mjs';
export { CompositionError, isCompositionError } from './errors.mjs';

// 统一应用宿主（多项目装配 / 发现 / 登录会话 / 交付构建）
export { discoverProjects, applyMount, SECTIONS } from './app/discover.mjs';
export { createAppHost, createProjectStore, resolveProfile, HostError } from './app/server.mjs';
export { readCss, documentHtml } from './app/server-http.mjs';
export { AUTH_BACKENDS, createAuthSelector } from './app/server-auth-selector.mjs';
export { scaffoldProject, recordStartMetric } from './app/scaffold.mjs';
export {
  renderShellWithPort, preflightShell, loadShellContract, loadShellCapabilities, normalizePageModel, buildNoticePageModel, ShellContractError,
} from './app/shell-port.mjs';
export { createContainerBridge, ContainerAdapterError } from './app/container-adapter.mjs';
export { buildDelivery } from './app/build.mjs';
export {
  BuildError,
  SEGMENT_MANIFEST_SCHEMA,
  ARTIFACT_MANIFEST_SCHEMA,
  PLATFORM_LOCK_SCHEMA,
  TOPOLOGY_SEGMENTS,
  TOPOLOGY_IDS,
  stableStringify,
  sha256File,
  digestEntries,
  hashOutputTree,
  readOutputEntries,
  resolveBuildTopology,
  validateBuildCompatibility,
  readPlatformLock,
  systemClosure,
  generatePlatformLock,
  validatePlatformLock,
  lockDigest,
  systemContentDigest,
  buildLicenseBundle,
  buildSegmentManifest,
  buildArtifactManifest,
} from './app/build-contract.mjs';
export { FRAMEWORK_ROUTE_MOUNTS, A10_RUNTIME_SUBDIRS, runtimeAssetEntries, resolveFrameworkFile, parseFrameworkUrl, frameworkLayerInfo } from './app/runtime-assets.mjs';
export { CLIENT_JS } from './app/server-client-js.mjs';
export { createAuth, hashPassword, verifyPassword, generateInitialPassword, LOGIN_MAX_FAILURES, LOGIN_WINDOW_MS, LOGIN_LOCK_MS } from './app/auth.mjs';
export {
  ActionError,
  validationError,
  invalidArgumentError,
  unauthorizedError,
  forbiddenError,
  notFoundError,
  conflictError,
  ruleViolationError,
  toActionError,
  toActionErrorBody,
} from './app/action-errors.mjs';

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
