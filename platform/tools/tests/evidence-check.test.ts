import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');
const CLI = path.join(REPO_ROOT, 'platform/tools/evidence-check.ts');
const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);

interface RunResult {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

function run(args: string[], input?: string): RunResult {
  const result = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', ...(input === undefined ? {} : { input }) });
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

function evidence(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: 'kaiwu.execution-evidence/1',
    evidenceId: 'ev-cli-001',
    evidenceKind: 'test',
    subjectRef: 'kaiwu.demo.app',
    subjectVersion: '1.0.0',
    commitSha: SHA_A,
    result: 'passed',
    executedAt: '2026-12-27T00:10:00Z',
    commands: [{ command: 'npm test', status: 'passed', exitCode: 0 }],
    ci: { provider: 'github-actions', runId: '123', headSha: SHA_A, result: 'passed' },
    unverified: [],
    ...overrides,
  };
}

function authorization(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: 'kaiwu.authorization-record/1',
    authorizationId: 'auth-cli-001',
    action: 'production-deploy',
    actor: { kind: 'agent', id: 'agent-001' },
    approvedBy: { id: 'user-001' },
    scope: { resources: ['service:kaiwu-demo'], actions: ['deploy'], environment: 'production' },
    grantedAt: '2026-12-27T00:00:00Z',
    expiresAt: '2026-12-27T01:00:00Z',
    ...overrides,
  };
}

async function withTemp(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(path.join(tmpdir(), 'kaiwu-evidence-check-'));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function parseReport(runResult: RunResult): Record<string, unknown> {
  return JSON.parse(runResult.stdout) as Record<string, unknown>;
}

test('valid evidence and authorization records exit 0 with a machine-readable report', async () => {
  await withTemp(async (dir) => {
    const evidenceFile = path.join(dir, 'evidence.json');
    await writeFile(evidenceFile, JSON.stringify(evidence(), null, 2));
    const okEvidence = run([evidenceFile, '--json']);
    assert.equal(okEvidence.status, 0, okEvidence.stdout + okEvidence.stderr);
    const report = parseReport(okEvidence);
    assert.equal(report.schema, 'kaiwu.evidence-check/1');
    assert.equal(report.ok, true);
    assert.equal(report.kind, 'execution-evidence');
    assert.deepEqual(report.diagnostics, []);

    const authFile = path.join(dir, 'auth.json');
    await writeFile(authFile, JSON.stringify(authorization(), null, 2));
    const okAuth = run([authFile, '--json', '--now', '2026-12-27T00:30:00Z']);
    assert.equal(okAuth.status, 0, okAuth.stdout + okAuth.stderr);
    assert.equal(parseReport(okAuth).kind, 'authorization-record');
  });
});

test('CI passed without head SHA or command results is rejected with exit 1', async () => {
  await withTemp(async (dir) => {
    const noHead = path.join(dir, 'no-head.json');
    await writeFile(noHead, JSON.stringify(evidence({ ci: { provider: 'github-actions', runId: '123', result: 'passed' } })));
    const rejectedHead = run([noHead, '--json']);
    assert.equal(rejectedHead.status, 1, rejectedHead.stdout + rejectedHead.stderr);
    const headReport = parseReport(rejectedHead);
    assert.equal(headReport.ok, false);
    assert.ok((headReport.diagnostics as Array<{ code: string }>).length > 0);

    const noCommands = path.join(dir, 'no-commands.json');
    await writeFile(noCommands, JSON.stringify(evidence({ commands: [] })));
    assert.equal(run([noCommands, '--json']).status, 1);

    const mismatch = path.join(dir, 'mismatch.json');
    await writeFile(mismatch, JSON.stringify(evidence({ ci: { provider: 'github-actions', runId: '123', headSha: SHA_B, result: 'passed' } })));
    const mismatchRun = run([mismatch, '--json']);
    assert.equal(mismatchRun.status, 1);
    assert.ok((parseReport(mismatchRun).diagnostics as Array<{ code: string }>).some((item) => item.code === 'CI_HEAD_SHA_MISMATCH'));
  });
});

test('authorization records missing approvedBy/scope/time or expired are rejected', async () => {
  await withTemp(async (dir) => {
    const missingApprover = authorization();
    delete missingApprover.approvedBy;
    const missingFile = path.join(dir, 'missing-approver.json');
    await writeFile(missingFile, JSON.stringify(missingApprover));
    const missingRun = run([missingFile, '--json', '--now', '2026-12-27T00:30:00Z']);
    assert.equal(missingRun.status, 1);
    assert.ok((parseReport(missingRun).diagnostics as Array<{ code: string }>).some((item) => item.code === 'INVALID_SCHEMA'));

    const expiredFile = path.join(dir, 'expired.json');
    await writeFile(expiredFile, JSON.stringify(authorization()));
    const expiredRun = run([expiredFile, '--json', '--now', '2026-12-27T01:00:00Z']);
    assert.equal(expiredRun.status, 1);
    assert.ok((parseReport(expiredRun).diagnostics as Array<{ code: string }>).some((item) => item.code === 'AUTHORIZATION_EXPIRED'));
  });
});

test('input and usage errors use exit 2 while unknown schemas are validation failures', async () => {
  await withTemp(async (dir) => {
    const missing = run([path.join(dir, 'does-not-exist.json'), '--json']);
    assert.equal(missing.status, 2);
    assert.equal((parseReport(missing).error as { code: string }).code, 'INPUT_READ_FAILED');

    const invalidJson = path.join(dir, 'invalid.json');
    await writeFile(invalidJson, '{ not json');
    const invalid = run([invalidJson, '--json']);
    assert.equal(invalid.status, 2);
    assert.equal((parseReport(invalid).error as { code: string }).code, 'INPUT_INVALID_JSON');

    const unknown = path.join(dir, 'unknown.json');
    await writeFile(unknown, JSON.stringify({ schema: 'kaiwu.unknown/1' }));
    const unknownRun = run([unknown, '--json']);
    assert.equal(unknownRun.status, 1);
    assert.ok((parseReport(unknownRun).diagnostics as Array<{ code: string }>).some((item) => item.code === 'UNKNOWN_RECORD_SCHEMA'));

    const badFlag = run(['--unknown-flag']);
    assert.equal(badFlag.status, 2);
    assert.match(badFlag.stderr, /未知参数/);

    const badNow = run([path.join(dir, 'unknown.json'), '--now', 'not-a-time']);
    assert.equal(badNow.status, 2);
    assert.match(badNow.stderr, /--now/);

    const help = run(['--help']);
    assert.equal(help.status, 0);
    assert.match(help.stdout, /evidence-check/);
  });
});

test('stdin input and human-readable output work without touching files', async () => {
  const stdin = run(['-', '--json'], JSON.stringify(evidence()));
  assert.equal(stdin.status, 0, stdin.stdout + stdin.stderr);
  assert.equal(parseReport(stdin).ok, true);

  await withTemp(async (dir) => {
    const valid = path.join(dir, 'valid.json');
    await writeFile(valid, JSON.stringify(evidence()));
    const humanOk = run([valid]);
    assert.equal(humanOk.status, 0);
    assert.match(humanOk.stdout, /通过/);
    assert.equal(humanOk.stderr, '');

    const invalid = path.join(dir, 'invalid-evidence.json');
    await writeFile(invalid, JSON.stringify(evidence({ commands: [] })));
    const humanBad = run([invalid]);
    assert.equal(humanBad.status, 1);
    assert.equal(humanBad.stdout, '');
    assert.match(humanBad.stderr, /失败/);
  });
});
