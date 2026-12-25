// 阶段 2.0 纯领域模拟器（零依赖）：身份/授权/仓库事实/声明/登记/发布决策/目录同步分离。
// 不是生产 API：所有外部行为由显式注入的 fake ports 提供；不得描述为真实 GitHub 验证。
import { loadSchema, validate } from '../../../platform/delivery/I01_build/tools/validate-schemas.mjs';
import { evaluatePublication, loadAuthorityLicense } from '../../public-catalog/publication-policy.mjs';
import { evaluateWorkflowIdentity, DEFAULT_POLICY } from './oidc-policy.mjs';
import { computeRetry, RETRY_POLICY } from './retry-policy.mjs';
import { createMemoryStore } from './store.mjs';

export const FIXED_DECLARATION_PATH = 'kaiwu.project.json';
export const DEFAULT_INSTANCE_ID = 'instance-fixture';
const TRANSIENT = new Set(['PROVIDER_RATE_LIMITED', 'PROVIDER_UNAVAILABLE', 'PROVIDER_TIMEOUT']);

export function apiError(code, message, retryable = false, correlationId = 'corr_sim') {
  return {
    schemaVersion: 'kaiwu.api-error/1',
    error: { code, message, retryable, correlationId },
  };
}
class CodedError extends Error {
  constructor(code, retryable = false) { super(code); this.code = code; this.retryable = retryable; }
}
const fail = (code, retryable = false) => { throw new CodedError(code, retryable); };
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
const canonicalHash = (obj) => JSON.stringify(Object.keys(obj).sort().map((k) => [k, obj[k]]));

