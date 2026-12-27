import test from 'node:test';
import assert from 'node:assert/strict';
import type { CleanupPlan, DeploymentAuthorization, DeploymentEvent, DeploymentEventDraft } from '../src/index.ts';
import {
  appendDeploymentEvent,
  computeEventDigest,
  projectDeployment,
  validateDeploymentReconciliationSchema,
  validateDeploymentRecordSchema,
  verifyDeploymentChain,
} from '../src/index.ts';
import {
  T0,
  T1,
  T2,
  T3,
  T4,
  T5,
  T6,
  T7,
  T8,
  T10,
  appendOk,
  authBoundDraft,
  createdResources,
  deploySteps,
  digest,
  draft,
  errorCode,
  human,
  makeAdapter,
  makeCleanupAuthorization,
  makeCleanupPlan,
  makeCleanupRequestDraft,
  makeDeployAuthorization,
  makeDeployRequestDraft,
  makeDeploymentManifest,
  makeRollbackRequestDraft,
  requester,
} from './helpers.ts';

type AppendContext = Parameters<typeof appendDeploymentEvent>[2];

function bootDeploy(auth: DeploymentAuthorization = makeDeployAuthorization(), through: 'requested' | 'authorized' | 'started' = 'started'): DeploymentEvent[] {
  let events: DeploymentEvent[] = [];
  events = appendOk(appendDeploymentEvent(events, makeDeployRequestDraft(), { now: T0 })).events;
  if (through === 'requested') return events;
  events = appendOk(appendDeploymentEvent(events, authBoundDraft(auth, T1), { now: T1, authorization: auth, adapter: makeAdapter(), steps: deploySteps() })).events;
  if (through === 'authorized') return events;
  events = appendOk(appendDeploymentEvent(events, draft('started', { startedAt: T2, writeAheadRef: 'wal-1' }, T2), {
    now: T2, authorization: auth, adapter: makeAdapter(), steps: deploySteps(),
  })).events;
  return events;
}

function deployCtx(auth: DeploymentAuthorization, extra: AppendContext = {}): AppendContext {
  return { authorization: auth, adapter: makeAdapter(), steps: deploySteps(), ...extra };
}

function append(events: DeploymentEvent[], next: DeploymentEventDraft, context: AppendContext = {}) {
  return appendOk(appendDeploymentEvent(events, next, context));
}

function assertProjectionSchemas(events: DeploymentEvent[]) {
  const projected = projectDeployment(events);
  assert.equal(validateDeploymentRecordSchema(projected.record).ok, true, JSON.stringify(validateDeploymentRecordSchema(projected.record)));
  assert.equal(validateDeploymentReconciliationSchema(projected.reconciliation).ok, true, JSON.stringify(validateDeploymentReconciliationSchema(projected.reconciliation)));
  return projected;
}

function originalFor(plan: CleanupPlan, terminalStatus = 'failed') {
  return {
    deploymentId: plan.cleanupOf.deploymentId,
    terminalStatus,
    terminalEventDigest: plan.cleanupOf.terminalEventDigest,
    deploymentManifestDigest: plan.cleanupOf.deploymentManifestDigest,
    createdResources: createdResources(plan.cleanupOf.deploymentId, plan.resources.map((item) => item.resourceId)),
  };
}

function cleanupFlow(
  plan: CleanupPlan,
  deploymentId: string,
  authorizationId: string,
  idempotencyKey: string,
  original: ReturnType<typeof originalFor>,
  outcome: DeploymentEventDraft,
): DeploymentEvent[] {
  const auth = makeCleanupAuthorization({ plan, deploymentId, authorizationId });
  const ctx: AppendContext = { authorization: auth, adapter: makeAdapter(), originalDeployment: original };
  let events = append([], makeCleanupRequestDraft({ deploymentId, plan, idempotencyKey }), ctx).events;
  events = append(events, authBoundDraft(auth, T1), { ...ctx, now: T1 }).events;
  events = append(events, draft('started', { startedAt: T2, writeAheadRef: `wal-${deploymentId}` }, T2), { ...ctx, now: T2 }).events;
  events = append(events, outcome, ctx).events;
  return events;
}

test('SM-01: normal deploy path ends succeeded with endpoints, evidenceRefs and schema-valid projections', () => {
  const auth = makeDeployAuthorization();
  let events = bootDeploy(auth);
  events = append(events, draft('host-accepted', { externalId: 'ext-1', createdResourceIds: createdResources('dep_1', ['res-1']) }, T3)).events;
  events = append(events, draft('step-started', { stepId: 's1', op: 'write' }, T4), deployCtx(auth)).events;
  events = append(events, draft('step-succeeded', { stepId: 's1', op: 'write', durationMs: 10 }, T5)).events;
  events = append(events, draft('step-started', { stepId: 's2', op: 'write' }, T6), deployCtx(auth)).events;
  events = append(events, draft('step-succeeded', { stepId: 's2', op: 'write', durationMs: 10 }, T7)).events;
  events = append(events, draft('remote-succeeded', { evidenceId: 'ev_success', endpoints: ['https://app.example'], resourceIds: ['res-1'] }, T8), deployCtx(auth, { evidence: { ev_success: digest('success') } })).events;

  const { record, reconciliation } = assertProjectionSchemas(events);
  assert.equal(record.status, 'succeeded');
  assert.equal(record.terminalSeq, events.length);
  assert.equal(record.terminalEventDigest, events[events.length - 1]!.eventDigest);
  assert.deepEqual(record.endpoints, ['https://app.example']);
  assert.ok(record.evidenceRefs.includes('ev_success'));
  assert.deepEqual(record.createdResourceIds.map((item) => item.resourceId), ['res-1']);
  assert.equal(reconciliation.attempt.status, 'succeeded');
  assert.equal(reconciliation.effectiveOutcome, 'succeeded');
  assert.equal(verifyDeploymentChain(events).chainValid, true);
});

