/** Public TypeScript types mirroring the normative JSON Schemas under ../schemas. */
export type Digest = `sha256:${string}`;
export type Timestamp = string;
export type Semver = string;

export type DeploymentKind = 'deploy' | 'rollback' | 'cleanup';
export type DeploymentStatus =
  | 'requested'
  | 'authorized'
  | 'started'
  | 'cancelling'
  | 'in-doubt'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'timed-out'
  | 'unknown-orphan'
  | 'rejected'
  | 'expired';
export type TerminalStatus = 'succeeded' | 'failed' | 'cancelled' | 'timed-out' | 'unknown-orphan' | 'rejected' | 'expired';
export type EffectiveOutcome = TerminalStatus;

export interface Actor { kind: 'human' | 'agent' | 'service'; id: string }
export interface TargetReference {
  refId: string;
  profileRefId: string;
  targetId: string;
  targetVersion: Semver;
  scope?: { kind: 'project' | 'module' | 'package' | 'command'; id?: string };
}
export interface DeploymentTarget { targetRef: TargetReference; executionTargetId: string; region?: string }
export interface AdapterRef { assetId: string; version: Semver }
export interface ResourceDemand {
  key: string;
  necessity: 'required' | 'optional';
  amount: number;
  unit: string;
  mode: 'per-invocation' | 'sustained' | 'peak' | 'burst';
  subject: 'invocation' | 'instance' | 'deployment' | { sharedPool: string };
  relation?: 'serial' | 'parallel';
  scope: 'per-instance' | 'per-deployment';
}
export interface ResourceRef { resourceId: string; deploymentId: string; kind?: string }
export interface StepRef { stepId: string; op: string; resourceId?: string }
export interface CleanupOfRef { deploymentId: string; terminalEventDigest: Digest; deploymentManifestDigest: Digest }

export interface ReleaseManifest {
  schema: 'kaiwu.release-manifest/1';
  releaseId: string;
  createdAt: Timestamp;
  createdBy: Actor;
  source: { repository: string; commitSha: string; workingTreeClean: boolean };
  build: { definitionDigest: Digest; evidence: { $ref: 'kaiwu.execution-evidence/1'; evidenceId: string } };
  artifacts: { artifactId: string; kind: string; mediaType: string; digest: Digest; sizeBytes: number; pathHint?: string }[];
  runtimeDefinition: {
    entryPoints: { entryId: string; componentId: string; kind: 'http' | 'event' | 'scheduled' | 'cli' }[];
    components: { componentId: string; resourceDemands: ResourceDemand[] }[];
    calls?: { from: string; to: string; sync: boolean; parallel?: boolean; maxCalls?: number }[];
    sharedPools?: { poolId: string; key: string; hostBounded: boolean }[];
  };
  hostRequirements: {
    resourceDemands: ResourceDemand[];
    features: string[];
    protocols: { protocol: string; minVersion: string }[];
    securityRequirements: { constraint: string; value: string | number | boolean }[];
    securityAdvisories: { constraint: string; recommended?: string | number | boolean }[];
  };
  releaseDigest: Digest;
}

export interface DeploymentManifest {
  schema: 'kaiwu.deployment-manifest/1';
  deploymentManifestId: string;
  compiledAt: Timestamp;
  compilerVersion: string;
  kind: 'deploy' | 'rollback';
  release: { releaseId: string; releaseManifestDigest: Digest };
  target: DeploymentTarget;
  environment: string;
  envConfigDigest: Digest;
  sizing: { replicas: number };
  pools: { poolId: string; key: string; hostBounded: boolean; hostLimit: null }[];
  adapter: { assetId: string; version: Semver; hostCapabilityProfileDigest: Digest };
  secretRefs: { name: string; purpose: string }[];
  deploymentManifestDigest: Digest;
}

export interface CleanupPlan {
  schema: 'kaiwu.cleanup-plan/1';
  cleanupPlanId: string;
  compiledAt: Timestamp;
  compilerVersion: string;
  cleanupOf: CleanupOfRef;
  target: DeploymentTarget;
  environment: string;
  adapter: AdapterRef;
  resources: { resourceId: string; kind: string; deploymentIdLabel: string }[];
  steps: { stepId: string; op: string; resourceId: string }[];
  cleanupPlanDigest: Digest;
}

