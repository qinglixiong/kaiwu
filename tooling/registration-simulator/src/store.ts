// 测试内存 Store：实例隔离、唯一约束、幂等、Attempt、CatalogSync、脱敏审计与原子事务提交。
import { loadSchema, validate } from '../../shared/validate-schemas.ts';
import type {
  AuditEvent,
  AuditInput,
  CatalogSync,
  ProjectRegistration,
  VerificationAttempt,
  VerificationLease,
} from '../../shared/contract-types.ts';
import type {
  CommitVerificationInput,
  CommitVerificationMeta,
  IdempotencyRecord,
  IdGenerator,
  MemoryStore,
  SimulatorIntent,
} from './types.ts';

const AUDIT_SECRET = /ghp_|github_pat_|BEGIN [A-Z ]*PRIVATE KEY|eyJ[A-Za-z0-9_-]{10,}|RTH_API_KEY\s*=/;
const FIXED_REVISIONS = (n: number): string => `r${n}`;
const isoFromMs = (ms: number): string => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
const coded = (code: string): Error & { code: string } => Object.assign(new Error(code), { code });

interface StoreState {
  registrations: Map<string, ProjectRegistration>;
  intents: Map<string, SimulatorIntent>;
  idempotency: Map<string, IdempotencyRecord>;
  attempts: Map<string, VerificationAttempt>;
  syncs: Map<string, CatalogSync>;
  auditEvents: AuditEvent[];
  consumedJtis: Set<string>;
  deliveries: Set<string>;
  leases: Map<string, VerificationLease>;
}

/** 递归稳定排序对象键：嵌套 JSON 键序不同但语义相同 → 相同 canonical hash */
export function canonicalize(value: unknown): unknown {
  if (typeof value === 'function' || typeof value === 'bigint' || typeof value === 'symbol') {
    throw new Error('UNSUPPORTED_CANONICAL_VALUE');
  }
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.keys(record).sort().reduce<Record<string, unknown>>((acc, k) => {
      acc[k] = canonicalize(record[k]);
      return acc;
    }, {});
  }
  return value;
}