test('SM-02: validation-failed from requested rejects (T2) and from authorized rejects (T6) with no host call', () => {
  let requested = bootDeploy(makeDeployAuthorization(), 'requested');
  requested = append(requested, draft('validation-failed', { code: 'RES_INCOMPATIBLE_HOST', message: 'host incompatible' }, T1)).events;
  const fromRequested = assertProjectionSchemas(requested);
  assert.equal(fromRequested.record.status, 'rejected');
  assert.equal(fromRequested.record.terminalReason, 'RES_INCOMPATIBLE_HOST');
  assert.equal(requested.some((event) => event.type === 'started' || event.type === 'host-accepted'), false);

  let authorized = bootDeploy(makeDeployAuthorization(), 'authorized');
  authorized = append(authorized, draft('validation-failed', { code: 'OP_NOT_AUTHORIZED', message: 'first step outside signed scope' }, T2)).events;
  const fromAuthorized = assertProjectionSchemas(authorized);
  assert.equal(fromAuthorized.record.status, 'rejected');
  assert.equal(fromAuthorized.record.terminalReason, 'OP_NOT_AUTHORIZED');
  assert.equal(authorized.some((event) => event.type === 'host-accepted'), false);
});

test('SM-03: authorization expiring before started ends expired and never records a host call', () => {
  const auth = makeDeployAuthorization({ expiresAt: '2026-12-27T10:02:30.000Z', approvalExpiresAt: '2026-12-27T10:02:30.000Z' });
  let events = bootDeploy(auth, 'authorized');
  const started = appendDeploymentEvent(events, draft('started', { startedAt: T4, writeAheadRef: 'wal-1' }, T4), {
    now: T4, authorization: auth, adapter: makeAdapter(), steps: deploySteps(),
  });
  assert.equal(errorCode(started), 'AUTH_EXPIRED');
  events = append(events, draft('authorization-invalid', { reason: 'expired' }, T4), { now: T4 }).events;
  const { record } = assertProjectionSchemas(events);
  assert.equal(record.status, 'expired');
  assert.equal(record.terminalReason, 'AUTH_EXPIRED');
  assert.equal(events.some((event) => event.type === 'host-accepted' || event.type === 'started'), false);
});

test('SM-04: cancel after authorized ends cancelled', () => {
  let events = bootDeploy(makeDeployAuthorization(), 'authorized');
  events = append(events, draft('cancel-requested', { reason: 'user', confirmedByHost: true }, T2)).events;
  const { record } = assertProjectionSchemas(events);
  assert.equal(record.status, 'cancelled');
  assert.equal(record.terminalReason, 'cancelled-before-start');
});

test('SM-05: started cancel confirms to cancelled; cancel-failed returns to started; retry can cancel later', () => {
  const auth = makeDeployAuthorization();
  let confirmed = bootDeploy(auth);
  confirmed = append(confirmed, draft('cancel-requested', { reason: 'user', confirmedByHost: true }, T3)).events;
  assert.equal(projectDeployment(confirmed).record.status, 'cancelling');
  confirmed = append(confirmed, draft('cancelled', { reason: 'host ack', confirmedByHost: true }, T4)).events;
  assert.equal(assertProjectionSchemas(confirmed).record.status, 'cancelled');

  let failed = bootDeploy(auth);
  failed = append(failed, draft('cancel-requested', { reason: 'user', confirmedByHost: true }, T3)).events;
  failed = append(failed, draft('cancel-failed', { reason: 'host refused', confirmedByHost: false }, T4)).events;
  assert.equal(projectDeployment(failed).record.status, 'started');
  failed = append(failed, draft('cancel-requested', { reason: 'retry', confirmedByHost: true }, T5)).events;
  failed = append(failed, draft('cancelled', { reason: 'host ack', confirmedByHost: true }, T6)).events;
  assert.equal(projectDeployment(failed).record.status, 'cancelled');
});

test('SM-06: started timeout -> in-doubt -> reconciled succeeded writes one unique terminal', () => {
  const auth = makeDeployAuthorization();
  let events = bootDeploy(auth);
  events = append(events, draft('in-doubt', { cause: 'timeout', timeoutMs: 60_000 }, T3), deployCtx(auth)).events;
  assert.equal(projectDeployment(events).record.status, 'in-doubt');
  events = append(events, draft('reconciled', { source: 'host-query', observedOutcome: 'succeeded', evidenceId: 'ev_recon' }, T5), deployCtx(auth, { evidence: { ev_recon: digest('recon') } })).events;
  const { record } = assertProjectionSchemas(events);
  assert.equal(record.status, 'succeeded');
  assert.equal(record.terminalSeq, events.length);
  assert.ok(record.evidenceRefs.includes('ev_recon'));
});

test('SM-07: in-doubt window guards; window reached closes to timed-out (or unknown-orphan when no data)', () => {
  const auth = makeDeployAuthorization();
  let base = bootDeploy(auth);
  base = append(base, draft('in-doubt', { cause: 'timeout', timeoutMs: 60_000 }, T3), deployCtx(auth)).events;

  const early = appendDeploymentEvent(base, draft('reconciliation-evaluated', {
    observedReality: 'partial-resources', discrepancy: 'ORPHAN_RESOURCES', requiredAction: 'close',
  }, '2026-12-27T10:03:30.000Z'));
  assert.equal(errorCode(early), 'RECONCILE_WINDOW_OPEN');

  const timedOutEvents = append(base, draft('reconciliation-evaluated', {
    observedReality: 'partial-resources', discrepancy: 'ORPHAN_RESOURCES', requiredAction: 'close',
  }, T4)).events;
  const timedOut = assertProjectionSchemas(timedOutEvents);
  assert.equal(timedOut.record.status, 'timed-out');
  assert.equal(timedOut.record.terminalReason, 'reconcile-timeout');

  const orphanEvents = append(base, draft('reconciliation-evaluated', {
    observedReality: 'unknown', discrepancy: 'ORPHAN_RESOURCES', requiredAction: 'close',
  }, T4)).events;
  const orphan = assertProjectionSchemas(orphanEvents);
  assert.equal(orphan.record.status, 'unknown-orphan');
  assert.equal(orphan.record.terminalReason, 'reconcile-no-data');
});

