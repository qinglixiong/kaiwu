import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkAuthorizationRecord,
  checkExecutionEvidence,
  validateAuthorizationRecordSchema,
  validateExecutionEvidenceSchema,
} from '../src/validate.ts';

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);
const NOW = '2026-12-27T00:30:00Z';

function evidence(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: 'kaiwu.execution-evidence/1',
    evidenceId: 'ev-001',
    evidenceKind: 'test',
    subjectRef: 'kaiwu.demo.app',
    subjectVersion: '1.0.0',
    commitSha: SHA_A,
    result: 'passed',
    executedAt: '2026-12-27T00:10:00Z',
    commands: [{ command: 'npm test', status: 'passed', exitCode: 0, durationMs: 1200 }],
    ci: { provider: 'github-actions', runId: '123', headSha: SHA_A, result: 'passed' },
    unverified: [],
    ...overrides,
  };
}

function authorization(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: 'kaiwu.authorization-record/1',
    authorizationId: 'auth-001',
    action: 'production-deploy',
    actor: { kind: 'agent', id: 'agent-001' },
    approvedBy: { id: 'user-001', displayName: 'Product Owner' },
    scope: {
      resources: ['service:kaiwu-demo'],
      actions: ['deploy'],
      environment: 'production',
      target: 'prod-cluster',
    },
    grantedAt: '2026-12-27T00:00:00Z',
    expiresAt: '2026-12-27T01:00:00Z',
    reason: 'Release approved for the maintenance window',
    ...overrides,
  };
}

function codes(result: { readonly diagnostics: readonly { readonly code: string }[] }): string[] {
  return result.diagnostics.map((item) => item.code);
}

test('valid execution evidence and authorization records pass structural and semantic checks', () => {
  const ev = evidence();
  assert.equal(validateExecutionEvidenceSchema(ev).ok, true);
  const checkedEv = checkExecutionEvidence(ev);
  assert.equal(checkedEv.ok, true, JSON.stringify(checkedEv.diagnostics));

  const auth = authorization();
  assert.equal(validateAuthorizationRecordSchema(auth).ok, true);
  const checkedAuth = checkAuthorizationRecord(auth, { now: NOW });
  assert.equal(checkedAuth.ok, true, JSON.stringify(checkedAuth.diagnostics));
});

test('passed evidence without commit SHA, executedAt, or command results is rejected', () => {
  const noCommit = evidence();
  delete noCommit.commitSha;
  delete (noCommit.ci as Record<string, unknown>).headSha;
  assert.equal(checkExecutionEvidence(noCommit).ok, false);
  assert.ok(codes(checkExecutionEvidence(noCommit)).includes('INVALID_SCHEMA'));

  const noTime = evidence();
  delete noTime.executedAt;
  assert.equal(checkExecutionEvidence(noTime).ok, false);

  const noCommands = evidence({ commands: [] });
  assert.equal(checkExecutionEvidence(noCommands).ok, false);
  assert.ok(codes(checkExecutionEvidence(noCommands)).includes('INVALID_SCHEMA'));
});

test('CI passed without head SHA or without command results is rejected', () => {
  const ciWithoutHead = evidence({
    ci: { provider: 'github-actions', runId: '123', result: 'passed' },
  });
  const noHeadResult = checkExecutionEvidence(ciWithoutHead);
  assert.equal(noHeadResult.ok, false);
  assert.ok(codes(noHeadResult).includes('INVALID_SCHEMA'));

  const ciWithoutCommands = evidence({
    commands: [],
    ci: { provider: 'github-actions', runId: '123', headSha: SHA_A, result: 'passed' },
  });
  assert.equal(checkExecutionEvidence(ciWithoutCommands).ok, false);

  // A passed CI claim cannot borrow an unrelated commit SHA.
  const mismatch = checkExecutionEvidence(evidence({
    ci: { provider: 'github-actions', runId: '123', headSha: SHA_B, result: 'passed' },
  }));
  assert.equal(mismatch.ok, false);
  assert.ok(codes(mismatch).includes('CI_HEAD_SHA_MISMATCH'));

  // A passed CI claim with a failed command is rejected semantically.
  const failedCommand = checkExecutionEvidence(evidence({
    commands: [{ command: 'npm test', status: 'failed', exitCode: 1 }],
  }));
  assert.equal(failedCommand.ok, false);
  assert.ok(codes(failedCommand).includes('CI_COMMANDS_NOT_PASSED'));
  assert.ok(codes(failedCommand).includes('EVIDENCE_PASSED_WITH_NON_PASSED_COMMAND'));
});

