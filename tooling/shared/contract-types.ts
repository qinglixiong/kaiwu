/** 跨 tooling 共享的领域契约类型（纯类型，无运行时逻辑）。 */

export interface ProjectRepository {
  provider: string;
  owner: string;
  name: string;
}

export interface ProjectPlatform {
  baseline: string;
  capabilities: string[];
}

export interface ProjectEnvironment {
  name: string;
  purpose: string;
}

export interface ProjectPublication {
  optIn: boolean;
}

/** 项目自报声明 kaiwu.project.json（不可信输入） */
export interface ProjectDeclaration {
  schemaVersion: string;
  projectId: string;
  name: string;
  summary?: string | undefined;
  platform: ProjectPlatform;
  repository: ProjectRepository;
  environments: ProjectEnvironment[];
  publication: ProjectPublication;
  registration?: { mode: string; target: string } | undefined;
  tags?: string[] | undefined;
  homepage?: string | undefined;
  forkedFrom?: { projectId: string; repository: string } | undefined;
}

export type RegistrationStatus =
  | 'pending' | 'verifying' | 'verified' | 'retrying' | 'stale'
  | 'suspended' | 'rejected' | 'revoked' | 'archived';

/** 登记服务维护的项目与真实 GitHub 仓库绑定记录 */
export interface ProjectRegistration {
  registrationId: string;
  instanceId?: string | undefined;
  projectId: string;
  provider: string;
  repositoryId: number;
  ownerId: number;
  canonicalFullName: string;
  status: RegistrationStatus;
  createdAt: string;
  updatedAt: string;
  registrationRevision: string;
  initialBinding?: boolean | undefined;
  installationId?: number | undefined;
  lastVerificationId?: string | undefined;
  lastVerifiedAt?: string | undefined;
  nextVerificationAt?: string | undefined;
  failureCode?: string | undefined;
  failureCount?: number | undefined;
  suspensionReason?: string | undefined;
  declarationCommitSha?: string | undefined;
  declarationBlobSha?: string | undefined;
  publicationOptIn?: boolean | undefined;
  createdByIdentity?: { iss: string; repository_id: number; workflow_ref: string } | undefined;
  bindingStatus?: 'unbound' | 'bound' | undefined;
}

/** 服务端授权 GitHub Adapter 产出的独立核验事实 */
export interface RepositoryVerification {
  provider: string;
  repositoryId: number;
  ownerId: number;
  installationId: number;
  registrationRevision: string;
  canonicalFullName: string;
  visibility: string;
  defaultBranch: string;
  archived: boolean;
  installationAuthorizationStatus: string;
  verifiedAt: string;
  expiresAt: string;
  verificationRevision: string;
  licenseSpdx?: string | undefined;
  licenseEvidenceStatus?: string | undefined;
  thirdPartyLicenseStatus?: string | undefined;
  licenseEvidenceDigest?: string | undefined;
}

export type PublicationDecisionStatus =
  | 'not_requested' | 'pending' | 'eligible' | 'published'
  | 'suspended' | 'withdrawn' | 'rejected';

export interface PublicationDecision {
  projectId: string;
  status: PublicationDecisionStatus;
  eligible: boolean;
  reasonCodes: string[];
  registrationRevision: string;
  verificationRevision: string;
  decidedAt: string;
  policyVersion?: string | undefined;
}

export interface CatalogPublicationDecision {
  projectId: string;
  status: PublicationDecisionStatus;
  eligible: boolean;
  reasonCodes: string[];
  policyVersion: string;
  verifiedAt: string | null;
  evidenceDigest: string;
}

export interface CatalogAdmissionPolicy {
  schemaVersion: string;
  policyVersion: string;
  platformLicense?: { spdx?: string; note?: string } | undefined;
  catalogAdmission: {
    requireLicenseEvidence: string;
    requireThirdPartyLicenseStatus: string;
    requireRegistrationRevisionBinding: boolean;
    requireInstallationIdBinding: boolean;
    maxVerificationTtlDays: number;
    allowedProjectLicenses: string[];
  };
}

export interface PublicProjection {
  projectId: string;
  name: string;
  platform: string;
  repositoryUrl: string;
  license: string | undefined;
  licenseEvidenceStatus: string | undefined;
  lastVerifiedAt: string;
  summary?: string | undefined;
}

export interface AssetManifest {
  schemaVersion: string;
  assetId: string;
  name: string;
  type: string;
  version: string;
  status: string;
  summary: string;
  maintainer?: string;
  source: { repository: string; path: string; commit: string };
  license: { spdx: string; notice: string; copyright: string };
  contractVersion: string;
  runtimeCompat?: string[];
  dependencies?: string[];
  delivery: { mode: string; install: string; verifyCommand: string };
  verification: { command: string; contractTests: string[] };
  upgrade: { policy: string; diffCommand: string };
  exit: { uninstallCommand: string; dataImpact: string };
}

export interface AssetLock {
  projectId: string;
  assets: Array<{ assetId: string; license: string; contractVersion: string }>;
}