test('SM-08: same idempotencyKey + same payload replays with original deploymentId and event count; different payload reuses key', () => {
  const first = makeDeployRequestDraft();
  const initial = append([], first);
  const replay = appendDeploymentEvent(initial.events, first);
  assert.equal(replay.ok, true);
  if (replay.ok) {
    assert.equal(replay.value.idempotent, true);
    assert.equal(replay.value.appended.length, 0);
    assert.equal(replay.value.events.length, initial.events.length);
    assert.equal(replay.value.deploymentId, 'dep_1');
  }
  const changedManifest = makeDeploymentManifest({ environment: 'production' });
  const changed = makeDeployRequestDraft({ manifest: changedManifest });
  assert.equal(errorCode(appendDeploymentEvent(initial.events, changed)), 'IDEMPOTENCY_KEY_REUSED');
});

test('SM-09: different key with same (release,target,env) active deployment conflicts; terminal/cleanup records do not', () => {
  const active = [{
    deploymentId: 'dep_other', kind: 'deploy', status: 'started', releaseId: 'rel_1', executionTargetId: 'exec-1', environment: 'staging',
  }];
  const conflict = appendDeploymentEvent([], makeDeployRequestDraft({ idempotencyKey: 'idem-2' }), { activeDeployments: active });
  assert.equal(errorCode(conflict), 'CONFLICT_ACTIVE_DEPLOYMENT');
  const terminalAllowed = append([], makeDeployRequestDraft({ idempotencyKey: 'idem-2' }), { activeDeployments: [{ ...active[0]!, status: 'succeeded' }] });
  assert.equal(terminalAllowed.events.length, 1);
  const cleanupAllowed = append([], makeCleanupRequestDraft({ idempotencyKey: 'idem-cleanup-2' }), { activeDeployments: active });
  assert.equal(cleanupAllowed.events.length, 1);
});

test('SM-10: locally lost terminal event (record-write-failed) -> in-doubt -> reconciled succeeded keeps created resources', () => {
  const auth = makeDeployAuthorization();
  let events = bootDeploy(auth);
  events = append(events, draft('host-accepted', { externalId: 'ext-1', createdResourceIds: createdResources('dep_1', ['res-1']) }, T3)).events;
  events = append(events, draft('in-doubt', { cause: 'record-write-failed' }, T4), deployCtx(auth)).events;
  assert.equal(projectDeployment(events).record.status, 'in-doubt');
  events = append(events, draft('reconciled', { source: 'ci-evidence', observedOutcome: 'succeeded', evidenceId: 'ev_ci' }, T5), deployCtx(auth, { evidence: { ev_ci: digest('ci') } })).events;
  const { record } = assertProjectionSchemas(events);
  assert.equal(record.status, 'succeeded');
  assert.deepEqual(record.createdResourceIds.map((item) => item.resourceId), ['res-1']);
});

test('SM-11: late evidence after failed terminal flips only effectiveOutcome on adopted; attempt and terminal fields stay frozen', () => {
  const auth = makeDeployAuthorization();
  let events = bootDeploy(auth);
  events = append(events, draft('remote-failed', { code: 'TIMEOUT', message: 'host timeout', createdResourceIds: createdResources('dep_1', ['res-1']) }, T3), deployCtx(auth)).events;
  const terminal = projectDeployment(events).record;
  const terminalSeq = terminal.terminalSeq;
  const terminalDigest = terminal.terminalEventDigest;

  events = append(events, draft('late-evidence-arrived', {
    evidenceId: 'ev_late', evidenceKind: 'host-log', source: 'host-query', observedOutcome: 'succeeded', observedAt: T4, evidenceDigest: digest('late-success'),
  }, T4), { evidence: { ev_late: digest('late-success') } }).events;
  let projection = assertProjectionSchemas(events);
  assert.equal(projection.record.status, 'failed');
  assert.equal(projection.record.terminalSeq, terminalSeq);
  assert.equal(projection.reconciliation.attempt.status, 'failed');
  assert.equal(projection.reconciliation.attempt.terminalSeq, terminalSeq);
  assert.equal(projection.reconciliation.observedReality, 'contradicts-terminal');
  assert.equal(projection.reconciliation.discrepancy, 'TERMINAL_FAILED_BUT_REMOTE_SUCCEEDED');
  assert.equal(projection.reconciliation.lateEvidence[0]?.verified, true);

  events = append(events, draft('reconciliation-decided', { decision: 'adopted', reason: 'late host evidence proves success', actor: human }, T5, human)).events;
  projection = assertProjectionSchemas(events);
  assert.equal(projection.record.status, 'failed');
  assert.equal(projection.reconciliation.attempt.status, 'failed');
  assert.equal(projection.reconciliation.attempt.terminalSeq, terminalSeq);
  assert.equal(projection.reconciliation.attempt.terminalEventDigest, terminalDigest);
  assert.equal(projection.reconciliation.resolution, 'adopted');
  assert.equal(projection.reconciliation.effectiveOutcome, 'succeeded');
  assert.equal(projection.reconciliation.decidedBy?.decision, 'adopted');
});

