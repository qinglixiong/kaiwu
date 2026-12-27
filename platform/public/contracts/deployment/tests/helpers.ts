import assert from 'node:assert/strict';
import type { Result } from '../../shared/types/index.js';
import type {
  Actor,
  AdapterRef,
  ApprovalRecord,
  CleanupAuthorizationBinding,
  CleanupClause,
  CleanupOfRef,
  CleanupPlan,
  DeployAdapterDescriptor,
  DeployAuthorizationBinding,
  DeploymentAuthorization,
  DeploymentEvent,
  DeploymentEventDraft,
  DeploymentManifest,
  DeploymentTarget,
  Digest,
  ReleaseManifest,
  ResourceRef,
  RollbackAuthorizationBinding,
  StepRef,
} from '../src/index.ts';
import {
  computeBindingDigest,
  computeCleanupPlanDigest,
  computeDeploymentManifestDigest,
  computeReleaseManifestDigest,
  computeStepPlanDigest,
  sha256Hex,
} from '../src/index.ts';

export const T0 = '2026-12-27T10:00:00.000Z';
export const T1 = '2026-12-27T10:01:00.000Z';
export const T2 = '2026-12-27T10:02:00.000Z';
export const T3 = '2026-12-27T10:03:00.000Z';
export const T4 = '2026-12-27T10:04:00.000Z';
export const T5 = '2026-12-27T10:05:00.000Z';
export const T6 = '2026-12-27T10:06:00.000Z';
export const T7 = '2026-12-27T10:07:00.000Z';
export const T8 = '2026-12-27T10:08:00.000Z';
export const T9 = '2026-12-27T10:09:00.000Z';
export const T10 = '2026-12-27T10:10:00.000Z';
export const T11 = '2026-12-27T10:11:00.000Z';
export const EXPIRES = '2026-12-27T12:00:00.000Z';
export const AFTER_EXPIRY = '2026-12-27T13:00:00.000Z';
export const SYSTEM_ACTOR: Actor = { kind: 'service', id: 'system' };

export const human: Actor = { kind: 'human', id: 'approver-1' };
export const requester: Actor = { kind: 'agent', id: 'agent-1' };

export function digest(label: string): Digest {
  return ('sha256:' + sha256Hex(label)) as Digest;
}

export function target(overrides: Partial<DeploymentTarget> = {}): DeploymentTarget {
  return {
    targetRef: { refId: 'ref-1', profileRefId: 'profile-1', targetId: 'target-a', targetVersion: '1.0.0' },
    executionTargetId: 'exec-1',
    ...overrides,
  };
}

export function adapterRef(overrides: Partial<AdapterRef> = {}): AdapterRef {
  return { assetId: 'cloud-adapter', version: '1.0.0', ...overrides };
}

export function makeReleaseManifest(overrides: Partial<ReleaseManifest> = {}): ReleaseManifest {
  const base = {
    schema: 'kaiwu.release-manifest/1' as const,
    releaseId: 'rel_1',
    createdAt: T0,
    createdBy: requester,
    source: { repository: 'qinglixiong/kaiwu', commitSha: '0'.repeat(40), workingTreeClean: true },
    build: { definitionDigest: digest('build-def'), evidence: { $ref: 'kaiwu.execution-evidence/1' as const, evidenceId: 'ev_build' } },
    artifacts: [{ artifactId: 'app', kind: 'bundle', mediaType: 'application/javascript', digest: digest('artifact'), sizeBytes: 1024 }],
    runtimeDefinition: {
      entryPoints: [{ entryId: 'web', componentId: 'api', kind: 'http' as const }],
      components: [{ componentId: 'api', resourceDemands: [] }],
    },
    hostRequirements: {
      resourceDemands: [],
      features: [],
      protocols: [],
      securityRequirements: [],
      securityAdvisories: [],
    },
    ...overrides,
  };
  return { ...base, releaseDigest: computeReleaseManifestDigest(base) } as ReleaseManifest;
}

export function makeDeploymentManifest(options: {
  kind?: 'deploy' | 'rollback';
  deploymentManifestId?: string;
  releaseId?: string;
  releaseManifestDigest?: Digest;
  target?: DeploymentTarget;
  environment?: string;
  compiledAt?: string;
} = {}): DeploymentManifest {
  const base: Omit<DeploymentManifest, 'deploymentManifestDigest'> = {
    schema: 'kaiwu.deployment-manifest/1',
    deploymentManifestId: options.deploymentManifestId ?? 'dman_1',
    compiledAt: options.compiledAt ?? T0,
    compilerVersion: '1.0.0',
    kind: options.kind ?? 'deploy',
    release: {
      releaseId: options.releaseId ?? 'rel_1',
      releaseManifestDigest: options.releaseManifestDigest ?? digest('release-manifest'),
    },
    target: options.target ?? target(),
    environment: options.environment ?? 'staging',
    envConfigDigest: digest('env-config'),
    sizing: { replicas: 1 },
    pools: [],
    adapter: { assetId: 'cloud-adapter', version: '1.0.0', hostCapabilityProfileDigest: digest('host-profile') },
    secretRefs: [],
  };
  return { ...base, deploymentManifestDigest: computeDeploymentManifestDigest(base) } as DeploymentManifest;
}