export function createRegistrationEngine({ ports, policy = DEFAULT_POLICY, store = null, retryPolicy = RETRY_POLICY } = {}) {
  const { clock, idGenerator, oidc, app, repo, publisher } = ports;
  const db = store ?? createMemoryStore({ instanceId: DEFAULT_INSTANCE_ID, idGenerator });
  const authorityLicense = loadAuthorityLicense();

  const setSync = (reg, status, decisionRevision, extra = {}) => {
    const prev = db.getSyncForProject(reg.projectId);
    const sync = {
      syncId: prev?.syncId ?? idGenerator.next('sync'),
      projectId: reg.projectId,
      decisionRevision,
      status,
      attemptCount: (prev?.attemptCount ?? 0) + (status === 'retrying' ? 1 : 0),
      ...(status === 'retrying' ? { nextAttemptAt: extra.nextAttemptAt } : {}),
      ...(extra.lastAttemptAt ? { lastAttemptAt: extra.lastAttemptAt } : {}),
      ...(extra.lastErrorCode ? { lastErrorCode: extra.lastErrorCode } : {}),
      ...(extra.publishedProjectionRevision ? { publishedProjectionRevision: extra.publishedProjectionRevision } : {}),
    };
    const errs = validate(sync, loadSchema('catalog-sync'), 'CatalogSync');
    if (errs.length) throw new Error(`CatalogSync 自身非法：${errs.join('；')}`);
    return db.saveSync(sync);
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

  /** 一次端到端核验：App 授权 → GitHub facts → 固定路径声明 → 登记/决策/同步 */
  function runVerification(reg, identity, { attemptOverride = null } = {}) {
    const startedAt = clock.nowIso();
    const attemptNumber = (reg.failureCount ?? 0) + 1;
    const complete = (status, code, syncStatus = 'withdrawn', extra = {}) => {
      const attemptStatus = status === 'verified' ? 'succeeded' : (code && retryPolicy.retryableCodes.has(code) ? 'retryable_failed' : 'permanent_failed');
      const retry = attemptStatus === 'retryable_failed' ? computeRetry({ attemptNumber, errorCode: code, nowIso: startedAt, retryAfterSeconds: extra.retryAfterSeconds, policy: retryPolicy }) : { retryable: false, nextAttemptAt: null, exhausted: false };
      const finalStatus = retry.exhausted ? 'stale' : status;
      addAttempt(reg, attemptStatus, attemptNumber, { startedAt, finishedAt: clock.nowIso(), errorCode: code, ...(extra.verificationRevision ? { verificationRevision: extra.verificationRevision } : {}), ...(retry.nextAttemptAt ? { nextAttemptAt: retry.nextAttemptAt } : {}) });
      const updated = transition(reg, finalStatus, finalStatus === 'verified' ? null : code);
      if (finalStatus === 'retrying') updated.nextVerificationAt = retry.nextAttemptAt;
      if (syncStatus) setSync(updated, syncStatus, `${updated.registrationRevision}:${clock.nowIso()}`, { lastAttemptAt: clock.nowIso(), ...(code ? { lastErrorCode: code } : {}) });
      audit(attemptOverride ?? 'verification_completed', updated, code);
      return { registration: updated, sync: db.getSyncForProject(updated.projectId), errorCode: code, retryable: retry.retryable };
    };
    try {
      const grant = app.getInstallationForRepository(identity.repository_id);
      const handle = app.createRepositoryScopedToken(grant.installationId, identity.repository_id);
      const facts = repo.getRepository(identity.repository_id, handle);
      const factErrors = validate(facts, loadSchema('repository-facts'), 'RepositoryFacts');
      if (factErrors.length) fail('REPOSITORY_ID_MISMATCH');
      if (facts.repositoryId !== identity.repository_id || facts.verifiedRepositoryId !== identity.repository_id) fail('REPOSITORY_ID_MISMATCH');
      if (facts.ownerId !== identity.repository_owner_id || facts.verifiedOwnerId !== identity.repository_owner_id) fail('OWNER_ID_MISMATCH');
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
      // 仅在 repositoryId/ownerId 均不变且授权核验成功时更新 canonicalFullName（1.1.1 一致性在保存后成立）
      const updated = {
        ...reg,
        canonicalFullName: facts.canonicalFullName,
        installationId: grant.installationId,
        lastVerificationId: idGenerator.next('verification'),
        lastVerifiedAt: facts.verifiedAt,
        nextVerificationAt: facts.expiresAt,
        declarationCommitSha: identity.sha,
        publicationOptIn: decl.publication.optIn,
        initialBinding: false,
        createdByIdentity: { iss: identity.iss, repository_id: identity.repository_id, workflow_ref: identity.workflow_ref },
        status: 'verified',
        updatedAt: clock.nowIso(),
        registrationRevision: db.nextRevision(reg),
      };
      delete updated.failureCode;
      delete updated.failureCount;
      delete updated.suspensionReason;
      const saved = db.saveRegistration(updated, reg.registrationRevision);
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
      let syncStatus = 'withdrawn';
      if (decision.eligible) syncStatus = 'queued';
      else if (decl.publication.optIn === false) {
        const prev = db.getSyncForProject(saved.projectId);
        syncStatus = prev && ['published', 'queued', 'publishing', 'retrying'].includes(prev.status) ? 'withdrawn' : 'not_requested';
      }
      setSync(saved, syncStatus, `${saved.registrationRevision}:${facts.verificationRevision}`, { lastAttemptAt: clock.nowIso() });
      addAttempt(reg, 'succeeded', attemptNumber, { startedAt, finishedAt: clock.nowIso(), verificationRevision: facts.verificationRevision });
      audit('verification_succeeded', saved, null);
      return { registration: saved, decision, sync: db.getSyncForProject(saved.projectId), errorCode: null, retryable: false };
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
        return idem.response;
      }
      const checked = evaluateWorkflowIdentity(claims, policy, clock.nowEpoch(), db.consumedJtis);
      if (!checked.ok) fail(checked.errorCode);
      const identity = checked.identity;
      db.consumeJti(identity.jti);
      const reqErrors = validate(request, loadSchema('registration-intent-request'), 'request');
      if (reqErrors.length || request.declarationPath !== FIXED_DECLARATION_PATH) fail('PROJECT_DECLARATION_INVALID');
      let reg = db.findByRepository(identity.repository_id);
      const isNew = !reg;
      if (isNew) {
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
      db.saveIntent({ intentId, registrationId: reg.registrationId, status: 'pending', createdAt: clock.nowIso() });
      const response = {
        schemaVersion: 'kaiwu.registration-intent-response/1',
        intentId, registrationId: reg.registrationId, status: 'pending',
        statusUrl: `/api/v1/registration-intents/${intentId}`,
        acceptedAt: clock.nowIso(),
      };
      db.setIdempotency(scope, idempotencyKey, { hash, response });
      audit('registration_intent_received', reg, null);
      return response;
    });
  }

  /** 运行已接受意图的核验管线（模拟器内同步执行，输出完整状态机快照） */
  function processIntent({ tokenHandle, instanceId = db.instanceId }) {
    const claims = oidc.verify(tokenHandle);
    const identity = evaluateWorkflowIdentity(claims, policy, clock.nowEpoch(), new Set()).identity;
    let reg = db.findByRepository(identity.repository_id);
    if (reg && reg.projectId.startsWith('pending-')) {
      const rejectWith = (code) => {
        const updated = transition(reg, 'rejected', code);
        addAttempt(reg, 'permanent_failed', 1, { startedAt: clock.nowIso(), finishedAt: clock.nowIso(), errorCode: code });
        setSync(updated, 'withdrawn', `${updated.registrationRevision}:${code}`, { lastErrorCode: code });
        audit('declaration_invalid', updated, code);
        return { registration: updated, errorCode: code };
      };
      let snap;
      try {
        snap = repo.readFileAtCommit(identity.repository_id, identity.sha, FIXED_DECLARATION_PATH,
          app.createRepositoryScopedToken(identity.repository_id, identity.repository_id));
      } catch (e) {
        return rejectWith(e.code ?? 'PROJECT_DECLARATION_MISSING');
      }
      if (!snap || validate(snap.declaration, loadSchema('kaiwu-project')).length) return rejectWith('PROJECT_DECLARATION_INVALID');
      const decl = snap.declaration;
      const repoConflict = db.findByRepository(identity.repository_id);
      if (repoConflict && repoConflict.registrationId !== reg.registrationId && repoConflict.projectId !== decl.projectId) {
        const updated = transition(reg, 'rejected', 'REPOSITORY_BINDING_CONFLICT');
        addAttempt(reg, 'permanent_failed', 1, { startedAt: clock.nowIso(), finishedAt: clock.nowIso(), errorCode: 'REPOSITORY_BINDING_CONFLICT' });
        return { registration: updated, errorCode: 'REPOSITORY_BINDING_CONFLICT' };
      }
      const conflict = db.findByProject(decl.projectId);
      if (conflict && conflict.registrationId !== reg.registrationId) {
        const conflictCode = conflict.repositoryId === identity.repository_id ? 'REPOSITORY_BINDING_CONFLICT' : 'PROJECT_ID_CONFLICT';
        const updated = transition(reg, 'rejected', conflictCode);
        addAttempt(reg, 'permanent_failed', 1, { startedAt: clock.nowIso(), finishedAt: clock.nowIso(), errorCode: conflictCode });
        return { registration: updated, errorCode: conflictCode };
      }
      reg = db.saveRegistration({ ...reg, projectId: decl.projectId, updatedAt: clock.nowIso(), registrationRevision: db.nextRevision(reg) }, reg.registrationRevision);
    }
    return runVerification(reg, identity);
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

  function reverify({ registrationId, expectedRevision, actor }) {
    try { return reverifyInner({ registrationId, expectedRevision, actor }); }
    catch (e) { return apiError(e.code ?? 'INTERNAL_ERROR', e.code ?? 'INTERNAL_ERROR', Boolean(e.retryable), idGenerator.next('correlation')); }
  }
  function reverifyInner({ registrationId, expectedRevision, actor }) {
    assertActor(actor);
    const reg = db.get(registrationId);
    if (!reg) fail('NOT_FOUND');
    if (expectedRevision && reg.registrationRevision !== expectedRevision) fail('REVISION_CONFLICT');
    if (reg.status === 'revoked') return { registration: reg, errorCode: null, lateWriteRejected: true };
    const identity = {
      iss: policy.issuer, aud: policy.audience,
      repository: reg.canonicalFullName, repository_id: reg.repositoryId, repository_owner_id: reg.ownerId,
      ref: 'refs/heads/main', sha: reg.declarationCommitSha ?? 'f2eaae8f896b83d2291ca59b6b226039eaa7781d',
      workflow_ref: `${reg.canonicalFullName}/.github/workflows/register.yml@refs/heads/main`,
      iat: clock.nowEpoch(), nbf: clock.nowEpoch(), exp: clock.nowEpoch() + 300, jti: idGenerator.next('jti'),
    };
    return runVerification(reg, identity);
  }

  function withdraw({ registrationId, expectedRevision, actor }) {
    try { return withdrawInner({ registrationId, expectedRevision, actor }); }
    catch (e) { return apiError(e.code ?? 'INTERNAL_ERROR', e.code ?? 'INTERNAL_ERROR', Boolean(e.retryable), idGenerator.next('correlation')); }
  }
  function withdrawInner({ registrationId, expectedRevision, actor }) {
    assertActor(actor);
    const reg = db.get(registrationId);
    if (!reg) fail('NOT_FOUND');
    if (expectedRevision && reg.registrationRevision !== expectedRevision) fail('REVISION_CONFLICT');
    const updated = transition(reg, 'revoked', null);
    setSync(updated, 'withdrawn', `${updated.registrationRevision}:withdrawn`, { lastAttemptAt: clock.nowIso() });
    audit('registration_withdrawn', updated, null);
    return { registration: updated, sync: db.getSyncForProject(updated.projectId) };
  }

  function publishCatalogSync({ projectId }) {
    const reg = db.findByProject(projectId);
    const sync = db.getSyncForProject(projectId);
    if (!sync) return { status: 'not_requested' };
    const result = publisher.queue({ projectId, decisionRevision: sync.decisionRevision });
    const nextStatus = result.ok ? 'published' : 'retrying';
    const updated = db.saveSync({ ...sync, status: nextStatus, attemptCount: sync.attemptCount + 1, lastAttemptAt: clock.nowIso(), ...(result.ok ? { publishedProjectionRevision: result.publishedProjectionRevision } : { lastErrorCode: result.errorCode }) });
    audit(result.ok ? 'catalog_publish_succeeded' : 'catalog_publish_failed', reg, result.ok ? null : result.errorCode);
    return { sync: updated, registration: reg };
  }

  /** §9.4 事件序列处理（webhook payload 仅触发重新核验，不直接改变信任事实） */
  function applyEvent(event) {
    const reg = event.registrationId ? db.get(event.registrationId) : db.findByRepository(event.repositoryId);
    const code = event.event;
    if (code === 'webhook_received' || code === 'webhook_replayed') {
      const delivery = event.delivery;
      const dErrors = validate(delivery, loadSchema('webhook-delivery'), 'delivery');
      if (dErrors.length || !delivery.signatureValid) {
        if (reg) audit('webhook_rejected', reg, 'SIGNATURE_INVALID');
        return { status: 'rejected', errorCode: 'SIGNATURE_INVALID', registration: reg };
      }
      if (!db.addDelivery(delivery.deliveryId)) {
        if (reg) audit('webhook_duplicate', reg, 'DELIVERY_REPLAYED');
        return { status: 'duplicate', errorCode: 'DELIVERY_REPLAYED', registration: reg };
      }
      if (reg) audit('webhook_accepted', reg, null);
      // 只触发按 repositoryId 重新核验，不采信 payload 中的任何事实字段
      return reg ? reverify({ registrationId: reg.registrationId, actor: { instanceId: db.instanceId, role: 'member' } }) : { status: 'ignored' };
    }
    if (!reg) return { status: 'ignored', errorCode: 'NOT_FOUND' };
    if (code === 'registration_withdrawn') return withdraw({ registrationId: reg.registrationId, expectedRevision: event.expectedRevision, actor: { instanceId: db.instanceId, role: 'member' } });
    if (code === 'verification_expired' || code === 'app_installation_revoked' || code === 'repository_transferred') {
      const status = code === 'verification_expired' ? 'stale' : 'suspended';
      const errorCode = code === 'verification_expired' ? 'VERIFICATION_EXPIRED' : (code === 'app_installation_revoked' ? 'APP_INSTALLATION_REVOKED' : 'OWNER_ID_MISMATCH');
      const updated = transition(reg, status, errorCode);
      setSync(updated, 'withdrawn', `${updated.registrationRevision}:${errorCode}`, { lastErrorCode: errorCode });
      audit(code, updated, errorCode);
      return { registration: updated, errorCode };
    }
    if (code === 'catalog_publish_succeeded' || code === 'catalog_publish_failed') {
      const sync = db.getSyncForProject(reg.projectId);
      if (!sync) return { status: 'not_requested' };
      const ok = code === 'catalog_publish_succeeded';
      const updated = db.saveSync({ ...sync, status: ok ? 'published' : 'retrying', attemptCount: sync.attemptCount + 1, lastAttemptAt: clock.nowIso(), ...(ok ? { publishedProjectionRevision: sync.decisionRevision } : { lastErrorCode: 'PROVIDER_UNAVAILABLE' }) });
      audit(code, reg, ok ? null : 'PROVIDER_UNAVAILABLE');
      return { sync: updated, registration: reg };
    }
    if (code === 'retry_due') {
      if (reg.status !== 'retrying' || Date.parse(clock.nowIso()) < Date.parse(reg.nextVerificationAt ?? '')) return { registration: reg, errorCode: null, skipped: true };
      return reverify({ registrationId: reg.registrationId, actor: { instanceId: db.instanceId, role: 'member' } });
    }
    if (['repository_renamed', 'repository_became_private', 'repository_archived', 'repository_facts_returned', 'declaration_loaded', 'app_installation_missing', 'app_repository_not_selected'].includes(code)) {
      return reverify({ registrationId: reg.registrationId, actor: { instanceId: db.instanceId, role: 'member' } });
    }
    return { status: 'ignored', errorCode: 'EVENT_UNSUPPORTED' };
  }

  function snapshot() {
    return {
      registrations: db.list(),
      attempts: db.listAttempts(),
      syncs: db.listSyncs(),
      audit: db.listAudit(),
    };
  }

  function replay(events) {
    for (const ev of events) applyEvent(ev);
    return JSON.stringify(snapshot());
  }

  return {
    submitRegistrationIntent, processIntent, applyEvent, getRegistration, reverify, withdraw,
    publishCatalogSync, snapshot, replay, store: db,
  };
}
