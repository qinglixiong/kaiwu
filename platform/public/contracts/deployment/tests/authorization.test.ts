import test from 'node:test';
import assert from 'node:assert/strict';
import type { DeploymentAuthorization, DeployAdapterDescriptor } from '../src/index.ts';
import {
  appendDeploymentEvent,
  authorizeCleanupExecution,
  authorizeDeploymentRequest,
  checkStepAuthorization,
  projectDeployment as project,
  validateDeployAdapterDescriptor,
  validateDeploymentAuthorization,
  validateRollbackTarget,
} from '../src/index.ts';
import {
  AFTER_EXPIRY,
  EXPIRES,
  T0,
  T1,
  T2,
  T3,
  T4,
  T5,
  T6,
  adapterRef,
  appendOk,
  authBoundDraft,
  createdResources,
  deploySteps,
  digest,
  draft,
  errorCode,
  errorCodes,
  human,
  makeAdapter,
  makeCleanupAuthorization,
  makeCleanupPlan,
  makeDeployAuthorization,
  makeDeployRequestDraft,
  makeDeploymentManifest,
  requester,
  target,
} from './helpers.ts';

function adapterWithAdmin(): DeployAdapterDescriptor {
  const base = makeAdapter();
  return makeAdapter({
    permissionCatalog: [...base.permissionCatalog, { id: 'admin', destructive: false, scope: 'deployment' }],
    credentialRequirements: [{ name: 'api-token', forPermissions: ['write', 'read', 'delete', 'admin'] }],
  });
}

function requestInputFromDraft(input: ReturnType<typeof makeDeployRequestDraft>) {
  assert.equal(input.type, 'requested');
  const data = input.data;
  assert.equal(data.kind, 'deploy');
  return {
    kind: 'deploy' as const,
    deploymentId: data.deploymentId,
    target: data.target,
    environment: data.environment,
    adapter: data.adapter,
    releaseId: data.releaseId,
    releaseManifestDigest: data.releaseManifestDigest,
    deploymentManifestDigest: data.deploymentManifestDigest,
    stepPlanDigest: deployStepsDigest(),
  };
}

function deployStepsDigest() {
  // helper uses the same digest rule as authorization binding
  return makeDeployAuthorization().binding.stepPlanDigest;
}

function startedStream(auth: DeploymentAuthorization, options: { now?: string; expiresAt?: string } = {}) {
  let events: ReturnType<typeof appendOk>['events'] = [];
  events = appendOk(appendDeploymentEvent(events, makeDeployRequestDraft(), { now: T0 })).events;
  events = appendOk(appendDeploymentEvent(events, authBoundDraft(auth, T1), { now: T1, authorization: auth, adapter: makeAdapter(), steps: deploySteps() })).events;
  events = appendOk(appendDeploymentEvent(events, draft('started', { startedAt: T2, writeAheadRef: 'wal-1' }, T2), {
    now: options.now ?? T2,
    authorization: auth,
    adapter: makeAdapter(),
    steps: deploySteps(),
  })).events;
  return events;
}

test('TA-01: authorization expired before start is rejected without any host call', () => {
  const auth = makeDeployAuthorization({ expiresAt: '2026-12-27T10:30:00.000Z', approvalExpiresAt: '2026-12-27T10:30:00.000Z' });
  const result = validateDeploymentAuthorization(auth, { now: '2026-12-27T11:00:00.000Z' });
  assert.equal(errorCode(result), 'AUTH_EXPIRED');
  const events = startedStream(auth); // start at T2 is still valid
  const startedAtAfter = appendDeploymentEvent(events, draft('step-started', { stepId: 's1', op: 'write' }, '2026-12-27T10:31:00.000Z'), {
    now: '2026-12-27T10:31:00.000Z', authorization: auth, adapter: makeAdapter(), steps: deploySteps(),
  });
  assert.equal(errorCode(startedAtAfter), 'AUTH_EXPIRED');
});