export function makeAdapter(overrides: Partial<DeployAdapterDescriptor> = {}): DeployAdapterDescriptor {
  return {
    schema: 'kaiwu.deploy-adapter/1',
    adapterId: 'cloud-adapter',
    version: '1.0.0',
    hostKind: 'container-host',
    hostCapabilityProfile: { path: 'profiles/staging.json', schema: 'kaiwu.host-capability/1' },
    acceptsArtifactKinds: ['bundle'],
    automation: ['deploy', 'cleanup'],
    permissionCatalog: [
      { id: 'write', destructive: false, scope: 'deployment' },
      { id: 'read', destructive: false, scope: 'deployment' },
      { id: 'delete', destructive: true, scope: 'resource' },
    ],
    credentialRequirements: [{ name: 'api-token', forPermissions: ['write', 'read', 'delete'] }],
    supportsDryRun: true,
    supportsCancel: true,
    ...overrides,
  };
}

export function deploySteps(): StepRef[] {
  return [
    { stepId: 's1', op: 'write' },
    { stepId: 's2', op: 'write' },
  ];
}

export function cleanupPlanSteps(resourceIds: readonly string[] = ['res-1']): StepRef[] {
  return resourceIds.map((resourceId, index) => ({ stepId: `cs${index + 1}`, op: 'delete', resourceId }));
}

export function makeApproval(authorizationId: string, options: {
  expiresAt?: string;
  revokedAt?: string;
  action?: ApprovalRecord['action'];
  environment?: string;
  targetId?: string;
} = {}): ApprovalRecord {
  return {
    schema: 'kaiwu.authorization-record/1',
    authorizationId,
    action: options.action ?? 'production-deploy',
    actor: human,
    approvedBy: { id: 'owner-1', displayName: 'Owner' },
    scope: {
      resources: ['deployment'],
      actions: ['deploy'],
      ...(options.environment === undefined ? {} : { environment: options.environment }),
      ...(options.targetId === undefined ? {} : { target: options.targetId }),
    },
    grantedAt: T0,
    expiresAt: options.expiresAt ?? EXPIRES,
    reason: 'test authorization',
    ...(options.revokedAt === undefined ? {} : { revokedAt: options.revokedAt }),
  };
}

export interface DeployAuthOptions {
  authorizationId?: string;
  deploymentId?: string;
  manifest?: DeploymentManifest;
  kind?: 'deploy' | 'rollback';
  rollbackOf?: string;
  permissions?: string[];
  destructiveOps?: string[];
  cleanup?: CleanupClause;
  expiresAt?: string;
  approvalExpiresAt?: string;
  revokedAt?: string;
  stepPlanDigest?: Digest;
  adapter?: AdapterRef;
  target?: DeploymentTarget;
  environment?: string;
  releaseId?: string;
  releaseManifestDigest?: Digest;
  deploymentManifestDigest?: Digest;
  reauthorizationOf?: string;
  action?: ApprovalRecord['action'];
}

export function makeDeployAuthorization(options: DeployAuthOptions = {}): DeploymentAuthorization {
  const authorizationId = options.authorizationId ?? 'authz_deploy_1';
  const deploymentId = options.deploymentId ?? 'dep_1';
  const kind = options.kind ?? options.manifest?.kind ?? 'deploy';
  const manifest = options.manifest ?? makeDeploymentManifest({ kind });
  const tgt = options.target ?? manifest.target;
  const environment = options.environment ?? manifest.environment;
  const adapter = options.adapter ?? adapterRef();
  const stepPlanDigest = options.stepPlanDigest ?? computeStepPlanDigest(deploySteps());
  const base = {
    kind,
    deploymentId,
    releaseId: options.releaseId ?? manifest.release.releaseId,
    releaseManifestDigest: options.releaseManifestDigest ?? manifest.release.releaseManifestDigest,
    deploymentManifestDigest: options.deploymentManifestDigest ?? manifest.deploymentManifestDigest,
    stepPlanDigest,
    ...(kind === 'rollback' ? { rollbackOf: options.rollbackOf ?? 'dep_old' } : {}),
    targetRef: tgt.targetRef,
    executionTargetId: tgt.executionTargetId,
    environment,
    adapter,
    permissions: options.permissions ?? ['write', 'read'],
    destructiveOps: options.destructiveOps ?? [],
    cleanup: options.cleanup ?? { onFailure: false as const },
    targetResourceScope: 'created-by-this-deployment' as const,
    expiresAt: options.expiresAt ?? EXPIRES,
  };
  const binding = { ...base, bindingDigest: computeBindingDigest(base) } as unknown as DeployAuthorizationBinding | RollbackAuthorizationBinding;
  return {
    schema: 'kaiwu.deployment-authorization/1',
    authorizationId,
    approval: makeApproval(authorizationId, {
      expiresAt: options.approvalExpiresAt ?? EXPIRES,
      ...(options.revokedAt === undefined ? {} : { revokedAt: options.revokedAt }),
      action: options.action ?? 'production-deploy',
      environment,
    }),
    binding,
    ...(options.revokedAt === undefined ? {} : { revokedAt: options.revokedAt }),
    ...(options.reauthorizationOf === undefined ? {} : { reauthorizationOf: options.reauthorizationOf }),
  };
}

