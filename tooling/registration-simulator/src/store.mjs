// 测试内存 Store：实例隔离、唯一约束、幂等、Attempt、CatalogSync 与脱敏审计事件。
import { loadSchema, validate } from '../../../platform/delivery/I01_build/tools/validate-schemas.mjs';

const AUDIT_SECRET = /ghp_|github_pat_|BEGIN [A-Z ]*PRIVATE KEY|eyJ[A-Za-z0-9_-]{10,}|RTH_API_KEY\s*=/;
const FIXED_REVISIONS = (n) => `r${n}`;
const isoFromMs = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

/** 递归稳定排序对象键：嵌套 JSON 键序不同但语义相同 → 相同 canonical hash */
export function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.keys(value).sort().reduce((acc, k) => { acc[k] = canonicalize(value[k]); return acc; }, {});
  }
  return value;
}

export function createMemoryStore({ instanceId = 'instance-fixture', idGenerator } = {}) {
  const registrations = new Map();
  const intents = new Map();
  const idempotency = new Map();
  const attempts = new Map();
  const syncs = new Map();
  const auditEvents = [];
  const consumedJtis = new Set();
  const deliveries = new Set();
  const leases = new Map(); // registrationId -> { leaseId, workerId, fencingRevision, leaseExpiresAt }

  const assertNoSecret = (obj) => {
    const text = JSON.stringify(obj);
    if (AUDIT_SECRET.test(text)) throw new Error('AUDIT_SECRET_LEAK');
  };

  return {
    instanceId,
    consumedJtis,
    get(registrationId) { return registrations.get(registrationId) ?? null; },
    list() { return [...registrations.values()].sort((a, b) => a.registrationId.localeCompare(b.registrationId)); },
    findByProject(projectId) { return [...registrations.values()].find((r) => r.projectId === projectId) ?? null; },
    findByRepository(repositoryId) { return [...registrations.values()].find((r) => r.repositoryId === repositoryId) ?? null; },
    saveRegistration(reg, expectedRevision = null) {
      const errs = validate(reg, loadSchema('project-registration'), 'registration');
      if (errs.length) throw new Error(`REGISTRATION_INVALID: ${errs.join('；')}`);
      if (reg.instanceId !== instanceId) throw new Error('CROSS_INSTANCE_FORBIDDEN');
      const existing = registrations.get(reg.registrationId);
      if (existing && expectedRevision !== null && existing.registrationRevision !== expectedRevision) {
        throw new Error('REVISION_CONFLICT');
      }
      for (const other of registrations.values()) {
        if (other.registrationId === reg.registrationId) continue;
        if (other.projectId === reg.projectId) throw new Error('PROJECT_ID_CONFLICT');
        if (other.repositoryId === reg.repositoryId) throw new Error('REPOSITORY_BINDING_CONFLICT');
      }
      registrations.set(reg.registrationId, reg);
      return reg;
    },
    nextRevision(reg) { return FIXED_REVISIONS(Number(reg.registrationRevision.replace(/^r/, '')) + 1); },
    saveIntent(intent) { intents.set(intent.intentId, intent); return intent; },
    getIntent(intentId) { return intents.get(intentId) ?? null; },
    getIdempotency(scope, key) { return idempotency.get(`${instanceId}:${scope}:${key}`) ?? null; },
    setIdempotency(scope, key, record) { idempotency.set(`${instanceId}:${scope}:${key}`, record); },
    consumeJti(jti) {
      if (consumedJtis.has(jti)) return false;
      consumedJtis.add(jti);
      return true;
    },
    addAttempt(attempt) { attempts.set(attempt.attemptId, attempt); return attempt; },
    listAttempts() { return [...attempts.values()].sort((a, b) => a.attemptId.localeCompare(b.attemptId)); },
    saveSync(sync) { syncs.set(sync.syncId, sync); return sync; },
    getSyncForProject(projectId) { return [...syncs.values()].find((s) => s.projectId === projectId) ?? null; },
    listSyncs() { return [...syncs.values()].sort((a, b) => a.syncId.localeCompare(b.syncId)); },
    claimVerification(registrationId, workerId, nowIso, leaseSeconds = 60) {
      const prev = leases.get(registrationId);
      const now = Date.parse(nowIso);
      if (prev && now < Date.parse(prev.leaseExpiresAt)) {
        if (prev.workerId === workerId) return prev;
        throw new Error('REQUEST_ALREADY_PROCESSING');
      }
      const lease = {
        leaseId: idGenerator.next('lease'),
        registrationId,
        workerId,
        fencingRevision: (prev?.fencingRevision ?? 0) + 1,
        leaseExpiresAt: isoFromMs(now + leaseSeconds * 1000),
      };
      leases.set(registrationId, lease);
      return lease;
    },
    validateLease(registrationId, workerId, leaseId, fencingRevision, nowIso) {
      const cur = leases.get(registrationId);
      if (!cur || cur.workerId !== workerId || cur.leaseId !== leaseId
        || cur.fencingRevision !== fencingRevision || Date.parse(nowIso) >= Date.parse(cur.leaseExpiresAt)) {
        throw new Error('REVISION_CONFLICT');
      }
      return cur;
    },
    getActiveLease(registrationId) { return leases.get(registrationId) ?? null; },
    listLeases() { return [...leases.values()].sort((a, b) => a.registrationId.localeCompare(b.registrationId)); },
    addDelivery(deliveryId) {
      if (deliveries.has(deliveryId)) return false;
      deliveries.add(deliveryId);
      return true;
    },
    audit(event) {
      const safe = {
        instanceId,
        correlationId: event.correlationId ?? idGenerator.next('correlation'),
        event: event.event,
        registrationId: event.registrationId ?? null,
        status: event.status ?? null,
        errorCode: event.errorCode ?? null,
        at: event.at,
      };
      assertNoSecret(safe);
      auditEvents.push(safe);
      return safe;
    },
    listAudit() { return [...auditEvents]; },
  };
}