export interface DeployAdapterDescriptor {
  schema: 'kaiwu.deploy-adapter/1';
  adapterId: string;
  version: Semver;
  hostKind: string;
  hostCapabilityProfile: { path: string; schema: 'kaiwu.host-capability/1' };
  acceptsArtifactKinds: string[];
  automation: string[];
  permissionCatalog: { id: string; destructive: boolean; scope: string }[];
  credentialRequirements: { name: string; forPermissions: string[] }[];
  supportsDryRun: boolean;
  supportsCancel: boolean;
}

export interface CleanupPreauthorization {
  onFailure: true;
  scope: 'created-by-this-deployment';
  permissions: string[];
  destructiveOps: string[];
  expiresAt: Timestamp;
}
export interface NoCleanupPreauthorization { onFailure: false }
export type CleanupClause = CleanupPreauthorization | NoCleanupPreauthorization;

export interface DeployAuthorizationBinding {
  kind: 'deploy';
  deploymentId: string;
  releaseId: string;
  releaseManifestDigest: Digest;
  deploymentManifestDigest: Digest;
  stepPlanDigest: Digest;
  targetRef: TargetReference;
  executionTargetId: string;
  environment: string;
  adapter: AdapterRef;
  permissions: string[];
  destructiveOps: string[];
  cleanup: CleanupClause;
  targetResourceScope: 'created-by-this-deployment';
  expiresAt: Timestamp;
  bindingDigest: Digest;
}
export interface RollbackAuthorizationBinding extends Omit<DeployAuthorizationBinding, 'kind'> {
  kind: 'rollback';
  rollbackOf: string;
}
export interface CleanupAuthorizationBinding {
  kind: 'cleanup';
  deploymentId: string;
  cleanupOf: CleanupOfRef;
  cleanupPlanDigest: Digest;
  stepPlanDigest: Digest;
  targetRef: TargetReference;
  executionTargetId: string;
  environment: string;
  adapter: AdapterRef;
  permissions: string[];
  destructiveOps: string[];
  targetResourceScope: { cleanupOf: string };
  expiresAt: Timestamp;
  bindingDigest: Digest;
  preauthorizedBy?: string;
}
export type AuthorizationBinding = DeployAuthorizationBinding | RollbackAuthorizationBinding | CleanupAuthorizationBinding;

export interface ApprovalRecord {
  schema: 'kaiwu.authorization-record/1';
  authorizationId: string;
  action: 'production-deploy' | 'paid-resource' | 'real-account' | 'external-send' | 'sensitive-permission' | 'irreversible-delete' | 'license-change' | 'data-migration' | 'other';
  actor: Actor;
  approvedBy: { id: string; displayName?: string };
  scope: { resources: string[]; actions: string[]; environment?: string; target?: string };
  grantedAt: Timestamp;
  expiresAt: Timestamp;
  reason?: string;
  evidenceRef?: string;
  revokedAt?: Timestamp;
  revocationReason?: string;
}

export interface DeploymentAuthorization {
  schema: 'kaiwu.deployment-authorization/1';
  authorizationId: string;
  approval: ApprovalRecord;
  binding: AuthorizationBinding;
  revokedAt?: Timestamp;
  revocationReason?: string;
  reauthorizationOf?: string;
}

export interface RequestedDeployData {
  idempotencyKey: string;
  kind: 'deploy';
  deploymentId: string;
  target: DeploymentTarget;
  environment: string;
  adapter: AdapterRef;
  requestedBy: Actor;
  previousDeploymentOf?: string;
  releaseId: string;
  releaseManifestDigest: Digest;
  deploymentManifestDigest: Digest;
  manifest: DeploymentManifest;
}
export interface RequestedRollbackData extends Omit<RequestedDeployData, 'kind'> {
  kind: 'rollback';
  rollbackOf: string;
}
export interface RequestedCleanupData {
  idempotencyKey: string;
  kind: 'cleanup';
  deploymentId: string;
  target: DeploymentTarget;
  environment: string;
  adapter: AdapterRef;
  requestedBy: Actor;
  previousDeploymentOf?: string;
  cleanupOf: CleanupOfRef;
  cleanupPlanDigest: Digest;
  cleanupPlan: CleanupPlan;
}
export type RequestedData = RequestedDeployData | RequestedRollbackData | RequestedCleanupData;

