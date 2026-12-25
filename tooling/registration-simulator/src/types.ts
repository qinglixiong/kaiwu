/** 注册模拟器内部类型（端口、存储与结果形态；纯类型，无运行时逻辑）。 */
import type {
  ApiErrorDetail,
  AuditEvent,
  AuditInput,
  CatalogSync,
  GitHubInstallationGrant,
  ProjectDeclaration,
  ProjectRegistration,
  PublicProjection,
  PublicationDecision,
  RegistrationIntent,
  RepositoryFacts,
  RepositoryVerification,
  VerificationAttempt,
  VerificationLease,
  WorkflowIdentity,
} from '../../shared/contract-types.ts';

export interface Clock {
  nowIso(): string;
  nowEpoch(): number;
  advance(seconds: number): void;
}

export interface IdGenerator {
  next(kind: string): string;
}

export interface OidcVerifier {
  verify(token: string): WorkflowIdentity;
}

export interface RepositoryDeclarationSnapshot {
  path: string;
  commitSha: string;
  blobSha: string;
  declaration: ProjectDeclaration;
}

export interface GitHubAppPort {
  getInstallationForRepository(repositoryId: number): GitHubInstallationGrant;
  createRepositoryScopedToken(installationId: number, repositoryId: number): unknown;
}

export interface GitHubRepositoryPort {
  getRepository(repositoryId: number, handle: unknown): RepositoryFacts;
  readFileAtCommit(repositoryId: number, commitSha: string, fixedPath: string, handle: unknown): RepositoryDeclarationSnapshot;
  getLatestCommitSha(repositoryId: number, handle: unknown): string;
}

export interface PublishProjectionInput {
  projectId: string;
  decisionRevision: string;
  syncRevision: number;
  projectionDigest?: string;
  projection: PublicProjection;
}

export interface WithdrawProjectionInput {
  projectId: string;
  decisionRevision: string;
  syncRevision: number;
}

export type PublishQueueResult =
  | { ok: true; status: 'published'; publishedProjectionRevision: string }
  | { ok: false; errorCode: string };

export type WithdrawProjectionResult =
  | { ok: true; status: 'withdrawn'; projectId: string }
  | { ok: false; errorCode: string };

export interface CatalogPublisherPort {
  preview(projection: PublicProjection): { ok: true; projection: PublicProjection };
  queue(input: PublishProjectionInput): PublishQueueResult;
  withdraw(input: WithdrawProjectionInput): WithdrawProjectionResult;
}

export interface EnginePorts {
  clock: Clock;
  idGenerator: IdGenerator;
  oidc: OidcVerifier;
  app: GitHubAppPort;
  repo: GitHubRepositoryPort;
  publisher: CatalogPublisherPort;
}

export interface IdempotencyRecord {
  hash: string;
  identityDigest: string;
  intentId: string;
  response: EngineOutcome;
}

export interface SimulatorIntent extends Omit<RegistrationIntent, 'lastResult'> {
  lastResult?: EngineOutcome | undefined;
}

export interface CommitVerificationInput {
  registration?: ProjectRegistration | null;
  sync?: CatalogSync | null;
  attempt: VerificationAttempt;
  audit?: AuditEvent | null;
  failAt?: string | null;
}

export interface CommitVerificationMeta {
  registrationId: string;
  workerId: string;
  leaseId: string;
  fencingRevision: number;
  expectedRevision: string | null;
  expectedNextRevision: string;
  attemptId: string;
  nowIso: string;
}

export interface MemoryStore {
  readonly instanceId: string;
  transaction<T>(fn: () => T): T;
  readonly consumedJtis: Set<string>;
  get(registrationId: string | undefined): ProjectRegistration | null;
  list(): ProjectRegistration[];
  findByProject(projectId: string): ProjectRegistration | null;
  findByRepository(repositoryId: number): ProjectRegistration | null;
  saveRegistration(reg: ProjectRegistration, expectedRevision?: string | null): ProjectRegistration;
  nextRevision(reg: ProjectRegistration): string;
  saveIntent(intent: SimulatorIntent): SimulatorIntent;
  getIntent(intentId: string | undefined): SimulatorIntent | null;
  getIdempotency(scope: string, key: string): IdempotencyRecord | null;
  setIdempotency(scope: string, key: string, record: IdempotencyRecord): void;
  consumeJti(jti: string): boolean;
  claimVerification(registrationId: string, workerId: string, nowIso: string, leaseSeconds?: number, taskId?: string | null): VerificationLease;
  validateLease(registrationId: string, workerId: string, leaseId: string, fencingRevision: number, nowIso: string, taskId?: string | null): VerificationLease;
  commitVerification(next: CommitVerificationInput, meta: CommitVerificationMeta): ProjectRegistration;
  getActiveLease(registrationId: string): VerificationLease | null;
  listLeases(): VerificationLease[];
  addAttempt(attempt: VerificationAttempt): VerificationAttempt;
  listAttempts(): VerificationAttempt[];
  saveSync(sync: CatalogSync): CatalogSync;
  getSyncForProject(projectId: string): CatalogSync | null;
  listSyncs(): CatalogSync[];
  hasDelivery(deliveryId: string): boolean;
  addDelivery(deliveryId: string): boolean;
  audit(event: AuditInput): AuditEvent;
  listAudit(): AuditEvent[];
}

export type EngineErrorField = ApiErrorDetail | 'LEASE_FENCED';

/** 模拟器各操作的统一结果形态：不同操作按实际分支填充其中字段。 */
export interface EngineOutcome {
  schemaVersion?: string;
  error?: ApiErrorDetail | undefined;
  // 意图提交 / 查询
  intentId?: string;
  registrationId?: string;
  status?: string;
  statusUrl?: string;
  acceptedAt?: string;
  processingRevision?: number;
  attemptCount?: number;
  identityDigest?: string;
  requestDigest?: string;
  createdAt?: string;
  intent?: SimulatorIntent;
  idempotentReplay?: boolean;
  terminal?: boolean;
  errorCode?: string | null;
  registration?: ProjectRegistration;
  // 核验 / 事件 / 发布
  sync?: CatalogSync | null | undefined;
  attempts?: VerificationAttempt[];
  decision?: PublicationDecision | null;
  projection?: PublicProjection | null;
  attempt?: VerificationAttempt;
  retryable?: boolean;
  lateWriteRejected?: boolean;
  skipped?: boolean;
  unchanged?: boolean;
  intentRejected?: boolean;
  withdrawOk?: boolean;
  publishOperationId?: string;
}

export interface AuditLogInput extends AuditInput {
  event: string;
  at: string;
}

export interface VerificationFacts extends RepositoryFacts {}
export interface VerificationRecord extends RepositoryVerification {}