test('TA-02: revoked authorization fails every subsequent step and fails the started attempt', () => {
  const auth = makeDeployAuthorization();
  let events = startedStream(auth);
  events = appendOk(appendDeploymentEvent(events, draft('step-started', { stepId: 's1', op: 'write' }, T2), {
    now: T2, authorization: auth, adapter: makeAdapter(), steps: deploySteps(),
  })).events;
  events = appendOk(appendDeploymentEvent(events, draft('step-succeeded', { stepId: 's1', op: 'write' }, T3))).events;
  const revoked: DeploymentAuthorization = { ...auth, revokedAt: T4, revocationReason: 'operator stop' };
  const stepCheck = checkStepAuthorization(revoked, deploySteps()[1]!, { now: T4, adapter: makeAdapter(), expectedSteps: deploySteps() });
  assert.equal(errorCode(stepCheck), 'AUTH_REVOKED');
  const stepAppend = appendDeploymentEvent(events, draft('step-started', { stepId: 's2', op: 'write' }, T4), {
    now: T4, authorization: revoked, adapter: makeAdapter(), steps: deploySteps(),
  });
  assert.equal(errorCode(stepAppend), 'AUTH_REVOKED');
  const invalid = appendOk(appendDeploymentEvent(events, draft('authorization-invalid', { reason: 'revoked' }, T5), { now: T5 }));
  const { record } = project(invalid.events);
  assert.equal(record.status, 'failed');
  assert.equal(record.terminalReason, 'AUTH_REVOKED');
});

test('TA-03: authorization scope escalation beyond signed target/environment/deployment is rejected', () => {
  const auth = makeDeployAuthorization();
  const input = requestInputFromDraft(makeDeployRequestDraft());
  assert.equal(errorCode(authorizeDeploymentRequest(auth, { ...input, environment: 'production' }, { now: T1 })), 'AUTH_SCOPE_MISMATCH');
  assert.equal(errorCode(authorizeDeploymentRequest(auth, { ...input, deploymentId: 'dep_2' }, { now: T1 })), 'AUTH_BINDING_MISMATCH');
  assert.equal(errorCode(authorizeDeploymentRequest(auth, { ...input, target: target({ executionTargetId: 'exec-2' }) }, { now: T1 })), 'AUTH_SCOPE_MISMATCH');
  assert.equal(errorCode(authorizeDeploymentRequest(auth, { ...input, adapter: adapterRef({ version: '2.0.0' }) }, { now: T1 })), 'AUTH_SCOPE_MISMATCH');
  assert.equal(authorizeDeploymentRequest(auth, input, { now: T1 }).ok, true);
});

test('TA-04: step operation outside signed permissions is rejected (OP_NOT_AUTHORIZED)', () => {
  const auth = makeDeployAuthorization({ permissions: ['write', 'read'] });
  const result = checkStepAuthorization(auth, { stepId: 's2', op: 'admin' }, { now: T1, adapter: adapterWithAdmin() });
  assert.equal(errorCode(result), 'OP_NOT_AUTHORIZED');
});

test('TA-05: destructive operation only in permissions but not destructiveOps is rejected', () => {
  const auth = makeDeployAuthorization({ permissions: ['write', 'delete'], destructiveOps: [] });
  const result = checkStepAuthorization(auth, { stepId: 'cs1', op: 'delete', resourceId: 'res-1' }, { now: T1, adapter: makeAdapter() });
  assert.equal(errorCode(result), 'OP_DESTRUCTIVE_NOT_GRANTED');
});

test('TA-06: stepPlanDigest mismatch between actual steps and signed binding is rejected', () => {
  const auth = makeDeployAuthorization();
  const changedSteps = [...deploySteps(), { stepId: 's3', op: 'write' }];
  const result = checkStepAuthorization(auth, deploySteps()[0]!, { now: T1, adapter: makeAdapter(), expectedSteps: changedSteps });
  assert.equal(errorCode(result), 'STEP_PLAN_MISMATCH');
});

test('TA-07: operation unknown to the adapter permission catalog is rejected', () => {
  const auth = makeDeployAuthorization();
  const result = checkStepAuthorization(auth, { stepId: 's1', op: 'mystery-op' }, { now: T1, adapter: makeAdapter() });
  assert.equal(errorCode(result), 'UNKNOWN_PERMISSION');
});

test('TA-08: rollback request cannot reuse the original deploy authorization', () => {
  const auth = makeDeployAuthorization();
  const input = requestInputFromDraft(makeDeployRequestDraft());
  const rollbackRequest = {
    ...input,
    kind: 'rollback' as const,
    rollbackOf: 'dep_old',
  };
  assert.equal(errorCode(authorizeDeploymentRequest(auth, rollbackRequest, { now: T1 })), 'AUTH_BINDING_MISMATCH');
});