export interface DeploymentEventDataMap {
  requested: RequestedData;
  'validation-failed': { code: string; message: string };
  'authorization-bound': { authorizationId: string; bindingDigest: Digest; stepPlanDigest: Digest; cleanupPlanDigest?: Digest };
  'authorization-invalid': { reason: 'expired' | 'revoked' | 'binding-mismatch' | 'scope-mismatch' };
  started: { startedAt: Timestamp; writeAheadRef: string };
  'host-accepted': { externalId: string; createdResourceIds: ResourceRef[] };
  'cancel-requested': { reason: string; confirmedByHost: boolean };
  cancelled: { reason: string; confirmedByHost: boolean };
  'cancel-failed': { reason: string; confirmedByHost: boolean };
  'step-started': { stepId: string; op: string; durationMs?: number };
  'step-succeeded': { stepId: string; op: string; durationMs?: number };
  'step-failed': { stepId: string; op: string; durationMs?: number };
  'remote-succeeded': { evidenceId: string; endpoints: string[]; resourceIds: string[]; observedDuringCancel?: true };
  'remote-failed': { code: string; message: string; createdResourceIds: ResourceRef[] };
  'in-doubt': { cause: 'timeout' | 'lost-contact' | 'record-write-failed'; timeoutMs?: number };
  reconciled: { source: 'host-query' | 'ci-evidence' | 'idempotency-lookup'; observedOutcome: 'succeeded' | 'failed' | 'cleaned'; evidenceId?: string };
  'cleanup-succeeded': { removedIds: string[] };
  'cleanup-failed': { remainingIds: string[] };
  'late-evidence-arrived': {
    evidenceId: string;
    evidenceKind: string;
    source: 'host-query' | 'ci-evidence' | 'manual' | 'platform';
    observedOutcome: 'succeeded' | 'failed' | 'partial';
    observedAt: Timestamp;
    evidenceDigest: Digest;
    claimedForSeq?: number;
  };
  'reconciliation-evaluated': {
    observedReality: ObservedReality;
    discrepancy: Discrepancy;
    requiredAction: RequiredAction;
  };
  'reconciliation-decided': {
    decision: ReconciliationDecision;
    reason: string;
    actor: Actor;
    approvedBy?: string;
    followUpDeploymentId?: string;
    followUp?: FollowUp[];
  };
  'evidence-rejected': {
    evidenceId: string;
    source: 'host-query' | 'ci-evidence' | 'manual' | 'platform';
    reason: 'digest-mismatch' | 'source-unverifiable';
    observedDigest?: Digest;
    claimedForSeq?: number;
  };
  'anchor-recorded': DeploymentAnchorData;
  note: { text: string; author: string };
}
export type DeploymentEventType = keyof DeploymentEventDataMap;
export type DeploymentEventData = DeploymentEventDataMap[DeploymentEventType];

export interface DeploymentEventEnvelope<T extends DeploymentEventType = DeploymentEventType> {
  seq: number;
  type: T;
  at: Timestamp;
  actor: Actor;
  data: DeploymentEventDataMap[T];
  prevEventDigest: Digest | null;
  eventDigest: Digest;
}
export type DeploymentEvent = { [T in DeploymentEventType]: DeploymentEventEnvelope<T> }[DeploymentEventType];
export type DeploymentEventDraft = { [T in DeploymentEventType]: { type: T; at: Timestamp; actor: Actor; data: DeploymentEventDataMap[T] } }[DeploymentEventType];

export interface DeploymentAnchorData {
  anchorId: string;
  anchorType: 'git-evidence-pr' | 'ci-attestation' | 'host-tag' | 'external';
  locator: string;
  anchoredSeq: number;
  anchoredHeadDigest: Digest;
  anchoredAt: Timestamp;
  recordedBy: string;
}
export type DeploymentAnchor = DeploymentAnchorData;