test('SM-12: succeeded + late evidence remote-gone needs human decision; dismissed keeps outcome, remediation follows follow-up outcome', () => {
  const auth = makeDeployAuthorization();
  let events = bootDeploy(auth);
  events = append(events, draft('remote-succeeded', { evidenceId: 'ev_ok', endpoints: ['https://app.example'], resourceIds: ['res-1'] }, T3), deployCtx(auth, { evidence: { ev_ok: digest('ok') } })).events;
  events = append(events, draft('late-evidence-arrived', {
    evidenceId: 'ev_gone', evidenceKind: 'host-log', source: 'host-query', observedOutcome: 'failed', observedAt: T4, evidenceDigest: digest('gone'),
  }, T4), { evidence: { ev_gone: digest('gone') } }).events;
  let projection = assertProjectionSchemas(events);
  assert.equal(projection.reconciliation.discrepancy, 'TERMINAL_SUCCEEDED_BUT_REMOTE_GONE');
  assert.equal(projection.reconciliation.observedReality, 'contradicts-terminal');
  assert.equal(projection.reconciliation.effectiveOutcome, 'succeeded');

  const missingApproval = appendDeploymentEvent(events, draft('reconciliation-decided', { decision: 'dismissed', reason: 'false alarm', actor: human }, T5, human));
  assert.equal(errorCode(missingApproval), 'EVENT_FIELD_REQUIRED_IN_STATE');
  const nonHuman = appendDeploymentEvent(events, draft('reconciliation-decided', { decision: 'dismissed', reason: 'false alarm', actor: requester, approvedBy: 'owner-2' }, T5, requester));
  assert.equal(errorCode(nonHuman), 'EVENT_FIELD_REQUIRED_IN_STATE');

  const dismissed = append(events, draft('reconciliation-decided', { decision: 'dismissed', reason: 'false alarm', actor: human, approvedBy: 'owner-2' }, T5, human)).events;
  projection = assertProjectionSchemas(dismissed);
  assert.equal(projection.reconciliation.resolution, 'dismissed');
  assert.equal(projection.reconciliation.effectiveOutcome, 'succeeded');
  assert.equal(projection.reconciliation.attempt.status, 'succeeded');

  // ORPHAN_RESOURCES remediation: cleanup follow-up succeeded => effectiveOutcome succeeds while original attempt stays failed.
  let orphanEvents = bootDeploy(auth);
  orphanEvents = append(orphanEvents, draft('remote-failed', { code: 'FAILED', message: 'remote failed', createdResourceIds: createdResources('dep_1', ['res-1']) }, T3), deployCtx(auth)).events;
  orphanEvents = append(orphanEvents, draft('late-evidence-arrived', {
    evidenceId: 'ev_partial', evidenceKind: 'host-scan', source: 'host-query', observedOutcome: 'partial', observedAt: T4, evidenceDigest: digest('partial'),
  }, T4), { evidence: { ev_partial: digest('partial') } }).events;
  assert.equal(projectDeployment(orphanEvents).reconciliation.discrepancy, 'ORPHAN_RESOURCES');
  assert.equal(errorCode(appendDeploymentEvent(orphanEvents, draft('reconciliation-decided', { decision: 'remediated', reason: 'cleanup orphans', actor: human }, T5, human))), 'FOLLOWUP_REQUIRED');
  orphanEvents = append(orphanEvents, draft('reconciliation-decided', {
    decision: 'remediated', reason: 'cleanup orphans', actor: human, followUpDeploymentId: 'dep_cleanup_fix',
  }, T5, human)).events;
  const remediated = projectDeployment(orphanEvents, { followUpKinds: { dep_cleanup_fix: 'cleanup' }, followUpOutcomes: { dep_cleanup_fix: 'succeeded' } });
  assert.equal(remediated.reconciliation.resolution, 'remediated');
  assert.equal(remediated.reconciliation.effectiveOutcome, 'succeeded');
  assert.equal(remediated.reconciliation.attempt.status, 'failed');
  assert.equal(remediated.reconciliation.followUp[0]?.kind, 'cleanup');
  assert.equal(validateDeploymentReconciliationSchema(remediated.reconciliation).ok, true);
});

test('SM-13: after terminal only post-terminal event types are allowed; attempt fields stay unchanged', () => {
  const auth = makeDeployAuthorization();
  let events = bootDeploy(auth);
  events = append(events, draft('remote-succeeded', { evidenceId: 'ev_ok', endpoints: ['https://app.example'], resourceIds: ['res-1'] }, T3), deployCtx(auth, { evidence: { ev_ok: digest('ok') } })).events;
  const terminal = projectDeployment(events).record;
  for (const attempt of [
    draft('step-started', { stepId: 's1', op: 'write' }, T4),
    draft('remote-failed', { code: 'X', message: 'x', createdResourceIds: [] }, T4),
    draft('cancel-requested', { reason: 'x', confirmedByHost: true }, T4),
  ]) {
    assert.equal(errorCode(appendDeploymentEvent(events, attempt, deployCtx(auth))), 'EVENT_NOT_ALLOWED_AFTER_TERMINAL');
  }
  const anchored = append(events, draft('anchor-recorded', {
    anchorId: 'anc_1', anchorType: 'ci-attestation', locator: 'ci/run/1', anchoredSeq: events.length,
    anchoredHeadDigest: terminal.terminalEventDigest!, anchoredAt: T4, recordedBy: 'ci-bot',
  }, T4)).events;
  const noted = append(anchored, draft('note', { text: 'verified', author: 'ops' }, T5)).events;
  const rejected = append(noted, draft('evidence-rejected', { evidenceId: 'ev_bad', source: 'manual', reason: 'source-unverifiable' }, T6)).events;
  const finalRecord = projectDeployment(rejected).record;
  assert.equal(finalRecord.status, terminal.status);
  assert.equal(finalRecord.terminalSeq, terminal.terminalSeq);
  assert.equal(finalRecord.terminalEventDigest, terminal.terminalEventDigest);
});