test('command status and exit code must agree', () => {
  const inconsistent = checkExecutionEvidence(evidence({
    commands: [{ command: 'npm test', status: 'passed', exitCode: 2 }],
  }));
  assert.equal(inconsistent.ok, false);
  assert.ok(codes(inconsistent).includes('COMMAND_EXIT_CODE_INCONSISTENT'));

  const failedWithZero = checkExecutionEvidence(evidence({
    result: 'failed',
    ci: { provider: 'github-actions', runId: '123', headSha: SHA_A, result: 'failed' },
    commands: [{ command: 'npm test', status: 'failed', exitCode: 0 }],
  }));
  assert.equal(failedWithZero.ok, false);
  assert.ok(codes(failedWithZero).includes('COMMAND_EXIT_CODE_INCONSISTENT'));
});

test('failed evidence needs a failed command and cannot coexist with a passed CI result', () => {
  const failedWithoutCommand = checkExecutionEvidence(evidence({
    result: 'failed',
    ci: { provider: 'github-actions', runId: '123', headSha: SHA_A, result: 'failed' },
    commands: [{ command: 'npm test', status: 'passed', exitCode: 0 }],
  }));
  assert.equal(failedWithoutCommand.ok, false);
  assert.ok(codes(failedWithoutCommand).includes('FAILED_WITHOUT_FAILED_COMMAND'));

  const passedWithFailedCi = checkExecutionEvidence(evidence({
    ci: { provider: 'github-actions', runId: '123', headSha: SHA_A, result: 'failed' },
  }));
  assert.equal(passedWithFailedCi.ok, false);
  assert.ok(codes(passedWithFailedCi).includes('EVIDENCE_PASSED_WITH_FAILED_CI'));
});

test('authorization records missing approvedBy, scope, or time fields are rejected structurally', () => {
  for (const field of ['approvedBy', 'scope', 'grantedAt', 'expiresAt'] as const) {
    const record = authorization();
    delete record[field];
    const result = checkAuthorizationRecord(record, { now: NOW });
    assert.equal(result.ok, false, field);
    assert.ok(codes(result).includes('INVALID_SCHEMA'), field);
  }

  const emptyScope = authorization({ scope: { resources: [], actions: ['deploy'] } });
  assert.equal(checkAuthorizationRecord(emptyScope, { now: NOW }).ok, false);

  const noActions = authorization({ scope: { resources: ['service:kaiwu-demo'], actions: [] } });
  assert.equal(checkAuthorizationRecord(noActions, { now: NOW }).ok, false);

  const blankApprover = authorization({ approvedBy: { id: '   ' } });
  assert.equal(checkAuthorizationRecord(blankApprover, { now: NOW }).ok, false);
});

test('authorization window, expiry, revocation and self-approval rules are enforced', () => {
  const inverted = checkAuthorizationRecord(authorization({
    grantedAt: '2026-12-27T02:00:00Z',
    expiresAt: '2026-12-27T01:00:00Z',
  }), { now: NOW });
  assert.equal(inverted.ok, false);
  assert.ok(codes(inverted).includes('AUTHORIZATION_WINDOW_INVALID'));

  const expired = checkAuthorizationRecord(authorization(), { now: '2026-12-27T01:00:00Z' });
  assert.equal(expired.ok, false);
  assert.ok(codes(expired).includes('AUTHORIZATION_EXPIRED'));

  const notYetValid = checkAuthorizationRecord(authorization(), { now: '2026-12-26T23:59:59Z' });
  assert.equal(notYetValid.ok, false);
  assert.ok(codes(notYetValid).includes('AUTHORIZATION_NOT_YET_VALID'));

  const selfApproved = checkAuthorizationRecord(authorization({
    actor: { kind: 'agent', id: 'user-001' },
  }), { now: NOW });
  assert.equal(selfApproved.ok, false);
  assert.ok(codes(selfApproved).includes('SELF_APPROVAL_FORBIDDEN'));

  const humanSelf = checkAuthorizationRecord(authorization({
    actor: { kind: 'human', id: 'user-001' },
  }), { now: NOW });
  assert.equal(humanSelf.ok, true, JSON.stringify(humanSelf.diagnostics));

  const revoked = checkAuthorizationRecord(authorization({
    revokedAt: '2026-12-27T00:20:00Z',
    revocationReason: 'Release cancelled',
  }), { now: NOW });
  assert.equal(revoked.ok, false);
  assert.ok(codes(revoked).includes('AUTHORIZATION_REVOKED'));

  const revocationBeforeGrant = checkAuthorizationRecord(authorization({
    revokedAt: '2026-12-26T23:00:00Z',
  }), { now: NOW });
  assert.equal(revocationBeforeGrant.ok, false);
  assert.ok(codes(revocationBeforeGrant).includes('AUTHORIZATION_REVOCATION_INVALID'));
});
