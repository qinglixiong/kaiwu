// 阶段 2.0.2 纯领域模拟器（零依赖）：身份/授权/仓库事实/声明/登记/发布决策/目录同步分离。
// 不是生产 API：所有外部行为由显式注入的 fake ports 提供；不得描述为真实 GitHub 验证。
import crypto from 'node:crypto';
import { loadSchema, validate } from '../../shared/validate-schemas.ts';
import { evaluatePublication, loadCatalogAdmissionPolicy, projectPublicProjection } from '../../public-catalog/publication-policy.ts';
import { evaluateWorkflowIdentity, DEFAULT_POLICY } from './oidc-policy.ts';
import { computeRetry, RETRY_POLICY } from './retry-policy.ts';
import { createMemoryStore, canonicalize } from './store.ts';
import { assertTransition, isTerminal } from './transition-policy.ts';
import type {
  ApiError,
  ApiErrorDetail,
  AuditEvent,
  CatalogSync,
  GitHubInstallationGrant,
  ProjectRegistration,
  PublicProjection,
  PublicationDecision,
  RegistrationIntentRequest,
  RegistrationStatus,
  RepositoryFacts,
  RepositoryVerification,
  VerificationAttempt,
  VerificationLease,
  WebhookDelivery,
  WorkflowIdentity,
} from '../../shared/contract-types.ts';
import type { OidcPolicy } from './oidc-policy.ts';
import type { RetryPolicy } from './retry-policy.ts';
import type {
  EngineOutcome,
  EnginePorts,
  MemoryStore,
  RepositoryDeclarationSnapshot,
} from './types.ts';

export const FIXED_DECLARATION_PATH = 'kaiwu.project.json';
export const DEFAULT_INSTANCE_ID = 'instance-fixture';
const TRANSIENT = new Set(['PROVIDER_RATE_LIMITED', 'PROVIDER_UNAVAILABLE', 'PROVIDER_TIMEOUT']);
const PENDING_STATUSES = new Set(['published', 'queued', 'publishing', 'retrying']);
const sha256 = (text: string): string => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const deepFreeze = <T>(obj: T): T => {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    for (const v of Object.values(obj as Record<string, unknown>)) deepFreeze(v);
    Object.freeze(obj);
  }
  return obj;
};
const identityDigestOf = (identity: WorkflowIdentity): string => sha256(JSON.stringify(canonicalize(identity)));
const canonicalHash = (obj: unknown): string => JSON.stringify(canonicalize(obj));

export function apiError(code: string, message = code, retryable = false, correlationId = 'corr_sim'): ApiError {
  return { schemaVersion: 'kaiwu.api-error/1', error: { code, message, retryable, correlationId } };
}
class CodedError extends Error {
  code: string;
  retryable: boolean;
  constructor(code: string, retryable = false) { super(code); this.code = code; this.retryable = retryable; }
}
const fail = (code: string, retryable = false): never => { throw new CodedError(code, retryable); };

interface CodedErrorLike {
  code?: string;
  retryable?: boolean;
  retryAfterSeconds?: number;
}
const errorField = (e: unknown): CodedErrorLike => (e && typeof e === 'object' ? e : {}) as CodedErrorLike;

function stripUndefined<T extends object>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

interface QueuedProjectionEntry {
  projection: PublicProjection;
  digest: string;
  bytes: string;
}
interface PublishOperation {
  projectId: string;
  decisionRevision: string;
  syncRevision: number;
  projectionDigest: string;
  publishOperationId: string;
  status: 'active' | 'published' | 'retrying' | 'withdrawn';
}

export interface Actor {
  instanceId: string;
  role: string;
}
export interface SimulatorEvent {
  event?: string | undefined;
  registrationId?: string | undefined;
  repositoryId?: number | undefined;
  delivery?: WebhookDelivery | undefined;
  verified?: boolean | undefined;
  expectedRevision?: string | undefined;
  decisionRevision?: string | undefined;
  syncRevision?: number | undefined;
  projectionDigest?: string | undefined;
  publishOperationId?: string | undefined;
  [key: string]: unknown;
}
export interface SubmitRegistrationIntentArgs {
  request: RegistrationIntentRequest;
  tokenHandle: string;
  idempotencyKey: string;
  instanceId?: string | undefined;
}
export interface ProcessIntentArgs {
  intentId?: string | undefined;
  instanceId?: string | undefined;
}
export interface GetIntentArgs {
  intentId?: string | undefined;
  instanceId?: string | undefined;
  actor?: Actor | null | undefined;
}
export interface GetRegistrationArgs {
  registrationId?: string | undefined;
  actor?: Actor | null | undefined;
}
export interface ReverifyArgs {
  registrationId: string;
  expectedRevision?: string | null | undefined;
  actor?: Actor | null | undefined;
  workerId?: string | undefined;
  onBarrier?: ((ctx: { phase: string; lease: VerificationLease }) => void) | null | undefined;
}
export interface CompleteVerificationWithLeaseArgs {
  registrationId: string;
  workerId: string;
  leaseId: string;
  fencingRevision: number;
  expectedRevision?: string | null | undefined;
}
export interface WithdrawArgs {
  registrationId: string;
  expectedRevision?: string | null | undefined;
  actor?: Actor | null | undefined;
}
export interface PublishCatalogSyncArgs {
  projectId?: string | undefined;
  decisionRevision?: string | undefined;
  syncRevision?: number | undefined;
  projectionDigest?: string | undefined;
  publishOperationId?: string | undefined;
}
export interface QueuedProjection {
  projection: PublicProjection;
  digest: string;
}
export interface SimulatorSnapshot {
  registrations: ProjectRegistration[];
  attempts: VerificationAttempt[];
  syncs: CatalogSync[];
  leases: VerificationLease[];
  audit: AuditEvent[];
}
export type CompleteVerificationOutcome = Omit<EngineOutcome, 'error'> & {
  error?: ApiErrorDetail | 'LEASE_FENCED' | undefined;
};
export interface RegistrationEngine {
  submitRegistrationIntent(args: SubmitRegistrationIntentArgs): EngineOutcome;
  processIntent(args: ProcessIntentArgs): EngineOutcome;
  getIntent(args: GetIntentArgs): EngineOutcome;
  applyEvent(event: SimulatorEvent): EngineOutcome;
  getRegistration(args: GetRegistrationArgs): EngineOutcome;
  reverify(args: ReverifyArgs): EngineOutcome;
  completeVerificationWithLease(args: CompleteVerificationWithLeaseArgs): CompleteVerificationOutcome;
  withdraw(args: WithdrawArgs): EngineOutcome;
  publishCatalogSync(args?: PublishCatalogSyncArgs): EngineOutcome;
  queuedProjectionFor(projectId: string, decisionRevision: string | undefined, syncRevision: number | undefined): QueuedProjection | null;
  snapshot(): SimulatorSnapshot;
  replay(events: SimulatorEvent[]): string;
  store: MemoryStore;
}