test('SM-14: failed cleanup keeps remainingIds; second cleanup succeeds without mutating original deploy or first cleanup', () => {
  const auth = makeDeployAuthorization();
  let deploy = bootDeploy(auth);
  deploy = append(deploy, draft('remote-failed', { code: 'FAILED', message: 'remote failed', createdResourceIds: createdResources('dep_1', ['res-1']) }, T3), deployCtx(auth)).events;
  const deploySnapshot = JSON.stringify(projectDeployment(deploy));

  const plan = makeCleanupPlan({ originalDeploymentId: 'dep_1' });
  const original = originalFor(plan);
  const first = cleanupFlow(plan, 'dep_cleanup_1', 'authz_cleanup_1', 'idem-cleanup-1', original, draft('cleanup-failed', { remainingIds: ['res-1'] }, T3));
  const firstRecord = projectDeployment(first).record;
  assert.equal(firstRecord.status, 'failed');
  assert.deepEqual(firstRecord.remainingIds, ['res-1']);
  assert.equal(JSON.stringify(projectDeployment(deploy)), deploySnapshot);
  const firstSnapshot = JSON.stringify(projectDeployment(first));

  const second = cleanupFlow(plan, 'dep_cleanup_2', 'authz_cleanup_2', 'idem-cleanup-2', original, draft('cleanup-succeeded', { removedIds: ['res-1'] }, T3));
  const secondRecord = assertProjectionSchemas(second).record;
  assert.equal(secondRecord.status, 'succeeded');
  assert.deepEqual(secondRecord.removedIds, ['res-1']);
  assert.equal(JSON.stringify(projectDeployment(deploy)), deploySnapshot);
  assert.equal(JSON.stringify(projectDeployment(first)), firstSnapshot);
});

function rollbackFlow(deploymentId: string, authorizationId: string, idempotencyKey: string, outcome: DeploymentEventDraft): DeploymentEvent[] {
  const manifest = makeDeploymentManifest({ kind: 'rollback', deploymentManifestId: `dman_${deploymentId}` });
  const auth = makeDeployAuthorization({ kind: 'rollback', manifest, rollbackOf: 'dep_1', authorizationId, deploymentId });
  const ctx: AppendContext = {
    authorization: auth, adapter: makeAdapter(), steps: deploySteps(),
    rollbackTarget: { status: 'succeeded', effectiveOutcome: 'succeeded' },
    evidence: { ev_rb: digest('rb') },
  };
  let events = append([], makeRollbackRequestDraft({ deploymentId, manifest, idempotencyKey, rollbackOf: 'dep_1' }), { ...ctx, now: T0 }).events;
  events = append(events, authBoundDraft(auth, T1), { ...ctx, now: T1 }).events;
  events = append(events, draft('started', { startedAt: T2, writeAheadRef: `wal-${deploymentId}` }, T2), { ...ctx, now: T2 }).events;
  return append(events, outcome, ctx).events;
}

test('SM-15: failed rollback then successful rollback leaves original deploy and first rollback byte-identical', () => {
  const auth = makeDeployAuthorization();
  let deploy = bootDeploy(auth);
  deploy = append(deploy, draft('remote-succeeded', { evidenceId: 'ev_ok', endpoints: ['https://app.example'], resourceIds: ['res-1'] }, T3), deployCtx(auth, { evidence: { ev_ok: digest('ok') } })).events;
  const deploySnapshot = JSON.stringify(projectDeployment(deploy));

  const failedRollback = rollbackFlow('dep_rb_1', 'authz_rb_1', 'idem-rb-1', draft('remote-failed', { code: 'ROLLBACK_FAILED', message: 'rollback failed', createdResourceIds: [] }, T3));
  assert.equal(projectDeployment(failedRollback).record.status, 'failed');
  const failedSnapshot = JSON.stringify(projectDeployment(failedRollback));

  const okRollback = rollbackFlow('dep_rb_2', 'authz_rb_2', 'idem-rb-2', draft('remote-succeeded', { evidenceId: 'ev_rb', endpoints: ['https://app.example'], resourceIds: ['res-1'] }, T3));
  const okRecord = assertProjectionSchemas(okRollback).record;
  assert.equal(okRecord.status, 'succeeded');
  assert.equal(JSON.stringify(projectDeployment(deploy)), deploySnapshot);
  assert.equal(JSON.stringify(projectDeployment(failedRollback)), failedSnapshot);
});

test('SM-16: replaying the same event stream projects identically; updatedAt only comes from the last event at', () => {
  const auth = makeDeployAuthorization();
  let events = bootDeploy(auth);
  events = append(events, draft('remote-succeeded', { evidenceId: 'ev_ok', endpoints: ['https://app.example'], resourceIds: ['res-1'] }, T3), deployCtx(auth, { evidence: { ev_ok: digest('ok') } })).events;
  events = append(events, draft('note', { text: 'final note', author: 'ops' }, T10)).events;
  const first = projectDeployment(events);
  const second = projectDeployment(events);
  assert.equal(JSON.stringify(first), JSON.stringify(second));
  assert.equal(first.record.updatedAt, T10);
  assert.equal(first.reconciliation.updatedAt, T10);
  assert.equal(first.reconciliation.lastSeq, events.length);
});

test('SM-17: cancelling + verified remote-succeeded with observedDuringCancel=true goes straight to succeeded (T11b)', () => {
  const auth = makeDeployAuthorization();
  let events = bootDeploy(auth);
  events = append(events, draft('cancel-requested', { reason: 'user', confirmedByHost: true }, T3)).events;
  events = append(events, draft('remote-succeeded', { evidenceId: 'ev_cancel', endpoints: ['https://app.example'], resourceIds: ['res-1'], observedDuringCancel: true }, T4), deployCtx(auth, { evidence: { ev_cancel: digest('cancel-success') } })).events;
  const { record, reconciliation } = assertProjectionSchemas(events);
  assert.equal(record.status, 'succeeded');
  assert.equal(record.terminalSeq, events.length);
  assert.equal(record.terminalReason, 'remote-succeeded-during-cancel');
  assert.equal(reconciliation.attempt.status, 'succeeded');
  assert.equal(reconciliation.attempt.terminalSeq, events.length);
  assert.equal(events.some((event) => event.type === 'in-doubt'), false);
  assert.equal(verifyDeploymentChain(events).chainValid, true);
});

