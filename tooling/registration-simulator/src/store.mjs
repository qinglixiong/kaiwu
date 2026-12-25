// 测试内存 Store：实例隔离、唯一约束、幂等、Attempt、CatalogSync 与脱敏审计事件。
import { loadSchema, validate } from '../../../platform/delivery/I01_build/tools/validate-schemas.mjs';

const AUDIT_SECRET = /ghp_|github_pat_|BEGIN [A-Z ]*PRIVATE KEY|eyJ[A-Za-z0-9_-]{10,}|RTH_API_KEY\s*=/;
const FIXED_REVISIONS = (n) => `r${n}`;

export function createMemoryStore({ instanceId = 'instance-fixture', idGenerator } = {}) {
  const registrations = new Map();
  const intents = new Map();
  const idempotency = new Map();
  const attempts = new Map();
  const syncs = new Map();
  const auditEvents = [];
  const consumedJtis = new Set();
  const deliveries = new Set();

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