export interface CreateRegistrationEngineOptions {
  ports: EnginePorts;
  policy?: OidcPolicy;
  store?: MemoryStore | null;
  retryPolicy?: RetryPolicy;
}

export function createRegistrationEngine({
  ports, policy = DEFAULT_POLICY, store = null, retryPolicy = RETRY_POLICY,
}: CreateRegistrationEngineOptions): RegistrationEngine {
  const { clock, idGenerator, oidc, app, repo, publisher } = ports;
  const db = store ?? createMemoryStore({ instanceId: DEFAULT_INSTANCE_ID, idGenerator });
  const catalogPolicy = loadCatalogAdmissionPolicy();
  const queuedProjections = new Map<string, QueuedProjectionEntry>(); // `${projectId}:${decisionRevision}:${syncRevision}` -> frozen { projection, digest, bytes }
  const publishOperations = new Map<string, PublishOperation>(); // publishOperationId -> operation state
  /** 全操作原子边界：Store 与引擎内存投影/发布操作同时快照，异常整体回滚 */
  const atomic = <T>(fn: () => T): T => {
    const qp = new Map(queuedProjections);
    const po = new Map(publishOperations);
    return db.transaction(() => {
      try { return fn(); }
      catch (e) {
        queuedProjections.clear();
        for (const [k, v] of qp) queuedProjections.set(k, v);
        publishOperations.clear();
        for (const [k, v] of po) publishOperations.set(k, v);
        throw e;
      }
    });
  };

  interface SetSyncExtra {
    nextAttemptAt?: string;
    lastAttemptAt?: string;
    lastErrorCode?: string;
    publishedProjectionRevision?: string;
    projection?: PublicProjection | null;
  }
  const setSync = (reg: ProjectRegistration, status: string, decisionRevision: string, extra: SetSyncExtra = {}): CatalogSync => {
    const prev = db.getSyncForProject(reg.projectId);
    const sync: CatalogSync = {
      syncId: prev?.syncId ?? idGenerator.next('sync'),
      projectId: reg.projectId,
      decisionRevision,
      syncRevision: (prev?.syncRevision ?? 0) + 1,
      status,
      attemptCount: (prev?.attemptCount ?? 0) + (status === 'retrying' ? 1 : 0),
      ...(status === 'retrying' ? { nextAttemptAt: extra.nextAttemptAt } : {}),
      ...(extra.lastAttemptAt ? { lastAttemptAt: extra.lastAttemptAt } : {}),
      ...(extra.lastErrorCode ? { lastErrorCode: extra.lastErrorCode } : {}),
      ...(extra.publishedProjectionRevision ? { publishedProjectionRevision: extra.publishedProjectionRevision } : {}),
    };
    const cleanSync = stripUndefined(sync);
    const errs = validate(cleanSync, loadSchema('catalog-sync'), 'CatalogSync');
    if (errs.length) throw new Error(`CatalogSync 自身非法：${errs.join('；')}`);
    db.saveSync(cleanSync);
    if (extra.projection) {
      const bytes = JSON.stringify(canonicalize(extra.projection));
      queuedProjections.set(`${sync.projectId}:${sync.decisionRevision}:${sync.syncRevision}`,
        Object.freeze({ projection: deepFreeze(structuredClone(extra.projection)), digest: sha256(bytes), bytes }));
    }
    return cleanSync;
  };
  const MAX_VERIFICATION_TTL_MS = catalogPolicy.catalogAdmission.maxVerificationTtlDays * 86_400_000;
  const effectiveExpiresAt = (verifiedAt: string, factsExpiresAt: string): string => {
    const cap = Date.parse(verifiedAt) + MAX_VERIFICATION_TTL_MS;
    return new Date(Math.min(Date.parse(factsExpiresAt), cap)).toISOString().replace(/\.\d{3}Z$/, 'Z');
  };
  const verificationFromFacts = (
    facts: RepositoryFacts,
    grant: GitHubInstallationGrant,
    reg: { registrationRevision: string },
    opts: { verifiedAt?: string; expiresAt?: string } = {},
  ): RepositoryVerification => ({
    provider: 'github', repositoryId: facts.repositoryId, ownerId: facts.ownerId,
    installationId: grant.installationId,
    registrationRevision: reg.registrationRevision,
    canonicalFullName: facts.canonicalFullName, visibility: facts.visibility,
    defaultBranch: facts.defaultBranch, archived: facts.archived,
    installationAuthorizationStatus: grant.authorizationStatus,
    verifiedAt: opts.verifiedAt ?? facts.verifiedAt, expiresAt: opts.expiresAt ?? facts.expiresAt,
    verificationRevision: facts.verificationRevision,
    licenseEvidenceStatus: facts.licenseEvidenceStatus ?? 'missing',
    thirdPartyLicenseStatus: facts.thirdPartyLicenseStatus ?? 'unknown',
    licenseEvidenceDigest: facts.licenseEvidenceDigest ?? '',
    ...(facts.licenseSpdx ? { licenseSpdx: facts.licenseSpdx } : {}),
  });
  interface AttemptExtra {
    startedAt?: string;
    finishedAt?: string;
    nextAttemptAt?: string;
    errorCode?: string;
    verificationRevision?: string;
  }
  const addAttempt = (reg: { registrationId: string }, status: string, attemptNumber: number, extra: AttemptExtra = {}): VerificationAttempt => {
    const attempt: VerificationAttempt = {
      attemptId: idGenerator.next('attempt'),
      registrationId: reg.registrationId,
      attemptNumber,
      status,
      ...(extra.startedAt ? { startedAt: extra.startedAt } : {}),
      ...(extra.finishedAt ? { finishedAt: extra.finishedAt } : {}),
      ...(extra.nextAttemptAt ? { nextAttemptAt: extra.nextAttemptAt } : {}),
      ...(extra.errorCode ? { errorCode: extra.errorCode } : {}),
      ...(extra.verificationRevision ? { verificationRevision: extra.verificationRevision } : {}),
    };
    const errs = validate(attempt, loadSchema('verification-attempt'), 'VerificationAttempt');
    if (errs.length) throw new Error(`VerificationAttempt 自身非法：${errs.join('；')}`);
    return db.addAttempt(attempt);
  };
  const transition = (reg: ProjectRegistration, status: RegistrationStatus, code: string | null = null): ProjectRegistration => {
    assertTransition(reg.status, status);
    const next: ProjectRegistration = { ...reg, status, updatedAt: clock.nowIso(), registrationRevision: db.nextRevision(reg) };
    if (code) next.failureCode = code;
    else delete next.failureCode;
    if (status === 'verified' || status === 'pending') { delete next.suspensionReason; delete next.failureCount; }
    if (status === 'retrying' || status === 'stale') next.failureCount = (reg.failureCount ?? 0) + 1;
    if (status === 'verified') next.failureCount = 0;
    if (status === 'suspended') next.suspensionReason = code ?? undefined;
    return db.saveRegistration(next, reg.registrationRevision);
  };
  const audit = (event: string, reg: ProjectRegistration | null | undefined, code: string | null = null): AuditEvent => db.audit({
    event, registrationId: reg?.registrationId ?? null, status: reg?.status ?? null,
    errorCode: code, at: clock.nowIso(),
  });

  interface RunVerificationOptions {
    workerId?: string;
    leaseId?: string | null;
    fencingRevision?: number | null;
    taskId?: string | null;
    expectedRevision?: string | null;
    onBarrier?: ((ctx: { phase: string; lease: VerificationLease }) => void) | null;
  }
  interface CommitExtra {
    retryAfterSeconds?: number | null;
    registrationPatch?: Partial<ProjectRegistration>;
    decision?: PublicationDecision | null;
    projection?: PublicProjection | null;
    sync?: CatalogSync;
    verificationRevision?: string;
    failAt?: string | null;
  }

  /** A 纯计算 + B 单一边界原子提交；claim/attempt/transition/commit 全在同一原子边界内 */
  function runVerification(reg: ProjectRegistration, identity: WorkflowIdentity, options: RunVerificationOptions = {}): EngineOutcome {
    return atomic(() => runVerificationInner(reg, identity, options));
  }
  function runVerificationInner(reg: ProjectRegistration, identity: WorkflowIdentity, {
    workerId = 'worker-1', leaseId = null, fencingRevision = null, taskId = null, expectedRevision = null, onBarrier = null,
  }: RunVerificationOptions = {}): EngineOutcome {
    if (isTerminal(reg.status)) return { registration: reg, errorCode: null, terminal: true, lateWriteRejected: true };
    const lease: VerificationLease = leaseId
      ? {
        leaseId, registrationId: reg.registrationId, fencingRevision: fencingRevision ?? 0, workerId, taskId,
        leaseExpiresAt: '', registrationRevision: reg.registrationRevision,
      }
      : db.claimVerification(reg.registrationId, workerId, clock.nowIso(), 60, taskId);
    const startedAt = clock.nowIso();
    const attemptNumber = (reg.failureCount ?? 0) + 1;
    const attemptQueued = addAttempt(reg, 'queued', attemptNumber, { startedAt });
    const verifying = transition(reg, 'verifying');
    const attemptRunning = addAttempt(verifying, 'running', attemptNumber, { startedAt });

    const commit = (status: RegistrationStatus, code: string | null, syncStatus: string, extra: CommitExtra = {}): EngineOutcome => {
      const attemptStatus = status === 'verified' ? 'succeeded'
        : (code && retryPolicy.retryableCodes.has(code) ? 'retryable_failed' : 'permanent_failed');
      const retry = attemptStatus === 'retryable_failed'
        ? computeRetry({ attemptNumber, errorCode: code ?? '', nowIso: startedAt, retryAfterSeconds: extra.retryAfterSeconds, policy: retryPolicy })
        : { retryable: false, nextAttemptAt: null, exhausted: false };
      const finalStatus: RegistrationStatus = retry.exhausted ? 'stale' : status;
      const finalRevision = db.nextRevision(verifying);
      const nextReg: ProjectRegistration = {
        ...verifying, status: finalStatus, updatedAt: clock.nowIso(),
        registrationRevision: finalRevision,
      };
      delete nextReg.failureCode;
      if (code) nextReg.failureCode = code;
      if (finalStatus === 'verified' || finalStatus === 'pending') { delete nextReg.suspensionReason; delete nextReg.failureCount; }
      if (finalStatus === 'retrying' || finalStatus === 'stale') nextReg.failureCount = (verifying.failureCount ?? 0) + 1;
      if (finalStatus === 'verified') nextReg.failureCount = 0;
      if (finalStatus === 'suspended') nextReg.suspensionReason = code ?? undefined;
      if (finalStatus === 'retrying') nextReg.nextVerificationAt = retry.nextAttemptAt ?? undefined;
      else delete nextReg.nextVerificationAt;
      Object.assign(nextReg, extra.registrationPatch ?? {});
      const prevSync = db.getSyncForProject(nextReg.projectId);
      const sync: CatalogSync = extra.sync ?? {
        syncId: prevSync?.syncId ?? idGenerator.next('sync'),
        projectId: nextReg.projectId,
        decisionRevision: `${finalRevision}:${finalStatus}`,
        syncRevision: (prevSync?.syncRevision ?? 0) + 1,
        status: syncStatus,
        attemptCount: (prevSync?.attemptCount ?? 0) + (syncStatus === 'retrying' ? 1 : 0),
        ...(syncStatus === 'retrying' ? { nextAttemptAt: retry.nextAttemptAt ?? undefined } : {}),
        ...(code ? { lastErrorCode: code } : {}),
        lastAttemptAt: clock.nowIso(),
      };
      const finalAttempt: VerificationAttempt = {
        ...attemptRunning, status: attemptStatus, finishedAt: clock.nowIso(),
        ...(code ? { errorCode: code } : {}),
        ...(extra.verificationRevision ? { verificationRevision: extra.verificationRevision } : {}),
        ...(retry.nextAttemptAt ? { nextAttemptAt: retry.nextAttemptAt } : {}),
      };
      const cleanSync = stripUndefined(sync);
      const nextAudit: AuditEvent = {
        instanceId: db.instanceId, correlationId: idGenerator.next('correlation'),
        event: 'verification_completed', registrationId: nextReg.registrationId,
        status: finalStatus, errorCode: code, at: clock.nowIso(),
      };
      db.commitVerification({
        registration: nextReg, sync: cleanSync, attempt: finalAttempt, audit: nextAudit,
        failAt: extra.failAt ?? null,
      }, {
        registrationId: reg.registrationId, workerId: lease.workerId, leaseId: lease.leaseId,
        fencingRevision: lease.fencingRevision, expectedRevision: expectedRevision ?? verifying.registrationRevision, expectedNextRevision: finalRevision,
        attemptId: attemptRunning.attemptId, nowIso: clock.nowIso(),
      });
      if (extra.projection) {
        const bytes = JSON.stringify(canonicalize(extra.projection));
        queuedProjections.set(`${nextReg.projectId}:${cleanSync.decisionRevision}:${cleanSync.syncRevision}`,
          Object.freeze({ projection: deepFreeze(structuredClone(extra.projection)), digest: sha256(bytes), bytes }));
      }
      return { registration: nextReg, sync: cleanSync, decision: extra.decision ?? null, projection: extra.projection ?? null, attempt: attemptQueued, errorCode: code, retryable: retry.retryable };
    };
    try {
      const grant = app.getInstallationForRepository(identity.repository_id);
      const handle = app.createRepositoryScopedToken(grant.installationId, identity.repository_id);
      const facts = repo.getRepository(identity.repository_id, handle);
      const factErrors = validate(facts, loadSchema('repository-facts'), 'RepositoryFacts');
      if (factErrors.length) fail('REPOSITORY_ID_MISMATCH');
      if (facts.installationId !== grant.installationId) fail('APP_PERMISSION_INSUFFICIENT');
      if (grant.accountId !== facts.ownerId) fail('OWNER_ID_MISMATCH');
      if (facts.repositoryId !== identity.repository_id || facts.verifiedRepositoryId !== identity.repository_id
        || facts.verifiedRepositoryId !== facts.repositoryId) fail('REPOSITORY_ID_MISMATCH');
      if (facts.ownerId !== identity.repository_owner_id || facts.verifiedOwnerId !== identity.repository_owner_id
        || facts.verifiedOwnerId !== facts.ownerId) fail('OWNER_ID_MISMATCH');
      if (reg.ownerId !== facts.ownerId) fail('OWNER_ID_MISMATCH');
      const snap = repo.readFileAtCommit(identity.repository_id, identity.sha, FIXED_DECLARATION_PATH, handle);
      const decl = snap.declaration;
      if (!decl || validate(decl, loadSchema('kaiwu-project')).length) fail('PROJECT_DECLARATION_INVALID');
      if (decl.projectId !== reg.projectId) {
        fail(db.findByProject(decl.projectId) ? 'PROJECT_ID_CONFLICT' : 'REPOSITORY_BINDING_CONFLICT');
      }
      if (reg.initialBinding !== false) {
        const declaredName = `${decl.repository.owner}/${decl.repository.name}`;
        if (declaredName.toLowerCase() !== facts.canonicalFullName.toLowerCase()) fail('DECLARATION_REPOSITORY_MISMATCH');
      }
      if (typeof onBarrier === 'function') onBarrier({ phase: 'after_repo_read', lease });
      if (facts.archived) return commit('archived', 'REPOSITORY_ARCHIVED', 'withdrawn');
      const verifiedAt = clock.nowIso();
      const expiresAt = effectiveExpiresAt(verifiedAt, facts.expiresAt);
      const finalRevision = db.nextRevision(verifying);
      const verification = verificationFromFacts(facts, grant, { registrationRevision: finalRevision }, { verifiedAt, expiresAt });
      const patch: Partial<ProjectRegistration> = {
        canonicalFullName: facts.canonicalFullName,
        bindingStatus: 'bound',
        installationId: grant.installationId,
        lastVerificationId: idGenerator.next('verification'),
        lastVerifiedAt: verifiedAt,
        nextVerificationAt: expiresAt,
        declarationCommitSha: identity.sha,
        declarationBlobSha: snap.blobSha,
        publicationOptIn: decl.publication.optIn,
        initialBinding: false,
        createdByIdentity: { iss: identity.iss, repository_id: identity.repository_id, workflow_ref: identity.workflow_ref },
        status: 'verified',
      };
      const decision = evaluatePublication({
        declaration: decl,
        registration: { ...verifying, ...patch, registrationRevision: finalRevision, updatedAt: verifiedAt },
        verification, now: verifiedAt, catalogPolicy,
      });
      const projection = projectPublicProjection(decl, verification, decision);
      const prevSync = db.getSyncForProject(reg.projectId);
      const syncStatus = decision.eligible && projection ? 'queued' : (decl.publication.optIn === false ? (prevSync && PENDING_STATUSES.has(prevSync.status) ? 'withdrawn' : 'not_requested') : 'withdrawn');
      return commit('verified', null, syncStatus, {
        decision, registrationPatch: patch,
        projection: decision.eligible ? projection : null,
        sync: {
          syncId: prevSync?.syncId ?? idGenerator.next('sync'),
          projectId: reg.projectId,
          decisionRevision: `${db.nextRevision(verifying)}:${facts.verificationRevision}`,
          syncRevision: (prevSync?.syncRevision ?? 0) + 1,
          status: syncStatus, attemptCount: 0, lastAttemptAt: clock.nowIso(),
        },
        verificationRevision: facts.verificationRevision,
      });
    } catch (e) {
      const info = errorField(e);
      const code = info.code ?? 'INTERNAL_ERROR';
      if (code === 'APP_INSTALLATION_REQUIRED' || code === 'APP_REPOSITORY_NOT_SELECTED' || code === 'APP_PERMISSION_INSUFFICIENT') {
        return commit('pending', code, 'withdrawn');
      }
      if (code === 'APP_INSTALLATION_REVOKED' || code === 'OWNER_ID_MISMATCH' || code === 'REPOSITORY_ID_MISMATCH') {
        return commit('suspended', code, 'withdrawn');
      }
      if (TRANSIENT.has(code)) return commit('retrying', code, 'withdrawn', { retryAfterSeconds: info.retryAfterSeconds ?? null });
      return commit('rejected', code, 'withdrawn');
    }
  }

  /** 固定顺序：OIDC 身份与交叉绑定 → 请求 schema/digest → 幂等 → 消费 jti → Intent */
  function submitRegistrationIntent({ request, tokenHandle, idempotencyKey, instanceId = db.instanceId }: SubmitRegistrationIntentArgs): EngineOutcome {
    const correlationId = idGenerator.next('correlation');
    const wrap = (fn: () => EngineOutcome): EngineOutcome => {
      try { return atomic(fn); }
      catch (e) {
        const info = errorField(e);
        const code = info.code ?? 'INTERNAL_ERROR';
        return apiError(code, code, Boolean(info.retryable), correlationId);
      }
    };
    return wrap(() => {
      if (instanceId !== db.instanceId) fail('FORBIDDEN');
      if (!idempotencyKey) fail('OIDC_INVALID');
      const claims = oidc.verify(tokenHandle);
      const checked = evaluateWorkflowIdentity(claims, policy, clock.nowEpoch(), new Set());
      if (!checked.ok) throw new CodedError(checked.errorCode);
      const identity = checked.identity;
      const digest = identityDigestOf(identity);
      const reqErrors = validate(request, loadSchema('registration-intent-request'), 'request');
      if (reqErrors.length || request.declarationPath !== FIXED_DECLARATION_PATH) fail('PROJECT_DECLARATION_INVALID');
      const scope = `registration-intents:${identity.repository_id}`;
      const hash = canonicalHash({ request, instanceId });
      const idem = db.getIdempotency(scope, idempotencyKey);
      if (idem) {
        if (idem.hash !== hash || idem.identityDigest !== digest) fail('IDEMPOTENCY_KEY_REUSED');
        const existingIntent = db.getIntent(idem.intentId);
        if (existingIntent && existingIntent.instanceId !== instanceId) fail('FORBIDDEN');
        return idem.response;
      }
      if (!db.consumeJti(identity.jti)) fail('OIDC_TOKEN_REPLAYED');
      const existingReg = db.findByRepository(identity.repository_id);
      if (existingReg && isTerminal(existingReg.status)) {
        return { terminal: true, errorCode: 'REGISTRATION_REVOKED', registration: existingReg };
      }
      let reg = existingReg;
      if (!reg) {
        reg = db.saveRegistration({
          registrationId: idGenerator.next('registration'),
          instanceId,
          bindingStatus: 'unbound',
          projectId: `pending-${identity.repository_id}`,
          provider: 'github',
          repositoryId: identity.repository_id,
          ownerId: identity.repository_owner_id,
          canonicalFullName: identity.repository,
          status: 'pending',
          createdAt: clock.nowIso(),
          updatedAt: clock.nowIso(),
          registrationRevision: 'r1',
          initialBinding: true,
        });
      }
      const intentId = idGenerator.next('intent');
      db.saveIntent({
        intentId, instanceId, registrationId: reg.registrationId,
        repositoryId: identity.repository_id, ownerId: identity.repository_owner_id,
        identity, identityDigest: digest, requestDigest: hash, idempotencyKey,
        status: 'pending', processingRevision: 0, attemptCount: 0, createdAt: clock.nowIso(),
      });
      const response = {
        schemaVersion: 'kaiwu.registration-intent-response/1',
        intentId, registrationId: reg.registrationId, status: 'pending',
        statusUrl: `/api/v1/registration-intents/${intentId}`,
        acceptedAt: clock.nowIso(),
      };
      db.setIdempotency(scope, idempotencyKey, { hash, identityDigest: digest, intentId, response });
      audit('registration_intent_received', reg, null);
      return response;
    });
  }

  /** intentId 驱动处理：终态幂等无副作用，校验身份/登记/实例绑定 */
  function processIntent(args: ProcessIntentArgs): EngineOutcome {
    return atomic(() => processIntentInner(args));
  }
  function processIntentInner({ intentId, instanceId = db.instanceId }: ProcessIntentArgs): EngineOutcome {
    const intent = db.getIntent(intentId);
    if (!intent || intent.instanceId !== instanceId) return apiError('NOT_FOUND', 'NOT_FOUND', false, idGenerator.next('correlation'));
    if (['succeeded', 'rejected', 'cancelled'].includes(intent.status)) {
      return { intent, ...(intent.lastResult ?? {}), idempotentReplay: true };
    }
    if (intent.status === 'processing') return apiError('REQUEST_ALREADY_PROCESSING', 'REQUEST_ALREADY_PROCESSING', true, idGenerator.next('correlation'));
    const reg = db.get(intent.registrationId);
    if (!reg || reg.repositoryId !== intent.repositoryId || reg.ownerId !== intent.ownerId || reg.instanceId !== instanceId) {
      db.saveIntent({ ...intent, status: 'rejected' });
      return apiError('REPOSITORY_BINDING_CONFLICT', 'REPOSITORY_BINDING_CONFLICT', false, idGenerator.next('correlation'));
    }
    if (isTerminal(reg.status)) {
      const result: EngineOutcome = { terminal: true, errorCode: 'REGISTRATION_REVOKED', registration: reg };
      db.saveIntent({ ...intent, status: 'rejected', lastResult: result });
      return result;
    }
    db.saveIntent({ ...intent, status: 'processing', processingRevision: intent.processingRevision + 1, attemptCount: intent.attemptCount + 1 });
    const rejectWith = (code: string): EngineOutcome => {
      const updated = transition(reg, 'rejected', code);
      const attempt = addAttempt(reg, 'permanent_failed', 1, { startedAt: clock.nowIso(), finishedAt: clock.nowIso(), errorCode: code });
      const sync = setSync(updated, 'withdrawn', `${updated.registrationRevision}:${code}`, { lastErrorCode: code });
      audit('declaration_invalid', updated, code);
      const result: EngineOutcome = { registration: updated, sync, attempt, errorCode: code };
      db.saveIntent({ ...intent, status: 'rejected', lastResult: result });
      return result;
    };
    if (reg.bindingStatus !== 'bound') {
      let snap: RepositoryDeclarationSnapshot | undefined;
      try {
        const grant = app.getInstallationForRepository(intent.repositoryId);
        const handle = app.createRepositoryScopedToken(grant.installationId, intent.repositoryId);
        snap = repo.readFileAtCommit(intent.repositoryId, intent.identity.sha, FIXED_DECLARATION_PATH, handle);
      } catch (e) {
        const info = errorField(e);
        if (['APP_INSTALLATION_REQUIRED', 'APP_INSTALLATION_REVOKED', 'APP_REPOSITORY_NOT_SELECTED', 'APP_PERMISSION_INSUFFICIENT'].includes(info.code ?? '')) {
          const result = runVerification(reg, intent.identity);
          db.saveIntent({ ...intent, status: result.errorCode ? 'retrying' : 'succeeded', lastResult: result });
          return result;
        }
        return rejectWith(info.code ?? 'PROJECT_DECLARATION_MISSING');
      }
      if (!snap || validate(snap.declaration, loadSchema('kaiwu-project')).length) return rejectWith('PROJECT_DECLARATION_INVALID');
      const decl = snap.declaration;
      if (reg.projectId !== `pending-${intent.repositoryId}` && reg.projectId !== decl.projectId) {
        db.saveIntent({ ...intent, status: 'rejected' });
        return { errorCode: 'REPOSITORY_BINDING_CONFLICT', registration: reg, intentRejected: true };
      }
      const repoConflict = db.findByRepository(intent.repositoryId);
      if (repoConflict && repoConflict.registrationId !== reg.registrationId && repoConflict.projectId !== decl.projectId) {
        return rejectWith('REPOSITORY_BINDING_CONFLICT');
      }
      const conflict = db.findByProject(decl.projectId);
      if (conflict && conflict.registrationId !== reg.registrationId) return rejectWith('PROJECT_ID_CONFLICT');
      const bound = db.saveRegistration({ ...reg, projectId: decl.projectId, updatedAt: clock.nowIso(), registrationRevision: db.nextRevision(reg) }, reg.registrationRevision);
      const result = runVerification(bound, intent.identity);
      db.saveIntent({ ...intent, status: result.errorCode ? (result.errorCode === 'PROJECT_DECLARATION_INVALID' ? 'rejected' : 'retrying') : 'succeeded', lastResult: result });
      return result;
    }
    const result = runVerification(reg, intent.identity);
    db.saveIntent({ ...intent, status: result.errorCode ? 'retrying' : 'succeeded', lastResult: result });
    return result;
  }

  function getIntent({ intentId, instanceId = db.instanceId, actor }: GetIntentArgs): EngineOutcome {
    const intent = db.getIntent(intentId);
    if (!intent || intent.instanceId !== instanceId) return apiError('NOT_FOUND', 'NOT_FOUND', false, idGenerator.next('correlation'));
    if (!actor || actor.instanceId !== instanceId || actor.role !== 'member') return apiError('FORBIDDEN', 'FORBIDDEN', false, idGenerator.next('correlation'));
    return {
      intentId: intent.intentId, registrationId: intent.registrationId, status: intent.status,
      processingRevision: intent.processingRevision, attemptCount: intent.attemptCount,
      identityDigest: intent.identityDigest, requestDigest: intent.requestDigest,
      createdAt: intent.createdAt, statusUrl: `/api/v1/registration-intents/${intent.intentId}`,
    };
  }
  function assertActor(actor: Actor | null | undefined, instanceId = db.instanceId): void {
    if (!actor || actor.instanceId !== instanceId || actor.role !== 'member') fail('FORBIDDEN');
  }
  function getRegistration({ registrationId, actor }: GetRegistrationArgs): EngineOutcome {
    const reg = db.get(registrationId);
    if (!reg || reg.instanceId !== db.instanceId) return apiError('NOT_FOUND', 'NOT_FOUND', false, idGenerator.next('correlation'));
    if (!actor || actor.instanceId !== db.instanceId || actor.role !== 'member') return apiError('FORBIDDEN', 'FORBIDDEN', false, idGenerator.next('correlation'));
    return { registration: reg, sync: db.getSyncForProject(reg.projectId), attempts: db.listAttempts().filter((a) => a.registrationId === registrationId) };
  }

  function freshIdentity(reg: ProjectRegistration, _grant: GitHubInstallationGrant, latestSha: string): WorkflowIdentity {
    return {
      iss: policy.issuer, aud: policy.audience,
      repository: reg.canonicalFullName, repository_id: reg.repositoryId, repository_owner_id: reg.ownerId,
      ref: 'refs/heads/main', sha: latestSha,
      workflow_ref: `${reg.canonicalFullName}/.github/workflows/register.yml@refs/heads/main`,
      iat: clock.nowEpoch(), nbf: clock.nowEpoch(), exp: clock.nowEpoch() + 300, jti: idGenerator.next('jti'),
      sub: `repo:${reg.canonicalFullName}:ref:refs/heads/main`,
    };
  }
  function reverify({ registrationId, expectedRevision = null, actor, workerId = 'worker-1', onBarrier = null }: ReverifyArgs): EngineOutcome {
    try {
      assertActor(actor);
      const reg = db.get(registrationId);
      if (!reg) throw new CodedError('NOT_FOUND');
      if (expectedRevision && reg.registrationRevision !== expectedRevision) fail('REVISION_CONFLICT');
      if (isTerminal(reg.status)) return { registration: reg, errorCode: null, terminal: true, lateWriteRejected: true };
      const grant = app.getInstallationForRepository(reg.repositoryId);
      const handle = app.createRepositoryScopedToken(grant.installationId, reg.repositoryId);
      const latestSha = repo.getLatestCommitSha(reg.repositoryId, handle);
      return runVerification(reg, freshIdentity(reg, grant, latestSha), { workerId, onBarrier });
    } catch (e) {
      const info = errorField(e);
      const code = info.code ?? 'INTERNAL_ERROR';
      return apiError(code, code, Boolean(info.retryable), idGenerator.next('correlation'));
    }
  }
  function completeVerificationWithLease({
    registrationId, workerId, leaseId, fencingRevision, expectedRevision = null,
  }: CompleteVerificationWithLeaseArgs): CompleteVerificationOutcome {
    const reg = db.get(registrationId);
    if (!reg) return apiError('NOT_FOUND', 'NOT_FOUND', false, idGenerator.next('correlation'));
    try { db.validateLease(registrationId, workerId, leaseId, fencingRevision, clock.nowIso()); }
    catch { return { errorCode: 'REVISION_CONFLICT', error: 'LEASE_FENCED' }; }
    const grant = app.getInstallationForRepository(reg.repositoryId);
    const handle = app.createRepositoryScopedToken(grant.installationId, reg.repositoryId);
    const latestSha = repo.getLatestCommitSha(reg.repositoryId, handle);
    return runVerification(reg, freshIdentity(reg, grant, latestSha), {
      workerId, leaseId, fencingRevision, expectedRevision,
    });
  }

  function withdraw(args: WithdrawArgs): EngineOutcome {
    return atomic(() => withdrawInner(args));
  }
  function withdrawInner({ registrationId, expectedRevision, actor }: WithdrawArgs): EngineOutcome {
    try {
      assertActor(actor);
      const reg = db.get(registrationId);
      if (!reg) throw new CodedError('NOT_FOUND');
      if (expectedRevision && reg.registrationRevision !== expectedRevision) fail('REVISION_CONFLICT');
      if (isTerminal(reg.status)) return { registration: reg, sync: db.getSyncForProject(reg.projectId), terminal: true };
      const updated = transition(reg, 'revoked', null);
      const prev = db.getSyncForProject(updated.projectId);
      for (const op of publishOperations.values()) {
        if (op.projectId === updated.projectId && op.status === 'active') op.status = 'withdrawn';
      }
      const sync = setSync(updated, 'retrying', `${updated.registrationRevision}:withdrawn`,
        { lastAttemptAt: clock.nowIso() });
      const withdrawResult = publisher.withdraw({ projectId: updated.projectId, decisionRevision: prev?.decisionRevision ?? 'none', syncRevision: sync.syncRevision });
      const finalSync = db.saveSync({ ...sync, status: withdrawResult.ok ? 'withdrawn' : 'retrying',
        ...(withdrawResult.ok ? {} : { lastErrorCode: withdrawResult.errorCode }) });
      audit('registration_withdrawn', updated, withdrawResult.ok ? null : withdrawResult.errorCode);
      return { registration: updated, sync: finalSync, withdrawOk: withdrawResult.ok };
    } catch (e) {
      const info = errorField(e);
      const code = info.code ?? 'INTERNAL_ERROR';
      return apiError(code, code, Boolean(info.retryable), idGenerator.next('correlation'));
    }
  }

  /** §3 强制 5 参数 + 发布边界有效期/绑定/投影摘要/最新事实重验检查 */
  function publishCatalogSync(args: PublishCatalogSyncArgs = {}): EngineOutcome {
    return atomic(() => publishCatalogSyncInner(args));
  }
  function publishCatalogSyncInner({ projectId, decisionRevision, syncRevision, projectionDigest, publishOperationId }: PublishCatalogSyncArgs = {}): EngineOutcome {
    const bad = (errorCode = 'INVALID_PUBLISH_COMMAND'): EngineOutcome => ({ errorCode });
    if (!projectId || typeof decisionRevision !== 'string' || typeof syncRevision !== 'number' || !Number.isInteger(syncRevision)
      || typeof projectionDigest !== 'string' || !publishOperationId) return bad();
    const reg = db.findByProject(projectId);
    const sync = db.getSyncForProject(projectId);
    if (!reg || !sync) return bad('STALE_PUBLISH_RESULT');
    if (isTerminal(reg.status) || reg.status !== 'verified' || sync.status !== 'queued') return bad('STALE_PUBLISH_RESULT');
    if (decisionRevision !== sync.decisionRevision || syncRevision !== sync.syncRevision) return bad('STALE_PUBLISH_RESULT');
    const expiresAt = reg.nextVerificationAt ?? reg.lastVerifiedAt;
    if (!expiresAt || Date.parse(clock.nowIso()) >= Date.parse(expiresAt)) return bad('STALE_PUBLISH_RESULT');
    const queued = queuedProjections.get(`${projectId}:${decisionRevision}:${syncRevision}`);
    if (!queued || queued.digest !== projectionDigest) return bad('STALE_PUBLISH_RESULT');
    try {
      const grant = app.getInstallationForRepository(reg.repositoryId);
      const handle = app.createRepositoryScopedToken(grant.installationId, reg.repositoryId);
      const facts = repo.getRepository(reg.repositoryId, handle);
      if (validate(facts, loadSchema('repository-facts'), 'RepositoryFacts').length) return bad('STALE_PUBLISH_RESULT');
      if (facts.repositoryId !== reg.repositoryId || facts.verifiedRepositoryId !== facts.repositoryId
        || facts.ownerId !== reg.ownerId || facts.verifiedOwnerId !== facts.ownerId
        || facts.installationId !== grant.installationId || grant.accountId !== facts.ownerId
        || grant.authorizationStatus !== 'active' || facts.archived !== false
        || facts.visibility !== 'public' || facts.canonicalFullName.toLowerCase() !== reg.canonicalFullName.toLowerCase()
        || facts.verificationRevision !== decisionRevision.split(':')[1]) return bad('STALE_PUBLISH_RESULT');
      const currentDecl = repo.readFileAtCommit(reg.repositoryId, reg.declarationCommitSha ?? '', FIXED_DECLARATION_PATH, handle);
      if (!currentDecl || currentDecl.blobSha !== reg.declarationBlobSha
        || currentDecl.declaration?.publication?.optIn !== true) return bad('STALE_PUBLISH_RESULT');
      const verification = verificationFromFacts(facts, grant, reg, {
        verifiedAt: reg.lastVerifiedAt ?? facts.verifiedAt,
        expiresAt: reg.nextVerificationAt ?? facts.expiresAt,
      });
      const decision = evaluatePublication({
        declaration: currentDecl.declaration, registration: reg,
        verification, now: clock.nowIso(), catalogPolicy,
      });
      if (!decision.eligible) return bad('STALE_PUBLISH_RESULT');
    } catch {
      return bad('STALE_PUBLISH_RESULT');
    }
    const operation: PublishOperation = { projectId, decisionRevision, syncRevision, projectionDigest, publishOperationId, status: 'active' };
    publishOperations.set(publishOperationId, operation);
    const result = publisher.queue({ projectId, decisionRevision, syncRevision, projectionDigest, projection: queued.projection });
    const nextStatus = result.ok ? 'published' : 'retrying';
    operation.status = result.ok ? 'published' : 'retrying';
    const updated = db.saveSync({
      ...sync, status: nextStatus, attemptCount: sync.attemptCount + 1,
      lastAttemptAt: clock.nowIso(),
      ...(result.ok ? { publishedProjectionRevision: result.publishedProjectionRevision } : { lastErrorCode: result.errorCode }),
    });
    audit(result.ok ? 'catalog_publish_succeeded' : 'catalog_publish_failed', reg, result.ok ? null : result.errorCode);
    return { sync: updated, registration: reg, publishOperationId };
  }
  function queuedProjectionFor(projectId: string, decisionRevision: string | undefined, syncRevision: number | undefined): QueuedProjection | null {
    const q = queuedProjections.get(`${projectId}:${decisionRevision}:${syncRevision}`);
    return q ? { projection: structuredClone(q.projection), digest: q.digest } : null;
  }

  function applyEvent(event: SimulatorEvent): EngineOutcome {
    return atomic(() => applyEventInner(event));
  }
  function applyEventInner(event: SimulatorEvent): EngineOutcome {
    const code = event.event;
    const findReg = (): ProjectRegistration | null => {
      if (event.registrationId) return db.get(event.registrationId);
      const repoId = event.repositoryId ?? event.delivery?.repositoryId;
      return repoId === undefined ? null : db.findByRepository(repoId);
    };
    if (code === 'webhook_received' || code === 'webhook_replayed') {
      const reg = findReg();
      if (reg && isTerminal(reg.status)) { audit('webhook_ignored_terminal', reg, null); return { status: 'ignored', terminal: true, registration: reg }; }
      const delivery = event.delivery;
      const dErrors = delivery ? validate(delivery, loadSchema('webhook-delivery'), 'delivery') : ['missing delivery'];
      if (!delivery || dErrors.length || !delivery.signatureValid) {
        if (reg) audit('webhook_rejected', reg, 'SIGNATURE_INVALID');
        return reg
          ? { status: 'rejected', errorCode: 'SIGNATURE_INVALID', registration: reg }
          : { status: 'rejected', errorCode: 'SIGNATURE_INVALID' };
      }
      if (db.hasDelivery(delivery.deliveryId)) {
        if (reg) audit('webhook_duplicate', reg, 'DELIVERY_REPLAYED');
        return reg
          ? { status: 'duplicate', errorCode: 'DELIVERY_REPLAYED', registration: reg }
          : { status: 'duplicate', errorCode: 'DELIVERY_REPLAYED' };
      }
      if (!reg) return { status: 'ignored' };
      const result = reverify({ registrationId: reg.registrationId, actor: { instanceId: db.instanceId, role: 'member' } });
      const deferred = result.error && (result.error.retryable === true
        || result.error.code === 'REQUEST_ALREADY_PROCESSING' || TRANSIENT.has(result.error.code));
      if (deferred && result.error) return { status: 'deferred', errorCode: result.error.code, registration: reg };
      db.addDelivery(delivery.deliveryId);
      audit('webhook_accepted', reg, null);
      return result;
    }
    const reg = findReg();
    if (!reg) return { status: 'ignored', errorCode: 'NOT_FOUND' };
    if (code === 'registration_withdrawn') return withdraw({ registrationId: reg.registrationId, expectedRevision: event.expectedRevision, actor: { instanceId: db.instanceId, role: 'member' } });
    if (code === 'catalog_publish_succeeded' || code === 'catalog_publish_failed') {
      const sync = db.getSyncForProject(reg.projectId);
      const op = event.publishOperationId ? publishOperations.get(event.publishOperationId) : undefined;
      if (!sync || !op || op.projectId !== reg.projectId || op.status !== 'active'
        || isTerminal(reg.status) || reg.status !== 'verified' || sync.status !== 'queued'
        || event.decisionRevision !== sync.decisionRevision || event.syncRevision !== sync.syncRevision
        || event.projectionDigest !== op.projectionDigest) return { errorCode: 'STALE_PUBLISH_RESULT' };
      const ok = code === 'catalog_publish_succeeded';
      op.status = ok ? 'published' : 'retrying';
      const updated = db.saveSync({ ...sync, status: ok ? 'published' : 'retrying', attemptCount: sync.attemptCount + 1, lastAttemptAt: clock.nowIso(), ...(ok ? { publishedProjectionRevision: sync.decisionRevision } : { lastErrorCode: 'PROVIDER_UNAVAILABLE' }) });
      audit(code, reg, ok ? null : 'PROVIDER_UNAVAILABLE');
      return { sync: updated, registration: reg };
    }
    if (isTerminal(reg.status)) return { registration: reg, terminal: true, unchanged: true };
    if (code === 'verified_fact_repository_renamed' || code === 'verified_fact_repository_became_private' || code === 'verified_fact_repository_archived') {
      if (event.verified !== true) return { status: 'ignored', errorCode: 'EVENT_UNSUPPORTED' };
      return reverify({ registrationId: reg.registrationId, actor: { instanceId: db.instanceId, role: 'member' } });
    }
    if (code === 'verified_fact_expired' || code === 'verified_fact_app_revoked' || code === 'verified_fact_owner_transferred') {
      if (event.verified !== true) return { status: 'ignored', errorCode: 'EVENT_UNSUPPORTED' };
      const status: RegistrationStatus = code === 'verified_fact_expired' ? 'stale' : 'suspended';
      const errorCode = code === 'verified_fact_expired' ? 'VERIFICATION_EXPIRED' : (code === 'verified_fact_app_revoked' ? 'APP_INSTALLATION_REVOKED' : 'OWNER_ID_MISMATCH');
      const updated = transition(reg, status, errorCode);
      const sync = setSync(updated, 'withdrawn', `${updated.registrationRevision}:${errorCode}`, { lastErrorCode: errorCode });
      audit(code, updated, errorCode);
      return { registration: updated, sync, errorCode };
    }
    if (code === 'retry_due') {
      if (reg.status !== 'retrying' || Date.parse(clock.nowIso()) < Date.parse(reg.nextVerificationAt ?? '')) return { registration: reg, errorCode: null, skipped: true };
      return reverify({ registrationId: reg.registrationId, actor: { instanceId: db.instanceId, role: 'member' } });
    }
    return { status: 'ignored', errorCode: 'EVENT_UNSUPPORTED' };
  }

  function snapshot(): SimulatorSnapshot {
    return {
      registrations: db.list(), attempts: db.listAttempts(), syncs: db.listSyncs(),
      leases: db.listLeases(), audit: db.listAudit(),
    };
  }
  function replay(events: SimulatorEvent[]): string { for (const ev of events) applyEvent(ev); return JSON.stringify(snapshot()); }

  return {
    submitRegistrationIntent, processIntent, getIntent, applyEvent, getRegistration, reverify,
    completeVerificationWithLease, withdraw, publishCatalogSync, queuedProjectionFor,
    snapshot, replay, store: db,
  };
}