test('SM-18: cancelling with lost contact enters in-doubt (T13) then terminalizes via reconciled success or failure', () => {
  const auth = makeDeployAuthorization();
  let ok = bootDeploy(auth);
  ok = append(ok, draft('cancel-requested', { reason: 'user', confirmedByHost: true }, T3)).events;
  ok = append(ok, draft('in-doubt', { cause: 'lost-contact' }, T4), deployCtx(auth)).events;
  assert.equal(projectDeployment(ok).record.status, 'in-doubt');
  ok = append(ok, draft('reconciled', { source: 'host-query', observedOutcome: 'succeeded', evidenceId: 'ev_rec' }, T5), deployCtx(auth, { evidence: { ev_rec: digest('rec') } })).events;
  assert.equal(assertProjectionSchemas(ok).record.status, 'succeeded');

  let failed = bootDeploy(auth);
  failed = append(failed, draft('cancel-requested', { reason: 'user', confirmedByHost: true }, T3)).events;
  failed = append(failed, draft('in-doubt', { cause: 'lost-contact' }, T4), deployCtx(auth)).events;
  failed = append(failed, draft('reconciled', { source: 'host-query', observedOutcome: 'failed' }, T5), deployCtx(auth)).events;
  const failedRecord = assertProjectionSchemas(failed).record;
  assert.equal(failedRecord.status, 'failed');
  assert.equal(failedRecord.terminalReason, 'reconciled-failed');
});

test('EV-08 / SM-19: unverifiable late evidence is rejected (EV_UNVERIFIED), audited separately, never changes attempt/discrepancy, and duplicate verified evidence is idempotent', () => {
  const auth = makeDeployAuthorization();
  let events = bootDeploy(auth);
  events = append(events, draft('remote-failed', { code: 'FAILED', message: 'remote failed', createdResourceIds: [] }, T3), deployCtx(auth)).events;
  const before = projectDeployment(events);
  const badLateDraft = draft('late-evidence-arrived', {
    evidenceId: 'ev_bad', evidenceKind: 'host-log', source: 'manual', observedOutcome: 'succeeded', observedAt: T4, evidenceDigest: digest('claimed'),
  }, T4);
  const badLate = appendDeploymentEvent(events, badLateDraft, { evidence: { ev_bad: digest('actual') } });
  assert.equal(errorCode(badLate), 'EV_UNVERIFIED');
  const noSource = appendDeploymentEvent(events, draft('late-evidence-arrived', {
    evidenceId: 'ev_nosrc', evidenceKind: 'host-log', source: 'platform', observedOutcome: 'succeeded', observedAt: T4, evidenceDigest: digest('x'),
  }, T4));
  assert.equal(errorCode(noSource), 'EV_UNVERIFIED');
  assert.equal(events.length, before.reconciliation.lastSeq);

  events = append(events, draft('evidence-rejected', { evidenceId: 'ev_bad', source: 'manual', reason: 'digest-mismatch', observedDigest: digest('actual') }, T4)).events;
  let projection = assertProjectionSchemas(events);
  assert.equal(projection.reconciliation.rejectedEvidence.length, 1);
  assert.equal(projection.reconciliation.lateEvidence.length, 0);
  assert.equal(projection.reconciliation.discrepancy, 'none');
  assert.equal(projection.reconciliation.attempt.status, before.reconciliation.attempt.status);
  assert.equal(projection.reconciliation.attempt.terminalSeq, before.reconciliation.attempt.terminalSeq);
  assert.equal(projection.reconciliation.effectiveOutcome, before.reconciliation.effectiveOutcome);
  assert.equal(errorCode(appendDeploymentEvent(events, draft('reconciliation-decided', { decision: 'adopted', reason: 'use rejected evidence', actor: human }, T5, human))), 'EV_UNVERIFIED');

  const goodDraft = draft('late-evidence-arrived', {
    evidenceId: 'ev_good', evidenceKind: 'host-log', source: 'host-query', observedOutcome: 'succeeded', observedAt: T4, evidenceDigest: digest('good'),
  }, T4);
  events = append(events, goodDraft, { evidence: { ev_good: digest('good') } }).events;
  const countAfterGood = events.length;
  const duplicate = appendDeploymentEvent(events, goodDraft, { evidence: { ev_good: digest('good') } });
  assert.equal(duplicate.ok, true);
  if (duplicate.ok) {
    assert.equal(duplicate.value.idempotent, true);
    assert.equal(duplicate.value.appended.length, 0);
    assert.equal(duplicate.value.events.length, countAfterGood);
  }
  projection = assertProjectionSchemas(events);
  assert.equal(projection.reconciliation.lateEvidence.length, 1);
  assert.equal(projection.reconciliation.discrepancy, 'TERMINAL_FAILED_BUT_REMOTE_SUCCEEDED');
});

test('SM-20: terminal reconciliation-evaluated(discrepancy=none, requiredAction=no-action) auto-appends system decision', () => {
  const auth = makeDeployAuthorization();
  let events = bootDeploy(auth);
  events = append(events, draft('remote-succeeded', { evidenceId: 'ev_ok', endpoints: ['https://app.example'], resourceIds: ['res-1'] }, T3), deployCtx(auth, { evidence: { ev_ok: digest('ok') } })).events;
  events = append(events, draft('late-evidence-arrived', {
    evidenceId: 'ev_ok2', evidenceKind: 'host-log', source: 'host-query', observedOutcome: 'succeeded', observedAt: T4, evidenceDigest: digest('ok2'),
  }, T4), { evidence: { ev_ok2: digest('ok2') } }).events;
  const before = projectDeployment(events);
  assert.equal(before.reconciliation.discrepancy, 'none');
  const result = appendDeploymentEvent(events, draft('reconciliation-evaluated', { observedReality: 'matches-terminal', discrepancy: 'none', requiredAction: 'no-action' }, T4));
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.appended.length, 2);
  assert.equal(result.value.appended[0]?.type, 'reconciliation-evaluated');
  assert.equal(result.value.appended[1]?.type, 'reconciliation-decided');
  const decision = result.value.appended[1]!;
  assert.equal(decision.actor.id, 'system');
  assert.equal(decision.actor.kind, 'service');
  assert.equal((decision.data as { decision: string }).decision, 'no-action');
  const projection = assertProjectionSchemas(result.value.events);
  assert.equal(projection.reconciliation.resolution, 'no-action');
  assert.equal(projection.reconciliation.decidedBy?.decision, 'no-action');
  assert.equal(projection.reconciliation.effectiveOutcome, 'succeeded');
  assert.equal(projection.reconciliation.attempt.status, before.reconciliation.attempt.status);
  assert.equal(projection.reconciliation.attempt.terminalSeq, before.reconciliation.attempt.terminalSeq);
  assert.equal(projection.reconciliation.attempt.terminalEventDigest, before.reconciliation.attempt.terminalEventDigest);
  assert.equal(verifyDeploymentChain(result.value.events).chainValid, true);

  const nonNone = appendDeploymentEvent(events, draft('reconciliation-evaluated', {
    observedReality: 'contradicts-terminal', discrepancy: 'TERMINAL_SUCCEEDED_BUT_REMOTE_GONE', requiredAction: 'adopt',
  }, T4));
  assert.equal(nonNone.ok, true);
  if (nonNone.ok) {
    assert.equal(nonNone.value.appended.length, 1);
    assert.equal(projectDeployment(nonNone.value.events).reconciliation.resolution, 'open');
  }
});