test('TA-09: rollback target must be succeeded (status or effectiveOutcome)', () => {
  assert.equal(errorCode(validateRollbackTarget({ status: 'failed', effectiveOutcome: 'failed' })), 'ROLLBACK_TARGET_NOT_ACTIVE');
  assert.equal(validateRollbackTarget({ status: 'succeeded', effectiveOutcome: 'succeeded' }).ok, true);
  const rollbackAuth = makeDeployAuthorization({ kind: 'rollback', rollbackOf: 'dep_old', authorizationId: 'authz_rb_1', deploymentId: 'dep_rb_1', permissions: ['write'], destructiveOps: [] });
  const failedTarget = checkStepAuthorization(rollbackAuth, deploySteps()[0]!, {
    now: T1, adapter: makeAdapter(), expectedSteps: deploySteps(), rollbackTarget: { status: 'failed', effectiveOutcome: 'failed' },
  });
  assert.equal(errorCode(failedTarget), 'ROLLBACK_TARGET_NOT_ACTIVE');
  assert.equal(checkStepAuthorization(rollbackAuth, deploySteps()[0]!, {
    now: T1, adapter: makeAdapter(), expectedSteps: deploySteps(), rollbackTarget: { status: 'succeeded', effectiveOutcome: 'succeeded' },
  }).ok, true);
});

test('TA-10: cleanup plan resource outside original createdResourceIds is rejected', () => {
  const plan = makeCleanupPlan({
    resources: [
      { resourceId: 'res-1', kind: 'container', deploymentIdLabel: 'dep_1' },
      { resourceId: 'res-2', kind: 'container', deploymentIdLabel: 'dep_1' },
    ],
  });
  const auth = makeCleanupAuthorization({ plan });
  const result = authorizeCleanupExecution(plan, auth, {
    now: T1,
    adapter: makeAdapter(),
    original: {
      deploymentId: 'dep_1',
      terminalStatus: 'failed',
      terminalEventDigest: plan.cleanupOf.terminalEventDigest,
      deploymentManifestDigest: plan.cleanupOf.deploymentManifestDigest,
      createdResources: createdResources('dep_1', ['res-1']),
    },
  });
  assert.ok(errorCodes(result).includes('RESOURCE_NOT_OWNED_BY_DEPLOYMENT'));
});

test('TA-11: deployment authorization without cleanup.onFailure preauthorization cannot authorize cleanup', () => {
  const parent = makeDeployAuthorization({ cleanup: { onFailure: false } });
  const plan = makeCleanupPlan({ originalDeploymentId: 'dep_1' });
  const derived = makeCleanupAuthorization({ plan, preauthorizedBy: parent.authorizationId });
  const validated = validateDeploymentAuthorization(derived, { now: T3, parentAuthorization: parent });
  assert.ok(errorCodes(validated).includes('CLEANUP_NOT_AUTHORIZED'));
});

test('TA-12: execution-time privilege escalation is blocked with PRIVILEGE_ESCALATION_BLOCKED', () => {
  const auth = makeDeployAuthorization({ permissions: ['write'] });
  const result = checkStepAuthorization(auth, { stepId: 's2', op: 'admin' }, {
    now: T2, adapter: adapterWithAdmin(), expectedSteps: deploySteps(), executing: true,
  });
  assert.equal(errorCode(result), 'PRIVILEGE_ESCALATION_BLOCKED');

  const events = startedStream(auth);
  const failed = appendOk(appendDeploymentEvent(events, draft('validation-failed', { code: 'PRIVILEGE_ESCALATION_BLOCKED', message: 'op admin not signed' }, T3), { now: T3 }));
  assert.equal(project(failed.events).record.status, 'failed');
  assert.equal(project(failed.events).record.terminalReason, 'PRIVILEGE_ESCALATION_BLOCKED');
});

test('TA-13: reauthorization uses a new authorizationId/binding digest and old auth cannot bind the new deployment', () => {
  const oldAuth = makeDeployAuthorization();
  const newAuth = makeDeployAuthorization({
    authorizationId: 'authz_deploy_2',
    deploymentId: 'dep_2',
    permissions: ['write', 'read', 'admin'],
    reauthorizationOf: oldAuth.authorizationId,
  });
  assert.notEqual(newAuth.binding.bindingDigest, oldAuth.binding.bindingDigest);
  assert.equal(validateDeploymentAuthorization(newAuth, { now: T2 }).ok, true);
  const oldForNew = authorizeDeploymentRequest(oldAuth, {
    ...requestInputFromDraft(makeDeployRequestDraft({ deploymentId: 'dep_2' })),
    stepPlanDigest: newAuth.binding.stepPlanDigest,
  }, { now: T2 });
  assert.equal(errorCode(oldForNew), 'AUTH_BINDING_MISMATCH');
});

test('TA-14: permissions can be reduced relative to plan ops as long as every executed op is covered', () => {
  const readOnlyStepAuth = makeDeployAuthorization({ permissions: ['write'], destructiveOps: [] });
  assert.equal(checkStepAuthorization(readOnlyStepAuth, deploySteps()[0]!, { now: T1, adapter: makeAdapter(), expectedSteps: deploySteps() }).ok, true);
  const missingRead = checkStepAuthorization(readOnlyStepAuth, { stepId: 's2', op: 'read' }, { now: T1, adapter: makeAdapter() });
  assert.equal(errorCode(missingRead), 'OP_NOT_AUTHORIZED');
});