export function makeCleanupPlan(options: {
  cleanupPlanId?: string;
  originalDeploymentId?: string;
  terminalEventDigest?: Digest;
  deploymentManifestDigest?: Digest;
  resources?: CleanupPlan['resources'];
  steps?: StepRef[];
  target?: DeploymentTarget;
  environment?: string;
  adapter?: AdapterRef;
} = {}): CleanupPlan {
  const tgt = options.target ?? target();
  const env = options.environment ?? 'staging';
  const adapter = options.adapter ?? adapterRef();
  const cleanupOf: CleanupOfRef = {
    deploymentId: options.originalDeploymentId ?? 'dep_1',
    terminalEventDigest: options.terminalEventDigest ?? digest('terminal-event'),
    deploymentManifestDigest: options.deploymentManifestDigest ?? digest('deployment-manifest'),
  };
  const resources = options.resources ?? [{ resourceId: 'res-1', kind: 'container', deploymentIdLabel: cleanupOf.deploymentId }];
  const steps = options.steps ?? cleanupPlanSteps(resources.map((item) => item.resourceId));
  const base: Omit<CleanupPlan, 'cleanupPlanDigest'> = {
    schema: 'kaiwu.cleanup-plan/1',
    cleanupPlanId: options.cleanupPlanId ?? 'cplan_1',
    compiledAt: T0,
    compilerVersion: '1.0.0',
    cleanupOf,
    target: tgt,
    environment: env,
    adapter,
    resources,
    steps: steps.map((step, index) => ({ stepId: step.stepId, op: step.op, resourceId: step.resourceId ?? resources[index]?.resourceId ?? 'res-1' })),
  };
  return { ...base, cleanupPlanDigest: computeCleanupPlanDigest(base) } as CleanupPlan;
}

export interface CleanupAuthOptions {
  authorizationId?: string;
  deploymentId?: string;
  plan?: CleanupPlan;
  permissions?: string[];
  destructiveOps?: string[];
  expiresAt?: string;
  approvalExpiresAt?: string;
  revokedAt?: string;
  preauthorizedBy?: string;
  action?: ApprovalRecord['action'];
}

export function makeCleanupAuthorization(options: CleanupAuthOptions = {}): DeploymentAuthorization {
  const authorizationId = options.authorizationId ?? 'authz_cleanup_1';
  const plan = options.plan ?? makeCleanupPlan();
  const bindingBase: Omit<CleanupAuthorizationBinding, 'bindingDigest'> = {
    kind: 'cleanup',
    deploymentId: options.deploymentId ?? 'dep_cleanup_1',
    cleanupOf: plan.cleanupOf,
    cleanupPlanDigest: plan.cleanupPlanDigest,
    stepPlanDigest: computeStepPlanDigest(plan.steps),
    targetRef: plan.target.targetRef,
    executionTargetId: plan.target.executionTargetId,
    environment: plan.environment,
    adapter: plan.adapter,
    permissions: options.permissions ?? ['delete'],
    destructiveOps: options.destructiveOps ?? ['delete'],
    targetResourceScope: { cleanupOf: plan.cleanupOf.deploymentId },
    expiresAt: options.expiresAt ?? EXPIRES,
    ...(options.preauthorizedBy === undefined ? {} : { preauthorizedBy: options.preauthorizedBy }),
  };
  const binding: CleanupAuthorizationBinding = { ...bindingBase, bindingDigest: computeBindingDigest(bindingBase) };
  return {
    schema: 'kaiwu.deployment-authorization/1',
    authorizationId,
    approval: makeApproval(authorizationId, {
      expiresAt: options.approvalExpiresAt ?? EXPIRES,
      ...(options.revokedAt === undefined ? {} : { revokedAt: options.revokedAt }),
      action: options.action ?? 'irreversible-delete',
      environment: plan.environment,
    }),
    binding,
    ...(options.revokedAt === undefined ? {} : { revokedAt: options.revokedAt }),
  };
}