test('SM-21: cleanup requested missing cleanupPlan is schema-rejected and deploymentManifestDigest is EVENT_FIELD_NOT_APPLICABLE', () => {
  const plan = makeCleanupPlan();
  const baseDraft = makeCleanupRequestDraft({ plan });
  assert.equal(baseDraft.type, 'requested');
  const data = baseDraft.data;
  assert.equal(data.kind, 'cleanup');

  const withDeploymentField: DeploymentEventDraft = { ...baseDraft, data: { ...data, deploymentManifestDigest: digest('forbidden') } as unknown as typeof data };
  assert.equal(errorCode(appendDeploymentEvent([], withDeploymentField)), 'EVENT_FIELD_NOT_APPLICABLE');
  const withRelease: DeploymentEventDraft = { ...baseDraft, data: { ...data, releaseId: 'rel_1' } as unknown as typeof data };
  assert.equal(errorCode(appendDeploymentEvent([], withRelease)), 'EVENT_FIELD_NOT_APPLICABLE');
  const missingPlanData = { ...data } as Record<string, unknown>;
  delete missingPlanData.cleanupPlan;
  const missingPlan: DeploymentEventDraft = { ...baseDraft, data: missingPlanData as unknown as typeof data };
  assert.equal(errorCode(appendDeploymentEvent([], missingPlan)), 'INVALID_SCHEMA');
});

test('SM-22: observedDuringCancel conditional field contract on cancelling/other states and unverified evidence fallback to T13', () => {
  const auth = makeDeployAuthorization();
  let events = bootDeploy(auth);
  events = append(events, draft('cancel-requested', { reason: 'user', confirmedByHost: true }, T3)).events;

  const missing = appendDeploymentEvent(events, draft('remote-succeeded', { evidenceId: 'ev_c', endpoints: ['https://app.example'], resourceIds: ['res-1'] }, T4), deployCtx(auth, { evidence: { ev_c: digest('c') } }));
  assert.equal(errorCode(missing), 'EVENT_FIELD_REQUIRED_IN_STATE');

  const unverified = appendDeploymentEvent(events, draft('remote-succeeded', { evidenceId: 'ev_c', endpoints: ['https://app.example'], resourceIds: ['res-1'], observedDuringCancel: true }, T4), deployCtx(auth));
  assert.equal(errorCode(unverified), 'EV_UNVERIFIED');

  const notTrue = appendDeploymentEvent(events, draft('remote-succeeded', { evidenceId: 'ev_c', endpoints: ['https://app.example'], resourceIds: ['res-1'], observedDuringCancel: false } as unknown as Extract<DeploymentEventDraft, { type: 'remote-succeeded' }>['data'], T4), deployCtx(auth, { evidence: { ev_c: digest('c') } }));
  assert.equal(errorCode(notTrue), 'INVALID_SCHEMA');

  // T13 fallback: when cancelling evidence cannot be verified, the harness records in-doubt instead.
  const fallback = append(events, draft('in-doubt', { cause: 'lost-contact' }, T4), deployCtx(auth)).events;
  assert.equal(projectDeployment(fallback).record.status, 'in-doubt');

  let started = bootDeploy(auth);
  const notCancelling = appendDeploymentEvent(started, draft('remote-succeeded', { evidenceId: 'ev_c', endpoints: ['https://app.example'], resourceIds: ['res-1'], observedDuringCancel: true }, T3), deployCtx(auth, { evidence: { ev_c: digest('c') } }));
  assert.equal(errorCode(notCancelling), 'EVENT_FIELD_NOT_APPLICABLE');
  assert.equal(projectDeployment(started).record.status, 'started');
});