test('TA-15: authorization expiring after one step stops the next step and fails the attempt with AUTH_EXPIRED', () => {
  const auth = makeDeployAuthorization({ expiresAt: '2026-12-27T10:02:30.000Z', approvalExpiresAt: '2026-12-27T10:02:30.000Z' });
  let events = startedStream(auth);
  events = appendOk(appendDeploymentEvent(events, draft('step-started', { stepId: 's1', op: 'write' }, T2), {
    now: T2, authorization: auth, adapter: makeAdapter(), steps: deploySteps(),
  })).events;
  events = appendOk(appendDeploymentEvent(events, draft('step-succeeded', { stepId: 's1', op: 'write' }, T3), { now: T3 })).events;
  const next = appendDeploymentEvent(events, draft('step-started', { stepId: 's2', op: 'write' }, T4), {
    now: T4, authorization: auth, adapter: makeAdapter(), steps: deploySteps(),
  });
  assert.equal(errorCode(next), 'AUTH_EXPIRED');
  const invalid = appendOk(appendDeploymentEvent(events, draft('authorization-invalid', { reason: 'expired' }, T4), { now: T4 }));
  assert.equal(project(invalid.events).record.status, 'failed');
  assert.equal(project(invalid.events).record.terminalReason, 'AUTH_EXPIRED');
});

test('TA-16: adapter permission ids are unique and every permission has credential coverage', () => {
  const adapter = makeAdapter();
  assert.equal(validateDeployAdapterDescriptor(adapter).ok, true);
  const uncovered = makeAdapter({ credentialRequirements: [{ name: 'token', forPermissions: ['write'] }] });
  assert.ok(errorCodes(validateDeployAdapterDescriptor(uncovered)).includes('CREDENTIAL_COVERAGE_MISSING'));
  const duplicate = makeAdapter({
    permissionCatalog: [{ id: 'write', destructive: false, scope: 'deployment' }, { id: 'write', destructive: false, scope: 'deployment' }],
    credentialRequirements: [{ name: 'token', forPermissions: ['write'] }],
  });
  assert.ok(errorCodes(validateDeployAdapterDescriptor(duplicate)).includes('DUPLICATE_PERMISSION_ID'));
});

test('TA-17: independent cleanup authorization carries no deployment fields and must bind cleanupPlanDigest', () => {
  const auth = makeCleanupAuthorization();
  assert.equal(validateDeploymentAuthorization(auth, { now: T1 }).ok, true);
  const noPlanDigest = JSON.parse(JSON.stringify(auth)) as DeploymentAuthorization;
  delete (noPlanDigest.binding as unknown as Record<string, unknown>).cleanupPlanDigest;
  assert.equal(errorCode(validateDeploymentAuthorization(noPlanDigest, { now: T1 })), 'INVALID_SCHEMA');
  const withDeployField = JSON.parse(JSON.stringify(auth)) as DeploymentAuthorization;
  (withDeployField.binding as unknown as Record<string, unknown>).deploymentManifestDigest = digest('x');
  assert.equal(errorCode(validateDeploymentAuthorization(withDeployField, { now: T1 })), 'EVENT_FIELD_NOT_APPLICABLE');
  assert.equal(errorCodes(validateDeploymentAuthorization(null, { now: T1 }))[0], 'INVALID_SCHEMA');
});

function parentWithCleanup(cleanupExpiresAt: string, bindingExpiresAt = EXPIRES) {
  return makeDeployAuthorization({
    deploymentId: 'dep_1',
    expiresAt: bindingExpiresAt,
    approvalExpiresAt: bindingExpiresAt,
    cleanup: { onFailure: true, scope: 'created-by-this-deployment', permissions: ['delete'], destructiveOps: ['delete'], expiresAt: cleanupExpiresAt },
  });
}

test('TA-18: derived cleanup stops once the parent cleanup clause or parent authorization expires/revokes', () => {
  const parent = parentWithCleanup('2026-12-27T10:04:00.000Z', '2026-12-27T10:06:00.000Z');
  const plan = makeCleanupPlan({ originalDeploymentId: 'dep_1' });
  const derived = makeCleanupAuthorization({ plan, preauthorizedBy: parent.authorizationId, expiresAt: '2026-12-27T10:03:00.000Z' });
  assert.equal(validateDeploymentAuthorization(derived, { now: T3, parentAuthorization: parent }).ok, true);
  assert.equal(errorCode(validateDeploymentAuthorization(derived, { now: '2026-12-27T10:04:30.000Z', parentAuthorization: parent })), 'AUTH_EXPIRED');
  const revokedParent: DeploymentAuthorization = { ...parent, revokedAt: T3 };
  assert.equal(errorCode(validateDeploymentAuthorization(derived, { now: T4, parentAuthorization: revokedParent })), 'AUTH_REVOKED');
});