export type ObservedReality = 'matches-terminal' | 'contradicts-terminal' | 'partial-resources' | 'unknown';
export type Discrepancy =
  | 'none'
  | 'TERMINAL_FAILED_BUT_REMOTE_SUCCEEDED'
  | 'TERMINAL_SUCCEEDED_BUT_REMOTE_GONE'
  | 'TERMINAL_CANCELLED_BUT_REMOTE_SUCCEEDED'
  | 'ORPHAN_RESOURCES';
export type RequiredAction = 'no-action' | 'adopt' | 'remediate' | 'dismiss' | 'close';
export type ReconciliationDecision = 'no-action' | 'adopted' | 'remediated' | 'dismissed';
export type Resolution = 'open' | 'no-action' | 'adopted' | 'remediated' | 'dismissed';
export interface FollowUp { deploymentId: string; kind: 'cleanup' | 'rollback' | 'deploy' }

export interface DeploymentRecordProjection {
  schema: 'kaiwu.deployment-record/1';
  deploymentId: string;
  kind: DeploymentKind;
  status: DeploymentStatus;
  terminalSeq: number | null;
  terminalEventDigest: Digest | null;
  terminalReason: string | null;
  lastSeq: number;
  updatedAt: Timestamp;
  request: {
    idempotencyKey: string;
    target: DeploymentTarget;
    environment: string;
    adapter: AdapterRef;
    requestedBy: Actor;
    releaseId?: string;
    releaseManifestDigest?: Digest;
    deploymentManifestDigest?: Digest;
    cleanupPlanDigest?: Digest;
    rollbackOf?: string;
    cleanupOf?: CleanupOfRef;
    previousDeploymentOf?: string;
  };
  authorization: { authorizationId: string; bindingDigest: Digest; stepPlanDigest: Digest; cleanupPlanDigest?: Digest } | null;
  endpoints: string[];
  evidenceRefs: string[];
  createdResourceIds: ResourceRef[];
  removedIds: string[];
  remainingIds: string[];
}

export interface LateEvidenceProjection {
  seq: number;
  evidenceId: string;
  source: 'host-query' | 'ci-evidence' | 'manual' | 'platform';
  observedOutcome: 'succeeded' | 'failed' | 'partial';
  observedAt: Timestamp;
  verified: true;
}
export interface RejectedEvidenceProjection {
  seq: number;
  evidenceId: string;
  reason: 'digest-mismatch' | 'source-unverifiable';
  observedAt: Timestamp;
  observedDigest?: Digest;
}
export interface ReconciliationProjection {
  schema: 'kaiwu.deployment-reconciliation/1';
  deploymentId: string;
  kind: DeploymentKind;
  attempt: { status: DeploymentStatus; terminalSeq: number | null; terminalEventDigest: Digest | null };
  observedReality: ObservedReality;
  discrepancy: Discrepancy;
  lateEvidence: LateEvidenceProjection[];
  rejectedEvidence: RejectedEvidenceProjection[];
  resolution: Resolution;
  effectiveOutcome: EffectiveOutcome | null;
  followUp: FollowUp[];
  decidedBy: { seq: number; decision: ReconciliationDecision; approvedBy?: string; reason: string } | null;
  lastSeq: number;
  updatedAt: Timestamp;
}

export interface DeploymentProjection { record: DeploymentRecordProjection; reconciliation: ReconciliationProjection }

export interface ChainAnchorVerification {
  seq: number;
  digest: Digest;
  match: boolean;
  anchorType: DeploymentAnchorData['anchorType'];
  anchorId: string;
}
export interface ChainError { code: string; message: string; seq?: number }
export interface ChainVerification {
  chainValid: boolean;
  errors: ChainError[];
  codes: string[];
  warnings: string[];
  head: { seq: number; digest: Digest } | null;
  anchors: ChainAnchorVerification[];
  truncationDetected: boolean;
  forkDetected: boolean;
  level: 0 | 1 | 2 | 3;
  unanchored: boolean;
}

export interface ChainVerificationOptions {
  /** Optional second chain (same deploymentId) used to detect a fork at the same seq with another digest. */
  otherChainEvents?: readonly DeploymentEvent[];
}