test('T12-extra cleanup: cleanup flow executes authorized step, is non-cancellable, and reconciled cleaned succeeds', () => {
  const plan = makeCleanupPlan({ originalDeploymentId: 'dep_1', resources: [{ resourceId: 'res-1', kind: 'container', deploymentIdLabel: 'dep_1' }] });
  const original = originalFor(plan);
  const auth = makeCleanupAuthorization({ plan, deploymentId: 'dep_cleanup_1', authorizationId: 'authz_cleanup_1' });
  const ctx: AppendContext = { authorization: auth, adapter: makeAdapter(), originalDeployment: original };
  let events = append([], makeCleanupRequestDraft({ deploymentId: 'dep_cleanup_1', plan, idempotencyKey: 'idem-cleanup-1' }), ctx).events;
  assert.equal(errorCode(appendDeploymentEvent(events, draft('cancel-requested', { reason: 'x', confirmedByHost: true }, T1), ctx)), 'EVENT_FIELD_NOT_APPLICABLE');
  events = append(events, authBoundDraft(auth, T1), { ...ctx, now: T1 }).events;
  events = append(events, draft('started', { startedAt: T2, writeAheadRef: 'wal-cleanup' }, T2), { ...ctx, now: T2 }).events;
  events = append(events, draft('step-started', { stepId: 'cs1', op: 'delete' }, T3), { ...ctx, now: T3 }).events;
  events = append(events, draft('step-succeeded', { stepId: 'cs1', op: 'delete' }, T4), ctx).events;
  events = append(events, draft('cleanup-succeeded', { removedIds: ['res-1'] }, T5), ctx).events;
  const projection = assertProjectionSchemas(events);
  assert.equal(projection.record.kind, 'cleanup');
  assert.equal(projection.record.status, 'succeeded');
  assert.deepEqual(projection.record.removedIds, ['res-1']);

  const reconciledPlan = makeCleanupPlan({ originalDeploymentId: 'dep_9', resources: [{ resourceId: 'res-9', kind: 'container', deploymentIdLabel: 'dep_9' }] });
  const reconciledOriginal = originalFor(reconciledPlan, 'unknown-orphan');
  const reconciledAuth = makeCleanupAuthorization({ plan: reconciledPlan, deploymentId: 'dep_cleanup_9', authorizationId: 'authz_cleanup_9' });
  const rctx: AppendContext = { authorization: reconciledAuth, adapter: makeAdapter(), originalDeployment: reconciledOriginal, evidence: { ev_clean: digest('clean') } };
  let rec = append([], makeCleanupRequestDraft({ deploymentId: 'dep_cleanup_9', plan: reconciledPlan, idempotencyKey: 'idem-cleanup-9' }), rctx).events;
  rec = append(rec, authBoundDraft(reconciledAuth, T1), { ...rctx, now: T1 }).events;
  rec = append(rec, draft('started', { startedAt: T2, writeAheadRef: 'wal-cleanup-9' }, T2), { ...rctx, now: T2 }).events;
  rec = append(rec, draft('in-doubt', { cause: 'lost-contact', timeoutMs: 1000 }, T3), rctx).events;
  rec = append(rec, draft('reconciled', { source: 'host-query', observedOutcome: 'cleaned', evidenceId: 'ev_clean' }, T5), rctx).events;
  const recProjection = assertProjectionSchemas(rec);
  assert.equal(recProjection.record.status, 'succeeded');
  assert.equal(recProjection.reconciliation.attempt.status, 'succeeded');
});

test('T12-extra rollback: requested field matrix, rollback target gate at requested/started and fail-closed without target', () => {
  const rollbackManifest = makeDeploymentManifest({ kind: 'rollback' });
  const validDraft = makeRollbackRequestDraft({ manifest: rollbackManifest });
  assert.equal(validDraft.type, 'requested');
  if (validDraft.type === 'requested' && validDraft.data.kind === 'rollback') {
    const withoutRollbackOf = { ...validDraft.data } as Record<string, unknown>;
    delete withoutRollbackOf.rollbackOf;
    assert.equal(errorCode(appendDeploymentEvent([], { ...validDraft, data: withoutRollbackOf as unknown as typeof validDraft.data })), 'INVALID_SCHEMA');
    assert.equal(errorCode(appendDeploymentEvent([], makeRollbackRequestDraft({ manifest: makeDeploymentManifest({ kind: 'deploy' }) }))), 'MANIFEST_DIGEST_MISMATCH');
    assert.equal(errorCode(appendDeploymentEvent([], validDraft, { rollbackTarget: { status: 'failed', effectiveOutcome: 'failed' } })), 'ROLLBACK_TARGET_NOT_ACTIVE');
  }

  const rollbackAuth = makeDeployAuthorization({
    kind: 'rollback', manifest: rollbackManifest, rollbackOf: 'dep_old', authorizationId: 'authz_rb', deploymentId: 'dep_rollback_1',
  });
  let events = append([], validDraft).events;
  events = append(events, authBoundDraft(rollbackAuth, T1), { now: T1, authorization: rollbackAuth, adapter: makeAdapter(), steps: deploySteps() }).events;
  const missingTarget = appendDeploymentEvent(events, draft('started', { startedAt: T2, writeAheadRef: 'wal-rb' }, T2), {
    now: T2, authorization: rollbackAuth, adapter: makeAdapter(), steps: deploySteps(),
  });
  assert.equal(errorCode(missingTarget), 'ROLLBACK_TARGET_NOT_ACTIVE');
  const failedTarget = appendDeploymentEvent(events, draft('started', { startedAt: T2, writeAheadRef: 'wal-rb' }, T2), {
    now: T2, authorization: rollbackAuth, adapter: makeAdapter(), steps: deploySteps(), rollbackTarget: { status: 'failed', effectiveOutcome: 'failed' },
  });
  assert.equal(errorCode(failedTarget), 'ROLLBACK_TARGET_NOT_ACTIVE');
  const started = appendDeploymentEvent(events, draft('started', { startedAt: T2, writeAheadRef: 'wal-rb' }, T2), {
    now: T2, authorization: rollbackAuth, adapter: makeAdapter(), steps: deploySteps(), rollbackTarget: { status: 'succeeded', effectiveOutcome: 'succeeded' },
  });
  assert.equal(started.ok, true);
});

test('SM-16b: projection rejects non-post-terminal events injected after terminal (PROJECTION_INVARIANT_VIOLATION)', () => {
  const auth = makeDeployAuthorization();
  let events = bootDeploy(auth);
  events = append(events, draft('remote-succeeded', { evidenceId: 'ev_ok', endpoints: ['https://app.example'], resourceIds: ['res-1'] }, T3), deployCtx(auth, { evidence: { ev_ok: digest('ok') } })).events;
  const last = events[events.length - 1]!;
  const forgedUnsigned = { seq: last.seq + 1, type: 'step-started' as const, at: T4, actor: requester, data: { stepId: 's1', op: 'write' }, prevEventDigest: last.eventDigest };
  const forged = { ...forgedUnsigned, eventDigest: computeEventDigest(forgedUnsigned) } as DeploymentEvent;
  assert.throws(() => projectDeployment([...events, forged]), /PROJECTION_INVARIANT_VIOLATION/);
});