test('TA-19: cleanup execution enforces ownership, permissions and destructive-op grants', () => {
  const plan = makeCleanupPlan({ resources: [{ resourceId: 'res-1', kind: 'container', deploymentIdLabel: 'dep_1' }] });
  const original = {
    deploymentId: 'dep_1',
    terminalStatus: 'failed',
    terminalEventDigest: plan.cleanupOf.terminalEventDigest,
    deploymentManifestDigest: plan.cleanupOf.deploymentManifestDigest,
    createdResources: createdResources('dep_1', ['res-1']),
  };
  const noDeleteGrant = makeCleanupAuthorization({ plan, permissions: ['read'], destructiveOps: [] });
  const block = authorizeCleanupExecution(plan, noDeleteGrant, { now: T1, adapter: makeAdapter(), original });
  assert.ok(errorCodes(block).includes('OP_DESTRUCTIVE_NOT_GRANTED'));

  const nonDestructivePlan = makeCleanupPlan({
    resources: [{ resourceId: 'res-1', kind: 'container', deploymentIdLabel: 'dep_1' }],
    steps: [{ stepId: 'cs1', op: 'read', resourceId: 'res-1' }],
  });
  const noReadGrant = makeCleanupAuthorization({
    plan: nonDestructivePlan,
    permissions: ['write'],
    destructiveOps: ['delete'],
  });
  const unauth = authorizeCleanupExecution(nonDestructivePlan, noReadGrant, { now: T1, adapter: makeAdapter(), original });
  assert.ok(errorCodes(unauth).includes('OP_NOT_AUTHORIZED'));
  assert.equal(human.id, 'approver-1');
  assert.equal(requester.id, 'agent-1');
  assert.equal(AFTER_EXPIRY > EXPIRES, true);
});

test('TA-20: parent revocation/expiry blocks derived cleanup execution boundaries', () => {
  const parent = parentWithCleanup('2026-12-27T10:04:00.000Z', '2026-12-27T10:06:00.000Z');
  const plan = makeCleanupPlan({ originalDeploymentId: 'dep_1' });
  const derived = makeCleanupAuthorization({ plan, preauthorizedBy: parent.authorizationId, expiresAt: '2026-12-27T10:03:00.000Z' });
  const step = plan.steps[0]!;
  const revokedParent: DeploymentAuthorization = { ...parent, revokedAt: T2 };
  const revoked = checkStepAuthorization(derived, step, {
    now: T3, parentAuthorization: revokedParent, adapter: makeAdapter(), expectedSteps: plan.steps, cleanupPlan: plan,
  });
  assert.equal(errorCode(revoked), 'AUTH_REVOKED');
  const expired = checkStepAuthorization(derived, step, {
    now: '2026-12-27T10:04:30.000Z', parentAuthorization: parent, adapter: makeAdapter(), expectedSteps: plan.steps, cleanupPlan: plan,
  });
  assert.equal(errorCode(expired), 'AUTH_EXPIRED');
});

test('TA-21: cleanup preauthorization expiry must never exceed its parent binding/cleanup clause', () => {
  const badParent = parentWithCleanup('2026-12-27T10:07:00.000Z', '2026-12-27T10:06:00.000Z');
  assert.ok(errorCodes(validateDeploymentAuthorization(badParent, { now: T1 })).includes('CLEANUP_PREAUTH_EXPIRES_AFTER_PARENT'));

  const parent = parentWithCleanup('2026-12-27T10:04:00.000Z', '2026-12-27T10:06:00.000Z');
  const plan = makeCleanupPlan({ originalDeploymentId: 'dep_1' });
  const tooLong = makeCleanupAuthorization({ plan, preauthorizedBy: parent.authorizationId, expiresAt: '2026-12-27T10:05:00.000Z' });
  const result = validateDeploymentAuthorization(tooLong, { now: T3, parentAuthorization: parent });
  assert.ok(errorCodes(result).includes('CLEANUP_PREAUTH_EXPIRES_AFTER_PARENT'));
  assert.equal(T5 < T6, true);
  assert.equal(makeDeploymentManifest().environment, 'staging');
});