export interface ProvenanceRecord {
  asset: string;
  license: string;
  contractVersion: string;
}

export interface CatalogAssetEntry {
  assetId: string;
  name: string;
  type: string;
  version: string;
  status: string;
  summary: string;
  license: { spdx: string };
  contractVersion: string;
  delivery: { mode: string };
}

export interface CatalogProjectEntry {
  projectId: string;
  name: string;
  platform: string;
  repositoryUrl: string;
  license: string | undefined;
  licenseEvidenceStatus: string | undefined;
  lastVerifiedAt: string;
  summary?: string | undefined;
}

export interface PublicCatalog {
  schemaVersion: string;
  generatedBy: string;
  policyVersion: string;
  assets: CatalogAssetEntry[];
  projects: CatalogProjectEntry[];
}

export interface PublicCatalogPointer {
  schemaVersion: string;
  buildId: string;
  manifestSha256: string;
  catalogSchemaVersion: string;
}

export interface ReleaseManifestFile {
  name: string;
  bytes: number;
  sha256: string;
}

export interface ReleaseManifest {
  schemaVersion: string;
  buildId: string;
  files: ReleaseManifestFile[];
}

export interface WorkflowIdentity {
  iss: string;
  aud: string;
  sub: string;
  repository: string;
  repository_id: number;
  repository_owner_id: number;
  ref: string;
  sha: string;
  workflow_ref: string;
  iat: number;
  nbf: number;
  exp: number;
  jti: string;
  run_id?: number | undefined;
  run_attempt?: number | undefined;
}

export interface GitHubInstallationGrant {
  installationId: number;
  accountId: number;
  accountLogin: string;
  accountType: string;
  repositorySelection: string;
  selectedRepositoryIds?: number[] | undefined;
  permissions?: { metadata: string; contents: string } | undefined;
  installedAt: string;
  lastValidatedAt: string;
  authorizationStatus: string;
}

export interface RepositoryFacts {
  provider: string;
  repositoryId: number;
  ownerId: number;
  canonicalFullName: string;
  visibility: string;
  archived: boolean;
  defaultBranch: string;
  installationId: number;
  verifiedRepositoryId: number;
  verifiedOwnerId: number;
  sourceCommitSha?: string | undefined;
  declarationBlobSha?: string | undefined;
  verifiedAt: string;
  expiresAt: string;
  verificationRevision: string;
  authorizationRevision: string;
  licenseSpdx?: string | undefined;
  licenseEvidenceStatus?: string | undefined;
  thirdPartyLicenseStatus?: string | undefined;
  licenseEvidenceDigest?: string | undefined;
}

export interface RegistrationIntentRequest {
  schemaVersion: string;
  declarationPath: string;
  requestedOperation: string;
  [key: string]: unknown;
}

export interface WebhookDelivery {
  deliveryId: string;
  event: string;
  action: string;
  repositoryId: number;
  installationId: number;
  receivedAt: string;
  signatureValid: boolean;
  payloadHash: string;
  processingStatus: string;
}

export interface VerificationAttempt {
  attemptId: string;
  registrationId: string;
  attemptNumber: number;
  status: string;
  startedAt?: string | undefined;
  finishedAt?: string | undefined;
  nextAttemptAt?: string | undefined;
  errorCode?: string | undefined;
  providerRequestId?: string | undefined;
  verificationRevision?: string | undefined;
}

export interface CatalogSync {
  syncId: string;
  projectId: string;
  decisionRevision: string;
  syncRevision: number;
  status: string;
  attemptCount: number;
  nextAttemptAt?: string | undefined;
  lastAttemptAt?: string | undefined;
  lastErrorCode?: string | undefined;
  publishedProjectionRevision?: string | undefined;
}

export interface VerificationLease {
  leaseId: string;
  registrationId: string;
  workerId: string;
  taskId: string | null;
  fencingRevision: number;
  leaseExpiresAt: string;
  registrationRevision: string;
}

export interface RegistrationIntent {
  intentId: string;
  instanceId: string;
  registrationId: string;
  repositoryId: number;
  ownerId: number;
  identity: WorkflowIdentity;
  identityDigest: string;
  requestDigest: string;
  idempotencyKey: string;
  status: string;
  processingRevision: number;
  attemptCount: number;
  createdAt: string;
  lastResult?: unknown;
}

export interface IdempotencyRecord {
  hash: string;
  identityDigest: string;
  intentId: string;
  response: unknown;
}

export interface AuditEvent {
  instanceId: string;
  correlationId: string;
  event: string;
  registrationId: string | null;
  status: string | null;
  errorCode: string | null;
  at: string;
}

export interface AuditInput {
  event: string;
  registrationId?: string | null | undefined;
  status?: string | null | undefined;
  errorCode?: string | null | undefined;
  at: string;
  correlationId?: string | undefined;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  retryable: boolean;
  correlationId: string;
}

export interface ApiError {
  schemaVersion: string;
  error: ApiErrorDetail;
}
