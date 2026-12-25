// 阶段 2.0 / 2.0.1 纯领域模拟器（零依赖）：身份/授权/仓库事实/声明/登记/发布决策/目录同步分离。
// 不是生产 API：所有外部行为由显式注入的 fake ports 提供；不得描述为真实 GitHub 验证。
import { loadSchema, validate } from '../../../platform/delivery/I01_build/tools/validate-schemas.mjs';
import { evaluatePublication, loadAuthorityLicense, projectPublicProjection } from '../../public-catalog/publication-policy.mjs';
import { evaluateWorkflowIdentity, DEFAULT_POLICY } from './oidc-policy.mjs';
import { computeRetry, RETRY_POLICY } from './retry-policy.mjs';
import { createMemoryStore, canonicalize } from './store.mjs';
import { assertTransition, isTerminal } from './transition-policy.mjs';

export const FIXED_DECLARATION_PATH = 'kaiwu.project.json';
export const DEFAULT_INSTANCE_ID = 'instance-fixture';
const TRANSIENT = new Set(['PROVIDER_RATE_LIMITED', 'PROVIDER_UNAVAILABLE', 'PROVIDER_TIMEOUT']);
const PENDING_STATUSES = new Set(['published', 'queued', 'publishing', 'retrying']);

export function apiError(code, message = code, retryable = false, correlationId = 'corr_sim') {
  return { schemaVersion: 'kaiwu.api-error/1', error: { code, message, retryable, correlationId } };
}
class CodedError extends Error {
  constructor(code, retryable = false) { super(code); this.code = code; this.retryable = retryable; }
}
const fail = (code, retryable = false) => { throw new CodedError(code, retryable); };
const canonicalHash = (obj) => JSON.stringify(canonicalize(obj));