export function createMemoryStore({ instanceId = 'instance-fixture', idGenerator }: {
  instanceId?: string;
  idGenerator?: IdGenerator;
} = {}): MemoryStore {
  let state: StoreState = {
    registrations: new Map(), intents: new Map(), idempotency: new Map(),
    attempts: new Map(), syncs: new Map(), auditEvents: [],
    consumedJtis: new Set(), deliveries: new Set(), leases: new Map(),
  };
  const nextId = (kind: string): string => {
    if (!idGenerator) throw new Error('ID_GENERATOR_REQUIRED');
    return idGenerator.next(kind);
  };
  const clone = <T>(v: T): T => (v === null || v === undefined ? v : structuredClone(v));
  const assertNoSecret = (obj: unknown): void => {
    if (AUDIT_SECRET.test(JSON.stringify(obj))) throw coded('AUDIT_SECRET_LEAK');
  };

  return {
    instanceId,
    /** 单一边界原子事务：任一步抛错则整体恢复到进入前快照，无部分状态残留 */
    transaction<T>(fn: () => T): T {
      const before = structuredClone(state);
      try { return fn(); }
      catch (e) { state = before; throw e; }
    },
    get consumedJtis(): Set<string> { return new Set(state.consumedJtis); },
    get(registrationId: string | undefined): ProjectRegistration | null { return clone(state.registrations.get(registrationId ?? '') ?? null); },
    list(): ProjectRegistration[] { return clone([...state.registrations.values()].sort((a, b) => a.registrationId.localeCompare(b.registrationId))); },
    findByProject(projectId: string): ProjectRegistration | null { return clone([...state.registrations.values()].find((r) => r.projectId === projectId) ?? null); },
    findByRepository(repositoryId: number): ProjectRegistration | null { return clone([...state.registrations.values()].find((r) => r.repositoryId === repositoryId) ?? null); },
    saveRegistration(reg: ProjectRegistration, expectedRevision: string | null = null): ProjectRegistration {
      const errs = validate(reg, loadSchema('project-registration'), 'registration');
      if (errs.length) throw new Error(`REGISTRATION_INVALID: ${errs.join('；')}`);
      if (reg.instanceId !== instanceId) throw coded('CROSS_INSTANCE_FORBIDDEN');
      const existing = state.registrations.get(reg.registrationId);
      if (existing && expectedRevision !== null && existing.registrationRevision !== expectedRevision) {
        throw coded('REVISION_CONFLICT');
      }
      for (const other of state.registrations.values()) {
        if (other.registrationId === reg.registrationId) continue;
        if (other.projectId === reg.projectId) throw coded('PROJECT_ID_CONFLICT');
        if (other.repositoryId === reg.repositoryId) throw coded('REPOSITORY_BINDING_CONFLICT');
      }
      const clean = clone(reg);
      state.registrations.set(reg.registrationId, clean);
      return clone(clean);
    },
    nextRevision(reg: ProjectRegistration): string { return FIXED_REVISIONS(Number(reg.registrationRevision.replace(/^r/, '')) + 1); },
    saveIntent(intent: SimulatorIntent): SimulatorIntent { state.intents.set(intent.intentId, clone(intent)); return clone(intent); },
    getIntent(intentId: string | undefined): SimulatorIntent | null { return clone(state.intents.get(intentId ?? '') ?? null); },
    getIdempotency(scope: string, key: string): IdempotencyRecord | null { return clone(state.idempotency.get(`${instanceId}:${scope}:${key}`) ?? null); },
    setIdempotency(scope: string, key: string, record: IdempotencyRecord): void { state.idempotency.set(`${instanceId}:${scope}:${key}`, clone(record)); },
    consumeJti(jti: string): boolean {
      if (state.consumedJtis.has(jti)) return false;
      state.consumedJtis.add(jti);
      return true;
    },
    claimVerification(registrationId: string, workerId: string, nowIso: string, leaseSeconds = 60, taskId: string | null = null): VerificationLease {
      const prev = state.leases.get(registrationId);
      const now = Date.parse(nowIso);
      if (prev && now < Date.parse(prev.leaseExpiresAt)) {
        if (prev.workerId === workerId && (taskId === null || prev.taskId === taskId)) return clone(prev);
        throw coded('REQUEST_ALREADY_PROCESSING');
      }
      const reg = state.registrations.get(registrationId);
      const lease: VerificationLease = {
        leaseId: nextId('lease'),
        registrationId, workerId, taskId,
        fencingRevision: (prev?.fencingRevision ?? 0) + 1,
        leaseExpiresAt: isoFromMs(now + leaseSeconds * 1000),
        registrationRevision: reg?.registrationRevision ?? 'r0',
      };
      const clean = clone(lease);
      state.leases.set(registrationId, clean);
      return clone(clean);
    },
    validateLease(registrationId: string, workerId: string, leaseId: string, fencingRevision: number, nowIso: string, taskId: string | null = null): VerificationLease {
      const cur = state.leases.get(registrationId);
      if (!cur || cur.workerId !== workerId || cur.leaseId !== leaseId
        || cur.fencingRevision !== fencingRevision || (taskId !== null && cur.taskId !== taskId)
        || Date.parse(nowIso) >= Date.parse(cur.leaseExpiresAt)) {
        throw coded('REVISION_CONFLICT');
      }
      return clone(cur);
    },
    /** 单一边界原子提交：全部门禁通过才一次性替换状态引用，失败无任何部分状态 */
    commitVerification(next: CommitVerificationInput, { registrationId, workerId, leaseId, fencingRevision, expectedRevision, expectedNextRevision, attemptId, nowIso }: CommitVerificationMeta): ProjectRegistration {
      const cur = state.registrations.get(registrationId);
      if (!cur || cur.status === 'revoked' || cur.status === 'archived') throw coded('REVISION_CONFLICT');
      if (expectedRevision && cur.registrationRevision !== expectedRevision) throw coded('REVISION_CONFLICT');
      this.validateLease(registrationId, workerId, leaseId, fencingRevision, nowIso);
      const attempt = state.attempts.get(attemptId);
      if (!attempt || attempt.registrationId !== registrationId || attempt.status !== 'running') throw coded('REVISION_CONFLICT');
      const reg = next.registration;
      if (!reg || reg.registrationId !== registrationId || reg.registrationRevision !== expectedNextRevision) throw coded('REVISION_CONFLICT');
      if (next.sync && next.sync.projectId !== reg.projectId) throw coded('REVISION_CONFLICT');
      if (next.failAt === 'commit') throw coded('FAULT_INJECTION:commit');
      const nextState: StoreState = {
        registrations: new Map(state.registrations).set(registrationId, reg),
        intents: new Map(state.intents),
        idempotency: new Map(state.idempotency),
        attempts: new Map(state.attempts).set(attemptId, next.attempt),
        syncs: new Map(state.syncs),
        auditEvents: [...state.auditEvents],
        consumedJtis: new Set(state.consumedJtis),
        deliveries: new Set(state.deliveries),
        leases: new Map(state.leases),
      };
      if (next.sync) nextState.syncs.set(next.sync.syncId, clone(next.sync));
      if (next.audit) nextState.auditEvents.push(clone(next.audit));
      state = nextState;
      return clone(reg);
    },
    getActiveLease(registrationId: string): VerificationLease | null { return clone(state.leases.get(registrationId) ?? null); },
    listLeases(): VerificationLease[] { return clone([...state.leases.values()].sort((a, b) => a.registrationId.localeCompare(b.registrationId))); },
    addAttempt(attempt: VerificationAttempt): VerificationAttempt { state.attempts.set(attempt.attemptId, clone(attempt)); return clone(attempt); },
    listAttempts(): VerificationAttempt[] { return clone([...state.attempts.values()].sort((a, b) => a.attemptId.localeCompare(b.attemptId))); },
    saveSync(sync: CatalogSync): CatalogSync { state.syncs.set(sync.syncId, clone(sync)); return clone(sync); },
    getSyncForProject(projectId: string): CatalogSync | null { return clone([...state.syncs.values()].find((s) => s.projectId === projectId) ?? null); },
    listSyncs(): CatalogSync[] { return clone([...state.syncs.values()].sort((a, b) => a.syncId.localeCompare(b.syncId))); },
    hasDelivery(deliveryId: string): boolean { return state.deliveries.has(deliveryId); },
    addDelivery(deliveryId: string): boolean {
      if (state.deliveries.has(deliveryId)) return false;
      state.deliveries.add(deliveryId);
      return true;
    },
    audit(event: AuditInput): AuditEvent {
      const safe: AuditEvent = {
        instanceId,
        correlationId: event.correlationId ?? nextId('correlation'),
        event: event.event,
        registrationId: event.registrationId ?? null,
        status: event.status ?? null,
        errorCode: event.errorCode ?? null,
        at: event.at,
      };
      assertNoSecret(safe);
      state.auditEvents.push(safe);
      return clone(safe);
    },
    listAudit(): AuditEvent[] { return clone(state.auditEvents); },
  };
}