export function makeDeployRequestDraft(options: {
  deploymentId?: string;
  manifest?: DeploymentManifest;
  releaseManifestDigest?: Digest;
  idempotencyKey?: string;
  at?: string;
} = {}): DeploymentEventDraft {
  const manifest = options.manifest ?? makeDeploymentManifest();
  return {
    type: 'requested',
    at: options.at ?? T0,
    actor: requester,
    data: {
      idempotencyKey: options.idempotencyKey ?? 'idem-1',
      kind: 'deploy',
      deploymentId: options.deploymentId ?? 'dep_1',
      target: manifest.target,
      environment: manifest.environment,
      adapter: adapterRef(),
      requestedBy: requester,
      releaseId: manifest.release.releaseId,
      releaseManifestDigest: options.releaseManifestDigest ?? manifest.release.releaseManifestDigest,
      deploymentManifestDigest: manifest.deploymentManifestDigest,
      manifest,
    },
  };
}

export function makeRollbackRequestDraft(options: {
  deploymentId?: string;
  manifest?: DeploymentManifest;
  rollbackOf?: string;
  idempotencyKey?: string;
  at?: string;
} = {}): DeploymentEventDraft {
  const manifest = options.manifest ?? makeDeploymentManifest({ kind: 'rollback' });
  return {
    type: 'requested',
    at: options.at ?? T0,
    actor: requester,
    data: {
      idempotencyKey: options.idempotencyKey ?? 'idem-rollback-1',
      kind: 'rollback',
      deploymentId: options.deploymentId ?? 'dep_rollback_1',
      target: manifest.target,
      environment: manifest.environment,
      adapter: adapterRef(),
      requestedBy: requester,
      releaseId: manifest.release.releaseId,
      releaseManifestDigest: manifest.release.releaseManifestDigest,
      deploymentManifestDigest: manifest.deploymentManifestDigest,
      manifest,
      rollbackOf: options.rollbackOf ?? 'dep_old',
    },
  };
}

export function makeCleanupRequestDraft(options: {
  deploymentId?: string;
  plan?: CleanupPlan;
  idempotencyKey?: string;
  at?: string;
} = {}): DeploymentEventDraft {
  const plan = options.plan ?? makeCleanupPlan();
  return {
    type: 'requested',
    at: options.at ?? T0,
    actor: requester,
    data: {
      idempotencyKey: options.idempotencyKey ?? 'idem-cleanup-1',
      kind: 'cleanup',
      deploymentId: options.deploymentId ?? 'dep_cleanup_1',
      target: plan.target,
      environment: plan.environment,
      adapter: plan.adapter,
      requestedBy: requester,
      cleanupOf: plan.cleanupOf,
      cleanupPlanDigest: plan.cleanupPlanDigest,
      cleanupPlan: plan,
    },
  };
}

export function authBoundDraft(auth: DeploymentAuthorization, at = T1): DeploymentEventDraft {
  const binding = auth.binding;
  return {
    type: 'authorization-bound',
    at,
    actor: human,
    data: {
      authorizationId: auth.authorizationId,
      bindingDigest: binding.bindingDigest,
      stepPlanDigest: binding.stepPlanDigest,
      ...(binding.kind === 'cleanup' ? { cleanupPlanDigest: binding.cleanupPlanDigest } : {}),
    },
  };
}

export function draft<T extends DeploymentEventDraft['type']>(
  type: T,
  data: Extract<DeploymentEventDraft, { type: T }>['data'],
  at: string,
  actor: Actor = requester,
): DeploymentEventDraft {
  return { type, data, at, actor } as DeploymentEventDraft;
}

export function appendOk(
  result: Result<{ events: DeploymentEvent[]; appended: DeploymentEvent[]; idempotent: boolean; deploymentId: string }>,
): { events: DeploymentEvent[]; appended: DeploymentEvent[]; idempotent: boolean; deploymentId: string } {
  assert.equal(result.ok, true, result.ok ? '' : JSON.stringify(result.diagnostics));
  return result.value;
}

export function errorCode(result: Result<unknown>): string {
  assert.equal(result.ok, false, 'expected failure');
  return result.ok ? '' : (result.diagnostics[0]?.code ?? '');
}

export function errorCodes(result: Result<unknown>): string[] {
  assert.equal(result.ok, false, 'expected failure');
  return result.ok ? [] : result.diagnostics.map((item) => item.code);
}

export function createdResources(deploymentId = 'dep_1', ids: readonly string[] = ['res-1']): ResourceRef[] {
  return ids.map((resourceId) => ({ resourceId, deploymentId, kind: 'container' }));
}