export function createRegistrationEngine({ ports, policy = DEFAULT_POLICY, store = null, retryPolicy = RETRY_POLICY } = {}) {
  const { clock, idGenerator, oidc, app, repo, publisher } = ports;
  const db = store ?? createMemoryStore({ instanceId: DEFAULT_INSTANCE_ID, idGenerator });
  const authorityLicense = loadAuthorityLicense();
  const queuedProjections = new Map(); // `${projectId}:${decisionRevision}:${syncRevision}` -> allowlist projection

  const setSync = (reg, status, decisionRevision, extra = {}) => {
    const prev = db.getSyncForProject(reg.projectId);
    const sync = {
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
    const errs = validate(sync, loadSchema('catalog-sync'), 'CatalogSync');
    if (errs.length) throw new Error(`CatalogSync 自身非法：${errs.join('；')}`);
    db.saveSync(sync);
    if (extra.projection) queuedProjections.set(`${sync.projectId}:${sync.decisionRevision}:${sync.syncRevision}`, extra.projection);
    return sync;
  };
  const addAttempt = (reg, status, attemptNumber, extra = {}) => {
    const attempt = {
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
  const transition = (reg, status, code = null) => {
    assertTransition(reg.status, status);
    const next = { ...reg, status, updatedAt: clock.nowIso(), registrationRevision: db.nextRevision(reg) };
    if (code) next.failureCode = code;
    else delete next.failureCode;
    if (status === 'verified' || status === 'pending') { delete next.suspensionReason; delete next.failureCount; }
    if (status === 'retrying' || status === 'stale') next.failureCount = (reg.failureCount ?? 0) + 1;
    if (status === 'verified') next.failureCount = 0;
    if (status === 'suspended') next.suspensionReason = code;
    return db.saveRegistration(next, reg.registrationRevision);
  };
  const audit = (event, reg, code = null) => db.audit({
    event, registrationId: reg?.registrationId ?? null, status: reg?.status ?? null,
    errorCode: code, at: clock.nowIso(),
  });

  /** 端到端核验：lease → App grant → scoped handle → facts → 固定路径声明 → 决策 → CatalogSync */
  function runVerification(reg, identity, { workerId = 'worker-1', leaseId = null, fencingRevision = null } = {}) {
    if (isTerminal(reg.status)) return { registration: reg, errorCode: null, lateWriteRejected: true };
    const lease = leaseId
      ? { leaseId, fencingRevision, workerId }
      : db.claimVerification(reg.registrationId, workerId, clock.nowIso(), 60);
    const startedAt = clock.nowIso();
    const attemptNumber = (reg.failureCount ?? 0) + 1;
    const attempt = addAttempt(reg, 'queued', attemptNumber, { startedAt });
    const verifying = transition(reg, 'verifying');
    addAttempt(verifying, 'running', attemptNumber, { startedAt });

    const complete = (status, code, syncStatus = 'withdrawn', extra = {}) => {
      db.validateLease(reg.registrationId, workerId, lease.leaseId, lease.fencingRevision, clock.nowIso());
      const attemptStatus = status === 'verified' ? 'succeeded' : (code && retryPolicy.retryableCodes.has(code) ? 'retryable_failed' : 'permanent_failed');
      const retry = attemptStatus === 'retryable_failed' ? computeRetry({ attemptNumber, errorCode: code, nowIso: startedAt, retryAfterSeconds: extra.retryAfterSeconds, policy: retryPolicy }) : { retryable: false, nextAttemptAt: null, exhausted: false };
      const finalStatus = retry.exhausted ? 'stale' : status;
      addAttempt(verifying, attemptStatus, attemptNumber, {
        startedAt, finishedAt: clock.nowIso(), errorCode: code,
        ...(extra.verificationRevision ? { verificationRevision: extra.verificationRevision } : {}),
        ...(retry.nextAttemptAt ? { nextAttemptAt: retry.nextAttemptAt } : {}),
      });
      const updated = transition(verifying, finalStatus, finalStatus === 'verified' ? null : code);
      if (finalStatus === 'retrying') updated.nextVerificationAt = retry.nextAttemptAt;
      const sync = setSync(updated, syncStatus, `${updated.registrationRevision}:${finalStatus}`, {
        lastAttemptAt: clock.nowIso(), ...(code ? { lastErrorCode: code } : {}),
      });
      audit('verification_completed', updated, code);
      return { registration: updated, sync, attempt, errorCode: code, retryable: retry.retryable };
    };
    try {
      // 1. App 授权必须先于任何仓库内容读取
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
      if (facts.archived) return complete('archived', 'REPOSITORY_ARCHIVED', 'withdrawn');
      const updated = {
        ...verifying,
        canonicalFullName: facts.canonicalFullName,
        installationId: grant.installationId,
        lastVerificationId: idGenerator.next('verification'),
        lastVerifiedAt: facts.verifiedAt,
        nextVerificationAt: facts.expiresAt,
        declarationCommitSha: identity.sha,
        declarationBlobSha: snap.blobSha,
        publicationOptIn: decl.publication.optIn,
        initialBinding: false,
        createdByIdentity: { iss: identity.iss, repository_id: identity.repository_id, workflow_ref: identity.workflow_ref },
        status: 'verified',
        updatedAt: clock.nowIso(),
        registrationRevision: db.nextRevision(verifying),
      };
      delete updated.failureCode;
      delete updated.failureCount;
      delete updated.suspensionReason;
      const saved = db.saveRegistration(updated, verifying.registrationRevision);
      const verification = {
        provider: 'github', repositoryId: facts.repositoryId, ownerId: facts.ownerId,
        canonicalFullName: facts.canonicalFullName, visibility: facts.visibility,
        defaultBranch: facts.defaultBranch, archived: facts.archived,
        installationAuthorizationStatus: grant.authorizationStatus,
        verifiedAt: facts.verifiedAt, expiresAt: facts.expiresAt,
        verificationRevision: facts.verificationRevision,
        ...(facts.licenseSpdx ? { licenseSpdx: facts.licenseSpdx } : {}),
      };
      const decision = evaluatePublication({ declaration: decl, registration: saved, verification, now: clock.nowIso(), allowedLicense: authorityLicense });
      const projection = projectPublicProjection(decl, verification, decision);
      let syncStatus = 'withdrawn';
      if (decision.eligible && projection) syncStatus = 'queued';
      else if (decl.publication.optIn === false) {
        const prev = db.getSyncForProject(saved.projectId);
        syncStatus = prev && PENDING_STATUSES.has(prev.status) ? 'withdrawn' : 'not_requested';
      }
      const sync = setSync(saved, syncStatus, `${saved.registrationRevision}:${facts.verificationRevision}`, {
        lastAttemptAt: clock.nowIso(),
        ...(projection ? { projection } : {}),
      });
      addAttempt(verifying, 'succeeded', attemptNumber, { startedAt, finishedAt: clock.nowIso(), verificationRevision: facts.verificationRevision });
      audit('verification_succeeded', saved, null);
      return { registration: saved, decision, projection, sync, errorCode: null, retryable: false };
    } catch (e) {
      const code = e.code ?? 'INTERNAL_ERROR';
      if (code === 'APP_INSTALLATION_REQUIRED' || code === 'APP_REPOSITORY_NOT_SELECTED' || code === 'APP_PERMISSION_INSUFFICIENT') {
        return complete('pending', code, 'withdrawn');
      }
      if (code === 'APP_INSTALLATION_REVOKED' || code === 'OWNER_ID_MISMATCH' || code === 'REPOSITORY_ID_MISMATCH') {
        return complete('suspended', code, 'withdrawn');
      }
      if (TRANSIENT.has(code)) return complete('retrying', code, 'withdrawn', { retryAfterSeconds: e.retryAfterSeconds });
      return complete('rejected', code, 'withdrawn');
    }
  }

  function submitRegistrationIntent({ request, tokenHandle, idempotencyKey, instanceId = db.instanceId }) {
    const correlationId = idGenerator.next('correlation');
    const wrap = (fn) => { try { return fn(); } catch (e) { return apiError(e.code ?? 'INTERNAL_ERROR', e.code ?? 'INTERNAL_ERROR', Boolean(e.retryable), correlationId); } };
    return wrap(() => {
      if (instanceId !== db.instanceId) fail('FORBIDDEN');
      if (!idempotencyKey) fail('OIDC_INVALID');
      const claims = oidc.verify(tokenHandle);
      const scope = `registration-intents:${claims.repository_id}`;
      const hash = canonicalHash({ request, instanceId });
      const idem = db.getIdempotency(scope, idempotencyKey);
      if (idem) {
        if (idem.hash !== hash) fail('IDEMPOTENCY_KEY_REUSED');
        const existingIntent = db.getIntent(idem.intentId);
        if (existingIntent && existingIntent.instanceId !== instanceId) fail('FORBIDDEN');
        return idem.response;
      }
      const checked = evaluateWorkflowIdentity(claims, policy, clock.nowEpoch(), db.consumedJtis);
      if (!checked.ok) fail(checked.errorCode);
      const identity = checked.identity;
      db.consumeJti(identity.jti);
      const reqErrors = validate(request, loadSchema('registration-intent-request'), 'request');
      if (reqErrors.length || request.declarationPath !== FIXED_DECLARATION_PATH) fail('PROJECT_DECLARATION_INVALID');

      let reg = db.findByRepository(identity.repository_id);
      if (!reg) {
        reg = db.saveRegistration({
          registrationId: idGenerator.next('registration'),
          instanceId,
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
        repositoryId: identity.repository_id, identity,
        status: 'pending', processingRevision: 0, createdAt: clock.nowIso(),
      });
      const response = {
        schemaVersion: 'kaiwu.registration-intent-response/1',
        intentId, registrationId: reg.registrationId, status: 'pending',
        statusUrl: `/api/v1/registration-intents/${intentId}`,
        acceptedAt: clock.nowIso(),
      };
      db.setIdempotency(scope, idempotencyKey, { hash, intentId, response });
      audit('registration_intent_received', reg, null);
      return response;
    });
  }

  /** intentId 驱动处理：只使用该 intent 绑定的身份/登记，不接受调用者替换 token */
  function processIntent({ intentId, instanceId = db.instanceId }) {
    const intent = db.getIntent(intentId);
    if (!intent || intent.instanceId !== instanceId) return apiError('NOT_FOUND', 'NOT_FOUND', false, idGenerator.next('correlation'));
    if (intent.status === 'succeeded' || intent.status === 'cancelled') return { intent, ...(intent.lastResult ?? {}), idempotentReplay: true };
    if (intent.status === 'processing') return apiError('REQUEST_ALREADY_PROCESSING', 'REQUEST_ALREADY_PROCESSING', true, idGenerator.next('correlation'));
    const reg = db.get(intent.registrationId);
    if (!reg || reg.repositoryId !== intent.repositoryId || reg.instanceId !== instanceId) {
      db.saveIntent({ ...intent, status: 'rejected' });
      return apiError('REPOSITORY_BINDING_CONFLICT', 'REPOSITORY_BINDING_CONFLICT', false, idGenerator.next('correlation'));
    }
    db.saveIntent({ ...intent, status: 'processing', processingRevision: intent.processingRevision + 1 });
    const rejectWith = (code) => {
      const updated = transition(reg, 'rejected', code);
      const attempt = addAttempt(reg, 'permanent_failed', 1, { startedAt: clock.nowIso(), finishedAt: clock.nowIso(), errorCode: code });
      const sync = setSync(updated, 'withdrawn', `${updated.registrationRevision}:${code}`, { lastErrorCode: code });
      audit('declaration_invalid', updated, code);
      const result = { registration: updated, sync, attempt, errorCode: code };
      db.saveIntent({ ...intent, status: 'rejected', lastResult: result });
      return result;
    };
    if (reg.projectId.startsWith('pending-')) {
      // App 授权先于任何仓库内容读取
      let snap;
      try {
        const grant = app.getInstallationForRepository(intent.repositoryId);
        const handle = app.createRepositoryScopedToken(grant.installationId, intent.repositoryId);
        snap = repo.readFileAtCommit(intent.repositoryId, intent.identity.sha, FIXED_DECLARATION_PATH, handle);
      } catch (e) {
        if (['APP_INSTALLATION_REQUIRED', 'APP_INSTALLATION_REVOKED', 'APP_REPOSITORY_NOT_SELECTED', 'APP_PERMISSION_INSUFFICIENT'].includes(e.code)) {
          return runVerification(reg, intent.identity);
        }
        return rejectWith(e.code ?? 'PROJECT_DECLARATION_MISSING');
      }
      if (!snap || validate(snap.declaration, loadSchema('kaiwu-project')).length) return rejectWith('PROJECT_DECLARATION_INVALID');
      const decl = snap.declaration;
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

  function getIntent({ intentId, instanceId = db.instanceId, actor }) {
    const intent = db.getIntent(intentId);
    if (!intent || intent.instanceId !== instanceId) return apiError('NOT_FOUND', 'NOT_FOUND', false, idGenerator.next('correlation'));
    if (!actor || actor.instanceId !== instanceId || actor.role !== 'member') return apiError('FORBIDDEN', 'FORBIDDEN', false, idGenerator.next('correlation'));
    return {
      intentId: intent.intentId, registrationId: intent.registrationId, status: intent.status,
      processingRevision: intent.processingRevision, createdAt: intent.createdAt,
      statusUrl: `/api/v1/registration-intents/${intent.intentId}`,
    };
  }

  function assertActor(actor, instanceId = db.instanceId) {
    if (!actor || actor.instanceId !== instanceId || actor.role !== 'member') fail('FORBIDDEN');
  }

  function getRegistration({ registrationId, actor }) {
    const reg = db.get(registrationId);
    if (!reg || reg.instanceId !== db.instanceId) return apiError('NOT_FOUND', 'NOT_FOUND', false, idGenerator.next('correlation'));
    if (!actor || actor.instanceId !== db.instanceId || actor.role !== 'member') return apiError('FORBIDDEN', 'FORBIDDEN', false, idGenerator.next('correlation'));
    return { registration: reg, sync: db.getSyncForProject(reg.projectId), attempts: db.listAttempts().filter((a) => a.registrationId === registrationId) };
  }

  function reverify({ registrationId, expectedRevision, actor, workerId = 'worker-1' }) {
    try {
      assertActor(actor);
      const reg = db.get(registrationId);
      if (!reg) fail('NOT_FOUND');
      if (expectedRevision && reg.registrationRevision !== expectedRevision) fail('REVISION_CONFLICT');
      if (isTerminal(reg.status)) return { registration: reg, errorCode: null, lateWriteRejected: true };
      // 先经 App grant + 仓库范围 handle 获取 default branch 最新 commit SHA，不复用旧 SHA
      const grant = app.getInstallationForRepository(reg.repositoryId);
      const handle = app.createRepositoryScopedToken(grant.installationId, reg.repositoryId);
      const latestSha = repo.getLatestCommitSha(reg.repositoryId, handle);
      const identity = {
        iss: policy.issuer, aud: policy.audience,
        repository: reg.canonicalFullName, repository_id: reg.repositoryId, repository_owner_id: reg.ownerId,
        ref: 'refs/heads/main', sha: latestSha,
        workflow_ref: `${reg.canonicalFullName}/.github/workflows/register.yml@refs/heads/main`,
        iat: clock.nowEpoch(), nbf: clock.nowEpoch(), exp: clock.nowEpoch() + 300, jti: idGenerator.next('jti'),
      };
      return runVerification(reg, identity, { workerId });
    } catch (e) {
      return apiError(e.code ?? 'INTERNAL_ERROR', e.code ?? 'INTERNAL_ERROR', Boolean(e.retryable), idGenerator.next('correlation'));
    }
  }

  /** F14/F15：显式两 worker 竞争与迟到回写入口 */
  function completeVerificationWithLease({ registrationId, workerId, leaseId, fencingRevision }) {
    const reg = db.get(registrationId);
    if (!reg) return apiError('NOT_FOUND', 'NOT_FOUND', false, idGenerator.next('correlation'));
    try {
      db.validateLease(registrationId, workerId, leaseId, fencingRevision, clock.nowIso());
    } catch {
      return { errorCode: 'REVISION_CONFLICT' };
    }
    const grant = app.getInstallationForRepository(reg.repositoryId);
    const handle = app.createRepositoryScopedToken(grant.installationId, reg.repositoryId);
    const latestSha = repo.getLatestCommitSha(reg.repositoryId, handle);
    const identity = {
      iss: policy.issuer, aud: policy.audience, repository: reg.canonicalFullName,
      repository_id: reg.repositoryId, repository_owner_id: reg.ownerId, ref: 'refs/heads/main',
      sha: latestSha, workflow_ref: `${reg.canonicalFullName}/.github/workflows/register.yml@refs/heads/main`,
      iat: clock.nowEpoch(), nbf: clock.nowEpoch(), exp: clock.nowEpoch() + 300, jti: idGenerator.next('jti'),
    };
    return runVerification(reg, identity, { workerId, leaseId, fencingRevision });
  }

  function withdraw({ registrationId, expectedRevision, actor }) {
    try {
      assertActor(actor);
      const reg = db.get(registrationId);
      if (!reg) fail('NOT_FOUND');
      if (expectedRevision && reg.registrationRevision !== expectedRevision) fail('REVISION_CONFLICT');
      const updated = transition(reg, 'revoked', null);
      const prev = db.getSyncForProject(updated.projectId);
      const sync = setSync(updated, 'withdrawn', `${updated.registrationRevision}:withdrawn`, { lastAttemptAt: clock.nowIso() });
      publisher.withdraw({ projectId: updated.projectId, decisionRevision: prev?.decisionRevision ?? 'none', syncRevision: sync.syncRevision });
      audit('registration_withdrawn', updated, null);
      return { registration: updated, sync };
    } catch (e) {
      return apiError(e.code ?? 'INTERNAL_ERROR', e.code ?? 'INTERNAL_ERROR', Boolean(e.retryable), idGenerator.next('correlation'));
    }
  }

  /** 原子 fencing 检查后发布 allowlist 投影；任何撤销/过期/不匹配都 fail closed */
  function publishCatalogSync({ projectId, decisionRevision, syncRevision, projection }) {
    const reg = db.findByProject(projectId);
    const sync = db.getSyncForProject(projectId);
    if (!reg || !sync) return { errorCode: 'STALE_PUBLISH_RESULT' };
    if (isTerminal(reg.status) || reg.status !== 'verified' || sync.status !== 'queued') return { errorCode: 'STALE_PUBLISH_RESULT' };
    if (decisionRevision && decisionRevision !== sync.decisionRevision) return { errorCode: 'STALE_PUBLISH_RESULT' };
    if (syncRevision && syncRevision !== sync.syncRevision) return { errorCode: 'STALE_PUBLISH_RESULT' };
    const expected = queuedProjections.get(`${projectId}:${sync.decisionRevision}:${sync.syncRevision}`);
    const actual = projection ?? expected;
    if (!actual || JSON.stringify(actual) !== JSON.stringify(expected)) return { errorCode: 'STALE_PUBLISH_RESULT' };
    const result = publisher.queue({ projectId, decisionRevision: sync.decisionRevision, syncRevision: sync.syncRevision, projection: actual });
    const nextStatus = result.ok ? 'published' : 'retrying';
    const updated = db.saveSync({ ...sync, status: nextStatus, attemptCount: sync.attemptCount + 1, lastAttemptAt: clock.nowIso(), ...(result.ok ? { publishedProjectionRevision: result.publishedProjectionRevision } : { lastErrorCode: result.errorCode }) });
    audit(result.ok ? 'catalog_publish_succeeded' : 'catalog_publish_failed', reg, result.ok ? null : result.errorCode);
    return { sync: updated, registration: reg };
  }

  /** §9.4 事件序列处理：外部 webhook 只触发核验；内部事实事件需显式 verified=true */
  function applyEvent(event) {
    const code = event.event;
    if (code === 'webhook_received' || code === 'webhook_replayed') {
      const reg = event.registrationId ? db.get(event.registrationId) : db.findByRepository(event.delivery?.repositoryId);
      if (reg && isTerminal(reg.status)) { audit('webhook_ignored_terminal', reg, null); return { status: 'ignored', terminal: true, registration: reg }; }
      const delivery = event.delivery;
      const dErrors = delivery ? validate(delivery, loadSchema('webhook-delivery'), 'delivery') : ['missing delivery'];
      if (dErrors.length || !delivery.signatureValid) {
        if (reg) audit('webhook_rejected', reg, 'SIGNATURE_INVALID');
        return { status: 'rejected', errorCode: 'SIGNATURE_INVALID', registration: reg };
      }
      if (!db.addDelivery(delivery.deliveryId)) {
        if (reg) audit('webhook_duplicate', reg, 'DELIVERY_REPLAYED');
        return { status: 'duplicate', errorCode: 'DELIVERY_REPLAYED', registration: reg };
      }
      if (reg) audit('webhook_accepted', reg, null);
      return reg ? reverify({ registrationId: reg.registrationId, actor: { instanceId: db.instanceId, role: 'member' } }) : { status: 'ignored' };
    }
    const reg = event.registrationId ? db.get(event.registrationId) : db.findByRepository(event.repositoryId);
    if (!reg) return { status: 'ignored', errorCode: 'NOT_FOUND' };
    if (code === 'registration_withdrawn') return withdraw({ registrationId: reg.registrationId, expectedRevision: event.expectedRevision, actor: { instanceId: db.instanceId, role: 'member' } });
    if (code === 'catalog_publish_succeeded' || code === 'catalog_publish_failed') {
      const sync = db.getSyncForProject(reg.projectId);
      if (!sync || isTerminal(reg.status) || reg.status !== 'verified' || sync.status !== 'queued') return { errorCode: 'STALE_PUBLISH_RESULT' };
      if ((event.decisionRevision && event.decisionRevision !== sync.decisionRevision) || (event.syncRevision && event.syncRevision !== sync.syncRevision)) {
        return { errorCode: 'STALE_PUBLISH_RESULT' };
      }
      const ok = code === 'catalog_publish_succeeded';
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
      const status = code === 'verified_fact_expired' ? 'stale' : 'suspended';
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

  function snapshot() {
    return {
      registrations: db.list(),
      attempts: db.listAttempts(),
      syncs: db.listSyncs(),
      leases: db.listLeases(),
      audit: db.listAudit(),
    };
  }
  function replay(events) {
    for (const ev of events) applyEvent(ev);
    return JSON.stringify(snapshot());
  }

  return {
    submitRegistrationIntent, processIntent, getIntent, applyEvent, getRegistration, reverify,
    completeVerificationWithLease, withdraw, publishCatalogSync, snapshot, replay, store: db,
  };
}
