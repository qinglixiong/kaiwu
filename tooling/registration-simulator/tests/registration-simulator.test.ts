import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createFakeClock, createFakeIdGenerator, createFakeOidcVerifier, createFakeGitHubAppPort,
  createFakeGitHubRepositoryPort, createFakeCatalogPublisher,
} from '../src/fake-ports.ts';
import type {
  FakeCatalogPublisher, FakeGitHubAppPort, FakeGitHubRepositoryPort,
} from '../src/fake-ports.ts';
import { createMemoryStore } from '../src/store.ts';
import { TEST_ROOTS } from '../../../platform/tools/test-scope.ts';
import { createRegistrationEngine, FIXED_DECLARATION_PATH } from '../src/registration-engine.ts';
import type { RegistrationEngine, SimulatorEvent, SimulatorSnapshot } from '../src/registration-engine.ts';
import { DEFAULT_POLICY } from '../src/oidc-policy.ts';
import { isVendored } from '../../../platform/tools/vendored.ts';
import type { OidcPolicy } from '../src/oidc-policy.ts';
import type {
  Clock, EngineOutcome, IdGenerator, MemoryStore, OidcVerifier, RepositoryDeclarationSnapshot,
} from '../src/types.ts';
import type {
  GitHubInstallationGrant,
  ProjectDeclaration,
  RegistrationIntentRequest,
  RepositoryFacts,
  VerificationAttempt,
  WebhookDelivery,
  WorkflowIdentity,
} from '../../shared/contract-types.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(HERE, '../../shared/fixtures/developer-platform');
const STAGE2 = path.join(FIXTURES, 'stage2');
const read = <T = unknown>(p: string): T => JSON.parse(fs.readFileSync(p, 'utf8')) as T;
const sha40 = 'f2eaae8f896b83d2291ca59b6b226039eaa7781d';
const newSha40 = 'a'.repeat(40);

interface SetupOverrides {
  startIso?: string;
  identity?: Partial<WorkflowIdentity> & Record<string, unknown>;
  grant?: Partial<GitHubInstallationGrant> & Record<string, unknown>;
  facts?: Partial<RepositoryFacts> & Record<string, unknown>;
  declaration?: Partial<ProjectDeclaration> & Record<string, unknown>;
  grants?: Iterable<[number, GitHubInstallationGrant]>;
  factsByRepo?: Iterable<[number, RepositoryFacts]>;
  publishFail?: boolean;
  store?: MemoryStore;
  policy?: OidcPolicy;
}
interface SubmitOptions {
  request?: RegistrationIntentRequest;
  tokenHandle?: string;
  idempotencyKey?: string;
  instanceId?: string;
}
interface SetupPorts {
  clock: Clock;
  idGenerator: IdGenerator;
  oidc: OidcVerifier;
  app: FakeGitHubAppPort;
  repo: FakeGitHubRepositoryPort;
  publisher: FakeCatalogPublisher;
}
interface SetupResult {
  clock: Clock;
  ids: IdGenerator;
  identity: WorkflowIdentity;
  grant: GitHubInstallationGrant;
  facts: RepositoryFacts;
  declaration: ProjectDeclaration;
  tokens: Map<string, WorkflowIdentity>;
  grants: Map<number, GitHubInstallationGrant>;
  factsByRepo: Map<number, RepositoryFacts>;
  declarations: Map<string, RepositoryDeclarationSnapshot>;
  branchHeads: Map<number, string>;
  expectedInstallations: Map<number, number>;
  ports: SetupPorts;
  store: MemoryStore;
  engine: RegistrationEngine;
  actor: { instanceId: string; role: string };
  request: RegistrationIntentRequest;
  submit: (opt?: SubmitOptions) => EngineOutcome;
  run: (opt?: SubmitOptions) => { intent: EngineOutcome; result: EngineOutcome; snapshot: SimulatorSnapshot };
}

function setup(over: SetupOverrides = {}): SetupResult {
  const clock = createFakeClock(over.startIso ?? '2026-12-25T00:00:00Z');
  const ids = createFakeIdGenerator('sim');
  const identity: WorkflowIdentity = { ...read<WorkflowIdentity>(path.join(STAGE2, 'workflow-identity.json')), ...(over.identity ?? {}) };
  const grant: GitHubInstallationGrant = { ...read<GitHubInstallationGrant>(path.join(STAGE2, 'github-installation-grant.json')), ...(over.grant ?? {}) };
  const facts: RepositoryFacts = { ...read<RepositoryFacts>(path.join(STAGE2, 'repository-facts.json')), ...(over.facts ?? {}) };
  const declaration: ProjectDeclaration = { ...read<ProjectDeclaration>(path.join(FIXTURES, 'projects/public-opt-in.json')), ...(over.declaration ?? {}) };
  const tokens = new Map<string, WorkflowIdentity>([['oidc-handle-1', identity]]);
  const grants = new Map<number, GitHubInstallationGrant>([[1001, grant]]);
  for (const [k, v] of over.grants ?? []) grants.set(k, v);
  const factsByRepo = new Map<number, RepositoryFacts>([[1001, facts]]);
  for (const [k, v] of over.factsByRepo ?? []) factsByRepo.set(k, v);
  const declarations = new Map<string, RepositoryDeclarationSnapshot>();
  const branchHeads = new Map<number, string>([[identity.repository_id, identity.sha]]);
  const expectedInstallations = new Map<number, number>([[1001, grant.installationId]]);
  const ports: SetupPorts = {
    clock, idGenerator: ids,
    oidc: createFakeOidcVerifier(tokens),
    app: createFakeGitHubAppPort(grants),
    repo: createFakeGitHubRepositoryPort({ factsByRepo, declarations, failures: new Map(), branchHeads, expectedInstallations }),
    publisher: createFakeCatalogPublisher({ fail: Boolean(over.publishFail) }),
  };
  ports.repo.setDeclaration(identity.repository_id, identity.sha, { path: FIXED_DECLARATION_PATH, commitSha: identity.sha, blobSha: newSha40, declaration });
  const store: MemoryStore = over.store ?? createMemoryStore({ instanceId: 'instance-fixture', idGenerator: ids });
  const engine: RegistrationEngine = createRegistrationEngine({ ports, policy: over.policy ?? DEFAULT_POLICY, store });
  const actor = { instanceId: 'instance-fixture', role: 'member' };
  const request = read<RegistrationIntentRequest>(path.join(STAGE2, 'registration-intent-request.json'));
  const submit = (opt: SubmitOptions = {}): EngineOutcome => engine.submitRegistrationIntent({
    request: opt.request ?? request,
    tokenHandle: opt.tokenHandle ?? 'oidc-handle-1',
    idempotencyKey: opt.idempotencyKey ?? 'key-1',
    instanceId: opt.instanceId ?? 'instance-fixture',
  });
  const run = (opt: SubmitOptions = {}) => {
    const intent = submit(opt);
    const result: EngineOutcome = intent.error ? { error: intent.error } : engine.processIntent({ intentId: intent.intentId });
    return { intent, result, snapshot: engine.snapshot() };
  };
  return { clock, ids, identity, grant, facts, declaration, tokens, grants, factsByRepo, declarations, branchHeads, expectedInstallations, ports, store, engine, actor, request, submit, run };
}

const publishCommand = (engine: RegistrationEngine, projectId: string, overrides: Partial<{
  projectId: string; decisionRevision: string; syncRevision: number; projectionDigest: string; publishOperationId: string;
}> = {}) => {
  const sync = engine.snapshot().syncs.find((s) => s.projectId === projectId);
  const q = sync ? engine.queuedProjectionFor(projectId, sync.decisionRevision, sync.syncRevision) : null;
  return {
    projectId,
    decisionRevision: sync?.decisionRevision,
    syncRevision: sync?.syncRevision,
    projectionDigest: q?.digest ?? '0'.repeat(64),
    publishOperationId: `op_${projectId}_${sync?.syncRevision ?? 0}`,
    ...overrides,
  };
};

const delivery = (over: Partial<WebhookDelivery> = {}): WebhookDelivery => ({
  ...read<WebhookDelivery>(path.join(STAGE2, 'webhook-delivery.json')), ...over,
});
const hasError = (x: unknown, code: string): boolean => {
  const record = (x ?? {}) as { error?: { code?: string }; result?: { errorCode?: string | null } };
  return record.error?.code === code || record.result?.errorCode === code;
};

/* ---------- A. OIDC 身份与请求边界（1–10） ---------- */

test('A1. 有效规范化身份可进入后续授权检查', () => {
  const s = setup();
  const intent = s.submit();
  assert.equal(intent.error, undefined);
  assert.equal(intent.status, 'pending');
  assert.equal(intent.schemaVersion, 'kaiwu.registration-intent-response/1');
  const r = s.engine.processIntent({ intentId: intent.intentId });
  assert.equal(r.registration!.status, 'verified');
});

test('A2. issuer 不匹配拒绝', () => {
  const s = setup({ identity: { iss: 'https://evil.example' } });
  assert.equal(s.submit().error!.code, 'OIDC_ISSUER_MISMATCH');
});

test('A3. audience 不匹配拒绝', () => {
  const s = setup({ identity: { aud: 'other-instance' } });
  assert.equal(s.submit().error!.code, 'OIDC_AUDIENCE_MISMATCH');
});

test('A4. subject 不符合允许策略拒绝', () => {
  const s = setup({ identity: { sub: 'repo:attacker/evil:ref:refs/heads/main' } });
  assert.equal(s.submit().error!.code, 'OIDC_SUBJECT_NOT_ALLOWED');
});

test('A5. token 过期 / nbf 未到拒绝', () => {
  const s = setup({ startIso: '2026-12-25T02:00:00Z' });
  assert.equal(s.submit().error!.code, 'OIDC_TOKEN_EXPIRED');
  const s2 = setup({ identity: { nbf: 1798156800 + 3600 } });
  assert.equal(s2.submit().error!.code, 'OIDC_TOKEN_EXPIRED');
});

test('A6. 重复 jti 拒绝', () => {
  const s = setup();
  assert.equal(s.submit().error, undefined);
  assert.equal(s.submit({ idempotencyKey: 'key-2' }).error!.code, 'OIDC_TOKEN_REPLAYED');
});

test('A7. repository_id 与 API facts 不匹配拒绝', () => {
  const s = setup({ facts: { repositoryId: 9999, verifiedRepositoryId: 9999 } });
  const r = s.run().result;
  assert.equal(r.registration!.status, 'suspended');
  assert.equal(r.errorCode, 'REPOSITORY_ID_MISMATCH');
});

test('A8. fork PR / 未允许 workflow_ref 拒绝', () => {
  const s = setup({ identity: { sub: 'repo:qinglixiong/kaiwu-fixture-public:pull_request:1', workflow_ref: 'fork/evil/.github/workflows/x.yml@refs/pull/1/merge' } });
  assert.equal(s.submit().error!.code, 'OIDC_SUBJECT_NOT_ALLOWED');
  const s2 = setup({ identity: { workflow_ref: 'qinglixiong/kaiwu-fixture-public/.github/workflows/evil.yml@refs/heads/main' } });
  assert.equal(['OIDC_SUBJECT_NOT_ALLOWED', 'WORKFLOW_NOT_ALLOWED'].includes(s2.submit().error!.code), true);
});

test('A9. JWT 原文不进入领域对象、审计、日志 fixture', () => {
  const s = setup();
  const { snapshot } = s.run();
  assert.equal(JSON.stringify(snapshot).includes('oidc-handle-1'), false);
  assert.equal(JSON.stringify(snapshot).includes('eyJ'), false);
});

test('A10. 任意 declarationPath 被拒绝，仅允许固定路径', () => {
  const s = setup();
  assert.equal(s.submit({ request: { ...s.request, declarationPath: '../../etc/passwd' } }).error!.code, 'PROJECT_DECLARATION_INVALID');
});

/* ---------- B. GitHub App 授权与仓库事实（11–23） ---------- */

test('B11. App installation 不存在 → pending / APP_INSTALLATION_REQUIRED', () => {
  const s = setup({ grants: new Map() });
  s.grants.delete(1001);
  const r = s.run().result;
  assert.equal(r.registration!.status, 'pending');
  assert.equal(r.errorCode, 'APP_INSTALLATION_REQUIRED');
});

test('B12. repository 不在 selected 范围 → pending，不产生 Verification', () => {
  const s = setup({ grant: { selectedRepositoryIds: [9999] } });
  const r = s.run().result;
  assert.equal(r.registration!.status, 'pending');
  assert.equal(r.errorCode, 'APP_REPOSITORY_NOT_SELECTED');
  assert.equal(s.engine.snapshot().attempts.every((a) => a.status !== 'succeeded'), true);
});

test('B13. installation revoked → suspended 并撤下目录', () => {
  const s = setup({ grant: { authorizationStatus: 'revoked' } });
  const r = s.run().result;
  assert.equal(r.registration!.status, 'suspended');
  assert.equal(r.errorCode, 'APP_INSTALLATION_REVOKED');
  assert.equal(s.engine.snapshot().syncs[0]!.status, 'withdrawn');
});

test('B14. permissions 不足 → pending，不能自动申请更大权限', () => {
  const s = setup({ grant: { permissions: { metadata: 'read', contents: 'write' } } });
  const r = s.run().result;
  assert.equal(r.registration!.status, 'pending');
  assert.equal(r.errorCode, 'APP_PERMISSION_INSUFFICIENT');
});

test('B15. GitHub API 事实与 OIDC repo/owner ID 一致 → 核验继续', () => {
  const s = setup();
  const r = s.run().result;
  assert.equal(r.registration!.status, 'verified');
  assert.equal(r.sync!.status, 'queued');
});

test('B16. ownerId 不一致 → suspended', () => {
  const s = setup({ facts: { ownerId: 9999, verifiedOwnerId: 9999 } });
  const r = s.run().result;
  assert.equal(r.registration!.status, 'suspended');
  assert.equal(r.errorCode, 'OWNER_ID_MISMATCH');
});

test('B17. repositoryId 冲突绑定其他 projectId → rejected', () => {
  const s = setup();
  s.store.saveRegistration({
    registrationId: 'reg_existing_001', instanceId: 'instance-fixture', projectId: 'other-project', provider: 'github',
    repositoryId: 1001, ownerId: 2001, canonicalFullName: 'qinglixiong/kaiwu-fixture-public',
    status: 'verified', createdAt: '2026-12-24T00:00:00Z', updatedAt: '2026-12-24T00:00:00Z', registrationRevision: 'r1',
  });
  const r = s.run().result;
  assert.equal(r.errorCode, 'REPOSITORY_BINDING_CONFLICT');
  assert.equal(r.registration!.projectId, 'other-project');
  assert.equal(r.registration!.status, 'verified');
});

test('B18. 同 repositoryId 重复并发请求只产生一个活动 Registration', () => {
  const s = setup();
  s.tokens.set('oidc-handle-2', { ...s.identity, jti: 'jti-concurrent-002' });
  const a = s.submit({ idempotencyKey: 'k1' });
  const b = s.submit({ idempotencyKey: 'k2', tokenHandle: 'oidc-handle-2' });
  assert.equal(a.registrationId, b.registrationId);
  s.engine.processIntent({ intentId: a.intentId });
  assert.equal(s.store.list().length, 1);
});

test('B19. 仓库改名且 repoId/ownerId 不变 → canonicalFullName 更新', () => {
  const s = setup();
  s.run();
  const renamed = { ...s.facts, canonicalFullName: 'qinglixiong/kaiwu-renamed' };
  s.ports.repo.setFacts(1001, renamed);
  const ev = s.engine.applyEvent({ event: 'verified_fact_repository_renamed', verified: true, registrationId: s.store.list()[0]!.registrationId });
  assert.equal(ev.registration!.status, 'verified');
  assert.equal(ev.registration!.canonicalFullName, 'qinglixiong/kaiwu-renamed');
});

test('B20. owner transfer → suspended，Registration.ownerId 保持原值', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  const before = reg.ownerId;
  s.ports.repo.setFacts(1001, { ...s.facts, ownerId: 3003, verifiedOwnerId: 3003, canonicalFullName: 'new-owner/kaiwu-fixture-public' });
  const ev = s.engine.applyEvent({ event: 'verified_fact_owner_transferred', verified: true, registrationId: reg.registrationId });
  assert.equal(ev.registration!.status, 'suspended');
  assert.equal(ev.registration!.ownerId, before);
  assert.equal(s.engine.snapshot().syncs[0]!.status, 'withdrawn');
});

test('B21. Public→Private → PublicationDecision 不 eligible、CatalogSync withdrawn', () => {
  const s = setup();
  s.run();
  s.ports.repo.setFacts(1001, { ...s.facts, visibility: 'private' });
  const ev = s.engine.applyEvent({ event: 'verified_fact_repository_became_private', verified: true, registrationId: s.store.list()[0]!.registrationId });
  assert.equal(ev.decision!.eligible, false);
  assert.ok(ev.decision!.reasonCodes.includes('REPOSITORY_NOT_PUBLIC'));
  assert.equal(ev.sync!.status, 'withdrawn');
});

test('B22. archived → archived / withdrawn', () => {
  const s = setup();
  s.run();
  s.ports.repo.setFacts(1001, { ...s.facts, archived: true });
  const ev = s.engine.applyEvent({ event: 'verified_fact_repository_archived', verified: true, registrationId: s.store.list()[0]!.registrationId });
  assert.equal(ev.registration!.status, 'archived');
  assert.equal(ev.sync!.status, 'withdrawn');
});

test('B23. API 429/5xx/timeout → retrying，不能生成新 Verification', () => {
  const s = setup();
  s.ports.repo.setFailure('getRepository', 'PROVIDER_RATE_LIMITED');
  const r = s.run().result;
  assert.equal(r.registration!.status, 'retrying');
  assert.equal(r.errorCode, 'PROVIDER_RATE_LIMITED');
  assert.ok(s.engine.snapshot().attempts.every((a) => a.status !== 'succeeded'));
});

/* ---------- C. 声明与发布资格（24–32） ---------- */

test('C24. declaration 缺失/Schema 非法 → rejected', () => {
  const s = setup();
  s.declarations.delete(`${s.identity.repository_id}@${s.identity.sha}`);
  const r = s.run().result;
  assert.equal(r.registration!.status, 'rejected');
  assert.equal(r.errorCode, 'PROJECT_DECLARATION_MISSING');
  const s2 = setup();
  s2.declarations.delete(`${s2.identity.repository_id}@${s2.identity.sha}`);
  s2.ports.repo.setDeclaration(s2.identity.repository_id, s2.identity.sha, {
    path: FIXED_DECLARATION_PATH, commitSha: s2.identity.sha, blobSha: 'c'.repeat(40),
    declaration: { ...s2.declaration, projectId: 'INVALID_ID' },
  });
  const r2 = s2.run().result;
  assert.equal(r2.registration!.status, 'rejected');
  assert.equal(r2.errorCode, 'PROJECT_DECLARATION_INVALID');
});

test('C25. declaration projectId 冲突 → rejected', () => {
  const s = setup();
  s.store.saveRegistration({
    registrationId: 'reg_other_001', instanceId: 'instance-fixture', projectId: 'demo-public', provider: 'github',
    repositoryId: 9999, ownerId: 2001, canonicalFullName: 'qinglixiong/other-project',
    status: 'verified', createdAt: '2026-12-24T00:00:00Z', updatedAt: '2026-12-24T00:00:00Z', registrationRevision: 'r1',
  });
  const r = s.run().result;
  assert.equal(r.registration!.status, 'rejected');
  assert.equal(r.errorCode, 'PROJECT_ID_CONFLICT');
});

test('C26. declaration 仓库定位与 OIDC/API 身份不符 → rejected', () => {
  const s = setup({ declaration: { repository: { provider: 'github', owner: 'attacker', name: 'spoofed' } } });
  const r = s.run().result;
  assert.equal(r.registration!.status, 'rejected');
  assert.equal(r.errorCode, 'DECLARATION_REPOSITORY_MISMATCH');
});

test('C27. optIn=false → Registration 可 verified，但 CatalogSync not_requested', () => {
  const s = setup({ declaration: { publication: { optIn: false } } });
  const r = s.run().result;
  assert.equal(r.registration!.status, 'verified');
  assert.equal(r.sync!.status, 'not_requested');
  assert.equal(r.decision!.eligible, false);
});

test('C28. optIn=true 且所有事实满足 → eligible + queued', () => {
  const s = setup();
  const r = s.run().result;
  assert.equal(r.decision!.eligible, true);
  assert.equal(r.sync!.status, 'queued');
});

test('C29. optIn 从 true 改 false → withdrawn', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  const newCommit = 'd'.repeat(40);
  s.ports.repo.advanceBranch(s.identity.repository_id, newCommit, {
    path: FIXED_DECLARATION_PATH, commitSha: newCommit, blobSha: 'e'.repeat(40),
    declaration: { ...s.declaration, publication: { optIn: false } },
  });
  const ev = s.engine.reverify({ registrationId: reg.registrationId, actor: s.actor });
  assert.equal(ev.registration!.status, 'verified');
  assert.equal(ev.decision!.eligible, false);
  assert.equal(ev.sync!.status, 'withdrawn');
});

test('C30. 核验过期 → stale，不能沿用 published', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  s.engine.publishCatalogSync(publishCommand(s.engine, reg.projectId));
  assert.equal(s.engine.snapshot().syncs[0]!.status, 'published');
  const ev = s.engine.applyEvent({ event: 'verified_fact_expired', verified: true, registrationId: reg.registrationId });
  assert.equal(ev.registration!.status, 'stale');
  assert.equal(s.engine.snapshot().syncs[0]!.status, 'withdrawn');
});

test('C31. Private→Public 不自动发布，必须新核验并显式 opt-in', () => {
  const s = setup({ facts: { visibility: 'private' }, declaration: { publication: { optIn: false } } });
  const r = s.run().result;
  assert.equal(r.registration!.status, 'verified');
  assert.equal(r.decision!.eligible, false);
  s.ports.repo.setFacts(1001, { ...s.facts, visibility: 'public' });
  const ev = s.engine.reverify({ registrationId: r.registration!.registrationId, actor: s.actor });
  assert.equal(ev.decision!.eligible, false);
  assert.ok(ev.decision!.reasonCodes.includes('PUBLICATION_OPT_IN_REQUIRED'));
  assert.notEqual(ev.sync!.status, 'published');
});

test('C32. license 不符合权威策略 → 不公开', () => {
  const s = setup({ facts: { licenseSpdx: 'AGPL-3.0-only' } });
  const r = s.run().result;
  assert.equal(r.registration!.status, 'verified');
  assert.equal(r.decision!.eligible, false);
  assert.ok(r.decision!.reasonCodes.includes('LICENSE_REQUIRED'));
  assert.equal(r.sync!.status, 'withdrawn');
});

/* ---------- D. 幂等、重试、并发和 Webhook（33–42） ---------- */

test('D33. 相同 Idempotency-Key + 相同请求返回同一 intent', () => {
  const s = setup();
  const a = s.submit({ idempotencyKey: 'same-key' });
  const b = s.submit({ idempotencyKey: 'same-key' });
  assert.equal(a.intentId, b.intentId);
  assert.equal(s.engine.snapshot().registrations.length, 1);
});

test('D34. 相同 key + 不同请求体或不同身份均拒绝', () => {
  const s = setup();
  const first = s.submit({ idempotencyKey: 'same-key' });
  assert.equal(first.error, undefined);
  const badBody = s.submit({ idempotencyKey: 'same-key', request: { ...s.request, extraField: 'different-body' } });
  assert.equal(badBody.error!.code, 'PROJECT_DECLARATION_INVALID');
  s.tokens.set('oidc-handle-diff', { ...s.identity, jti: 'jti-diff-identity' });
  const diffIdentity = s.submit({ idempotencyKey: 'same-key', tokenHandle: 'oidc-handle-diff' });
  assert.equal(diffIdentity.error!.code, 'IDEMPOTENCY_KEY_REUSED');
});

test('D35. transient failure 按注入 clock 退避重试且次数有界', () => {
  const s = setup();
  s.ports.repo.setFailure('getRepository', 'PROVIDER_UNAVAILABLE');
  s.run();
  for (let i = 0; i < 8; i++) {
    s.clock.advance(900);
    s.engine.applyEvent({ event: 'retry_due', registrationId: s.store.list()[0]!.registrationId });
  }
  const reg = s.store.list()[0]!;
  assert.equal(reg.status, 'stale');
  assert.ok(reg.failureCount !== undefined && reg.failureCount <= 5);
});

test('D36. permanent failure 不重试', () => {
  const s = setup();
  s.ports.repo.setFailure('readFileAtCommit', 'PROJECT_DECLARATION_INVALID');
  const r = s.run().result;
  assert.equal(r.registration!.status, 'rejected');
  assert.equal(r.registration!.nextVerificationAt, undefined);
  const ev = s.engine.applyEvent({ event: 'retry_due', registrationId: r.registration!.registrationId });
  assert.equal(ev.skipped, true);
});

test('D37. lease 过期 worker 的迟到结果不得覆盖新 revision', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  const lease1 = s.store.claimVerification(reg.registrationId, 'worker-1', s.clock.nowIso(), 30);
  assert.equal(lease1.fencingRevision, 1);
  assert.throws(() => s.store.claimVerification(reg.registrationId, 'worker-2', s.clock.nowIso(), 30), /REQUEST_ALREADY_PROCESSING/);
  s.clock.advance(60);
  const lease2 = s.store.claimVerification(reg.registrationId, 'worker-2', s.clock.nowIso(), 30);
  assert.equal(lease2.fencingRevision, 2);
  const stale = s.engine.completeVerificationWithLease({
    registrationId: reg.registrationId, workerId: 'worker-1', leaseId: lease1.leaseId, fencingRevision: lease1.fencingRevision,
  });
  assert.equal(stale.errorCode, 'REVISION_CONFLICT');
  const fresh = s.engine.completeVerificationWithLease({
    registrationId: reg.registrationId, workerId: 'worker-2', leaseId: lease2.leaseId, fencingRevision: lease2.fencingRevision,
  });
  assert.equal(fresh.registration!.status, 'verified');
  assert.equal(s.store.getActiveLease(reg.registrationId)!.fencingRevision, 2);
});

test('D38. 重复 webhook delivery 不重复执行副作用', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  const before = s.engine.snapshot().attempts.length;
  const d = delivery({ deliveryId: 'delivery-once' });
  s.engine.applyEvent({ event: 'webhook_received', registrationId: reg.registrationId, delivery: d });
  const afterFirst = s.engine.snapshot().attempts.length;
  const ev = s.engine.applyEvent({ event: 'webhook_replayed', registrationId: reg.registrationId, delivery: d });
  assert.equal(ev.errorCode, 'DELIVERY_REPLAYED');
  assert.equal(s.engine.snapshot().attempts.length, afterFirst);
  assert.ok(afterFirst > before);
});

test('D39. webhook payload 变化但 repository facts 未重核验时不得直接改变信任事实', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  const before = { canonicalFullName: reg.canonicalFullName, ownerId: reg.ownerId, repositoryId: reg.repositoryId };
  const d = delivery({ deliveryId: 'delivery-2', payloadHash: 'b'.repeat(64) });
  s.engine.applyEvent({ event: 'webhook_received', registrationId: reg.registrationId, delivery: d });
  const after = s.store.list()[0]!;
  assert.equal(after.canonicalFullName, before.canonicalFullName);
  assert.equal(after.ownerId, before.ownerId);
  assert.equal(after.repositoryId, before.repositoryId);
});

test('D40. 用户撤销后迟到 worker 不得恢复 verified/published', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  s.engine.withdraw({ registrationId: reg.registrationId, expectedRevision: reg.registrationRevision, actor: s.actor });
  const late = s.engine.reverify({ registrationId: reg.registrationId, actor: s.actor });
  assert.equal(late.lateWriteRejected, true);
  assert.equal(s.store.list()[0]!.status, 'revoked');
  assert.equal(s.engine.snapshot().syncs[0]!.status, 'withdrawn');
});

test('D41. Catalog publish 失败只影响 CatalogSync，不回滚合法 Registration', () => {
  const s = setup({ publishFail: true });
  s.run();
  const reg = s.store.list()[0]!;
  assert.equal(reg.status, 'verified');
  const r = s.engine.publishCatalogSync(publishCommand(s.engine, reg.projectId));
  assert.equal(r.sync!.status, 'retrying');
  assert.equal(r.sync!.lastErrorCode, 'PROVIDER_UNAVAILABLE');
  assert.equal(s.store.list()[0]!.status, 'verified');
});

test('D42. 同输入事件重放产生确定性输出', () => {
  const mkEvents = (s: SetupResult): SimulatorEvent[] => [
    { event: 'webhook_received', delivery: delivery({ deliveryId: 'det-1' }) },
    { event: 'verified_fact_repository_archived', verified: true, registrationId: s.store.list()[0]!.registrationId },
    { event: 'catalog_publish_failed', registrationId: s.store.list()[0]!.registrationId },
  ];
  const s1 = setup();
  s1.run();
  s1.engine.replay(mkEvents(s1));
  const s2 = setup();
  s2.run();
  s2.engine.replay(mkEvents(s2));
  assert.equal(JSON.stringify(s1.engine.snapshot()), JSON.stringify(s2.engine.snapshot()));
});

/* ---------- E. 隔离与泄漏（43–46） ---------- */

test('E43. Private 项目、成员、环境、installation、账户、Secret canary 不进入公共投影', () => {
  const s = setup({
    facts: { visibility: 'private' },
    declaration: {
      projectId: 'demo-private',
      summary: 'CANARY_PRIVATE_ONLY_DO_NOT_PUBLISH',
      environments: [{ name: 'production', purpose: 'CANARY_ENV_SECRET_ghp_CANARY_NOT_A_REAL_TOKEN_000000000000' }],
      publication: { optIn: false },
    },
  });
  const r = s.run().result;
  assert.equal(r.decision!.eligible, false);
  const text = JSON.stringify(s.engine.snapshot());
  for (const needle of ['CANARY_PRIVATE_ONLY_DO_NOT_PUBLISH', 'CANARY_ENV_SECRET', 'ghp_CANARY_NOT_A_REAL_TOKEN']) {
    assert.equal(text.includes(needle), false, `快照泄漏 ${needle}`);
  }
});

test('E44. token/私钥/webhook secret 不进入任何响应、审计和错误', () => {
  const s = setup();
  const out = s.run();
  const err = s.engine.submitRegistrationIntent({ request: s.request, tokenHandle: 'missing-token', idempotencyKey: 'k-fail' });
  const text = JSON.stringify([out, err]);
  assert.equal(text.includes('oidc-handle-1'), false);
  assert.equal(text.includes('eyJ'), false);
  assert.equal(text.includes('PRIVATE KEY'), false);
});

test('E45. 不同 instanceId 之间 projectId/repositoryId 不可交叉读取', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  const other = s.engine.getRegistration({ registrationId: reg.registrationId, actor: { instanceId: 'other-instance', role: 'member' } });
  assert.equal(other.error!.code, 'FORBIDDEN');
});

test('E46. 未授权用户查询私有 registration 返回统一安全错误', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  const anonymous = s.engine.getRegistration({ registrationId: reg.registrationId, actor: null });
  const member = s.engine.getRegistration({ registrationId: reg.registrationId, actor: s.actor });
  assert.equal(anonymous.error!.code, 'FORBIDDEN');
  assert.equal(member.registration!.registrationId, reg.registrationId);
});

/* ---------- 阶段 2.0.1：F01–F26 安全语义修正测试 ---------- */

test('F01. revoked 后调用 publish：不得 published，publisher.queue 未调用', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  s.engine.withdraw({ registrationId: reg.registrationId, expectedRevision: reg.registrationRevision, actor: s.actor });
  const r = s.engine.publishCatalogSync(publishCommand(s.engine, reg.projectId));
  assert.equal(r.errorCode, 'STALE_PUBLISH_RESULT');
  assert.equal(s.ports.publisher.queueCalls.length, 0);
  assert.equal(s.engine.snapshot().syncs[0]!.status, 'withdrawn');
});

test('F02. withdrawn 后迟到 publish success：旧 revision 被拒绝，仍 withdrawn', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  const syncBefore = s.engine.snapshot().syncs[0]!;
  s.engine.withdraw({ registrationId: reg.registrationId, expectedRevision: reg.registrationRevision, actor: s.actor });
  const ev = s.engine.applyEvent({
    event: 'catalog_publish_succeeded', registrationId: reg.registrationId,
    decisionRevision: syncBefore.decisionRevision, syncRevision: syncBefore.syncRevision,
  });
  assert.equal(ev.errorCode, 'STALE_PUBLISH_RESULT');
  assert.equal(s.engine.snapshot().syncs[0]!.status, 'withdrawn');
  assert.equal(s.ports.publisher.queueCalls.length, 0);
});

test('F03. 新 decision revision queued 后发布：仅匹配当前 revision 的投影可发布', () => {
  const s = setup();
  s.run();
  const sync = s.engine.snapshot().syncs[0]!;
  const stale = s.engine.publishCatalogSync(publishCommand(s.engine, 'demo-public', { decisionRevision: 'stale-rev' }));
  assert.equal(stale.errorCode, 'STALE_PUBLISH_RESULT');
  const ok = s.engine.publishCatalogSync(publishCommand(s.engine, 'demo-public'));
  assert.equal(ok.sync!.status, 'published');
  assert.equal(s.ports.publisher.queueCalls.length, 1);
  assert.equal(s.ports.publisher.queueCalls[0]!.decisionRevision, sync.decisionRevision);
  assert.equal(s.ports.publisher.queueCalls[0]!.syncRevision, sync.syncRevision);
});

test('F04. stale/suspended/archived Registration 发布全部 fail closed', () => {
  for (const kind of ['stale', 'suspended', 'archived']) {
    const s = setup();
    s.run();
    const reg = s.store.list()[0]!;
    if (kind === 'stale') s.engine.applyEvent({ event: 'verified_fact_expired', verified: true, registrationId: reg.registrationId });
    else if (kind === 'suspended') s.engine.applyEvent({ event: 'verified_fact_app_revoked', verified: true, registrationId: reg.registrationId });
    else {
      s.ports.repo.setFacts(1001, { ...s.facts, archived: true });
      s.engine.reverify({ registrationId: reg.registrationId, actor: s.actor });
    }
    const r = s.engine.publishCatalogSync(publishCommand(s.engine, reg.projectId));
    assert.equal(r.errorCode, 'STALE_PUBLISH_RESULT', kind);
    assert.equal(s.ports.publisher.queueCalls.length, 0, kind);
  }
});

test('F05. withdraw 调用 fake publisher.withdraw，撤下动作有记录且 fencing revision 前进', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  const before = s.engine.snapshot().syncs[0]!;
  s.engine.withdraw({ registrationId: reg.registrationId, expectedRevision: reg.registrationRevision, actor: s.actor });
  const after = s.engine.snapshot().syncs[0]!;
  assert.ok(after.syncRevision > before.syncRevision);
  assert.equal(s.ports.publisher.withdrawals.length, 1);
  assert.equal(s.ports.publisher.withdrawals[0]!.syncRevision, after.syncRevision);
});

test('F06. 无 App installation 时读取声明：Repository Port 读取调用次数为 0', () => {
  const s = setup({ grants: new Map() });
  s.grants.delete(1001);
  const r = s.run().result;
  assert.equal(r.registration!.status, 'pending');
  assert.equal(s.ports.repo.reads.readFileAtCommit, 0);
  assert.equal(s.ports.repo.reads.getRepository, 0);
});

test('F07. 仓库范围 handle 错误 installationId：拒绝', () => {
  const s = setup();
  assert.throws(() => s.ports.repo.getRepository(1001, {
    [Symbol.for('fake-ephemeral-token-handle')]: true,
  }), /APP_PERMISSION_INSUFFICIENT/);
  // 通过真实 port 生成 handle 后篡改 installationId
  const grant = s.ports.app.getInstallationForRepository(1001);
  const handle = s.ports.app.createRepositoryScopedToken(grant.installationId, 1001);
  assert.throws(() => s.ports.repo.getRepository(1001, { ...handle, installationId: 9999 }), /APP_PERMISSION_INSUFFICIENT/);
});

test('F08. 仓库范围 handle 错误 repositoryId：拒绝', () => {
  const s = setup();
  const grant = s.ports.app.getInstallationForRepository(1001);
  const handle = s.ports.app.createRepositoryScopedToken(grant.installationId, 1001);
  assert.throws(() => s.ports.repo.getRepository(1001, { ...handle, repositoryId: 9999 }), /APP_PERMISSION_INSUFFICIENT/);
});

test('F09. grant.accountId 与 facts.ownerId 不符：不得 verified', () => {
  const s = setup({ grant: { accountId: 9999 } });
  s.expectedInstallations.set(1001, s.grant.installationId);
  const r = s.run().result;
  assert.notEqual(r.registration!.status, 'verified');
  assert.equal(r.errorCode, 'OWNER_ID_MISMATCH');
});

test('F10. facts.installationId 与 grant 不符：不得 verified', () => {
  const s = setup({ facts: { installationId: 9999 } });
  const r = s.run().result;
  assert.notEqual(r.registration!.status, 'verified');
  assert.equal(r.errorCode, 'APP_PERMISSION_INSUFFICIENT');
});

test('F11. 同 commit SHA 写入不同声明：拒绝不可变性冲突', () => {
  const s = setup();
  const old = s.declarations.get(`${s.identity.repository_id}@${s.identity.sha}`)!;
  assert.equal(s.ports.repo.setDeclaration(1001, s.identity.sha, old), old);
  assert.throws(() => s.ports.repo.setDeclaration(1001, s.identity.sha, {
    ...old, blobSha: 'b'.repeat(40), declaration: { ...old.declaration, summary: 'tampered' },
  }), /DECLARATION_SNAPSHOT_IMMUTABLE/);
});

test('F12. 新 commit optIn=false：reverify 读取新 SHA 并撤下目录', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  const newCommit = '1'.repeat(40);
  s.ports.repo.advanceBranch(1001, newCommit, {
    path: FIXED_DECLARATION_PATH, commitSha: newCommit, blobSha: '2'.repeat(40),
    declaration: { ...s.declaration, publication: { optIn: false } },
  });
  const ev = s.engine.reverify({ registrationId: reg.registrationId, actor: s.actor });
  assert.equal(ev.registration!.declarationCommitSha, newCommit);
  assert.equal(ev.registration!.declarationBlobSha, '2'.repeat(40));
  assert.equal(ev.decision!.eligible, false);
  assert.equal(ev.sync!.status, 'withdrawn');
});

test('F13. 旧 commit 保持旧 optIn 内容，不允许测试原地改写', () => {
  const s = setup();
  s.run();
  const oldSha = s.identity.sha;
  const newCommit = '3'.repeat(40);
  s.ports.repo.advanceBranch(1001, newCommit, {
    path: FIXED_DECLARATION_PATH, commitSha: newCommit, blobSha: '4'.repeat(40),
    declaration: { ...s.declaration, publication: { optIn: false } },
  });
  const grant = s.ports.app.getInstallationForRepository(1001);
  const handle = s.ports.app.createRepositoryScopedToken(grant.installationId, 1001);
  const oldSnap = s.ports.repo.readFileAtCommit(1001, oldSha, FIXED_DECLARATION_PATH, handle);
  assert.equal(oldSnap.declaration.publication.optIn, true);
});

test('F14. 两 worker lease 竞争：同一时刻只有一个有效 lease', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  const l1 = s.store.claimVerification(reg.registrationId, 'worker-1', s.clock.nowIso(), 30);
  assert.equal(l1.fencingRevision, 1);
  assert.throws(() => s.store.claimVerification(reg.registrationId, 'worker-2', s.clock.nowIso(), 30), /REQUEST_ALREADY_PROCESSING/);
  s.clock.advance(60);
  const l2 = s.store.claimVerification(reg.registrationId, 'worker-2', s.clock.nowIso(), 30);
  assert.equal(l2.fencingRevision, 2);
  assert.equal(s.store.listLeases().length, 1);
});

test('F15. lease 到期后旧 worker 回写：被 fencing 拒绝', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  const l1 = s.store.claimVerification(reg.registrationId, 'worker-1', s.clock.nowIso(), 30);
  s.clock.advance(60);
  const l2 = s.store.claimVerification(reg.registrationId, 'worker-2', s.clock.nowIso(), 30);
  const stale = s.engine.completeVerificationWithLease({
    registrationId: reg.registrationId, workerId: 'worker-1', leaseId: l1.leaseId, fencingRevision: l1.fencingRevision,
  });
  assert.equal(stale.errorCode, 'REVISION_CONFLICT');
  assert.equal(s.store.list()[0]!.registrationRevision, reg.registrationRevision);
  const fresh = s.engine.completeVerificationWithLease({
    registrationId: reg.registrationId, workerId: 'worker-2', leaseId: l2.leaseId, fencingRevision: l2.fencingRevision,
  });
  assert.equal(fresh.registration!.status, 'verified');
});

test('F16. Registration revoked 后 verification_expired：保持 revoked', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  s.engine.withdraw({ registrationId: reg.registrationId, expectedRevision: reg.registrationRevision, actor: s.actor });
  s.engine.applyEvent({ event: 'verified_fact_expired', verified: true, registrationId: reg.registrationId });
  assert.equal(s.store.list()[0]!.status, 'revoked');
});

test('F17. Registration revoked 后 repository_transferred：保持 revoked', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  s.engine.withdraw({ registrationId: reg.registrationId, expectedRevision: reg.registrationRevision, actor: s.actor });
  s.engine.applyEvent({ event: 'verified_fact_owner_transferred', verified: true, registrationId: reg.registrationId });
  assert.equal(s.store.list()[0]!.status, 'revoked');
});

test('F18. Registration revoked 后 webhook：保持 revoked、目录 withdrawn', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  s.engine.withdraw({ registrationId: reg.registrationId, expectedRevision: reg.registrationRevision, actor: s.actor });
  const ev = s.engine.applyEvent({ event: 'webhook_received', registrationId: reg.registrationId, delivery: delivery({ deliveryId: 'delivery-after-revoke', action: 'transferred' }) });
  assert.equal(ev.terminal, true);
  assert.equal(s.store.list()[0]!.status, 'revoked');
  assert.equal(s.engine.snapshot().syncs[0]!.status, 'withdrawn');
});

test('F19. webhook 声称转移但 facts 未变：不改变 ownerId/status 为 transfer 结果', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  const ev = s.engine.applyEvent({ event: 'webhook_received', registrationId: reg.registrationId, delivery: delivery({ deliveryId: 'delivery-transfer-unchanged', action: 'transferred' }) });
  assert.equal(ev.registration!.status, 'verified');
  assert.equal(ev.registration!.ownerId, 2001);
});

test('F20. webhook 后 facts ownerId 改变：经 reverify 后 suspended', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  s.ports.repo.setFacts(1001, { ...s.facts, ownerId: 3003, verifiedOwnerId: 3003 });
  const ev = s.engine.applyEvent({ event: 'webhook_received', registrationId: reg.registrationId, delivery: delivery({ deliveryId: 'delivery-transfer-real', action: 'transferred' }) });
  assert.equal(ev.registration!.status, 'suspended');
  assert.equal(ev.registration!.ownerId, 2001);
  assert.equal(ev.sync!.status, 'withdrawn');
});

test('F21. Private canary 实际构造 projection：publisher 未收到任何 canary', () => {
  const s = setup({
    facts: { visibility: 'private' },
    declaration: {
      projectId: 'demo-private', summary: 'CANARY_PRIVATE_ONLY_DO_NOT_PUBLISH',
      environments: [{ name: 'production', purpose: 'CANARY_ENV_SECRET_ghp_CANARY_NOT_A_REAL_TOKEN_000000000000' }],
      publication: { optIn: false },
    },
  });
  const r = s.run().result;
  assert.equal(r.projection, null);
  assert.equal(s.ports.publisher.queueCalls.length, 0);
  assert.equal(s.ports.publisher.projections.size, 0);
});

test('F22. eligible 项目公开投影：只含 allowlist 字段', () => {
  const s = setup();
  s.run();
  const sync = s.engine.snapshot().syncs[0]!;
  s.engine.publishCatalogSync(publishCommand(s.engine, 'demo-public'));
  const projection = s.ports.publisher.projections.get(`demo-public:${sync.decisionRevision}:${sync.syncRevision}`)!;
  assert.deepEqual(Object.keys(projection).sort(), ['lastVerifiedAt', 'license', 'licenseEvidenceStatus', 'name', 'platform', 'projectId', 'repositoryUrl', 'summary']);
  assert.equal(projection.repositoryUrl, `https://github.com/${s.facts.canonicalFullName}`);
});

test('F23. intentId 与另一 token/repository 不匹配：拒绝，不处理其他 Registration', () => {
  const s = setup();
  const intentA = s.submit({ idempotencyKey: 'key-a' });
  const other = s.engine.processIntent({ intentId: 'sim_ri_999', instanceId: 'instance-fixture' });
  assert.equal(other.error!.code, 'NOT_FOUND');
  assert.equal(s.store.list().length, 1);
  const r = s.engine.processIntent({ intentId: intentA.intentId, instanceId: 'instance-fixture' });
  assert.equal(r.registration!.repositoryId, 1001);
  assert.equal(s.store.list().length, 1);
});

test('F24. 不存在/已完成 intent 重复 process：明确幂等结果，不创建重复 Attempt', () => {
  const s = setup();
  const intent = s.submit();
  s.engine.processIntent({ intentId: intent.intentId });
  const attemptsBefore = s.engine.snapshot().attempts.length;
  const again = s.engine.processIntent({ intentId: intent.intentId });
  assert.equal(again.idempotentReplay, true);
  assert.equal(s.engine.snapshot().attempts.length, attemptsBefore);
  const missing = s.engine.processIntent({ intentId: 'sim_ri_missing' });
  assert.equal(missing.error!.code, 'NOT_FOUND');
});

test('F25. 不同实例 intent 隔离：不可读取/处理其他 instance 的 intent', () => {
  const s = setup();
  const intent = s.submit();
  const actor = { instanceId: 'other-instance', role: 'member' };
  assert.equal(s.engine.getIntent({ intentId: intent.intentId, actor }).error!.code, 'FORBIDDEN');
  assert.equal(s.engine.processIntent({ intentId: intent.intentId, instanceId: 'other-instance' }).error!.code, 'NOT_FOUND');
  assert.equal(s.engine.getRegistration({ registrationId: intent.registrationId, actor }).error!.code, 'FORBIDDEN');
});

test('F26. 嵌套 JSON 键顺序不同、语义相同：canonical request hash 相同', () => {
  const s = setup();
  const bodyA = { schemaVersion: 'kaiwu.registration-intent-request/1', declarationPath: 'kaiwu.project.json', requestedOperation: 'register_or_refresh' };
  const bodyB = { requestedOperation: 'register_or_refresh', declarationPath: 'kaiwu.project.json', schemaVersion: 'kaiwu.registration-intent-request/1' };
  const a = s.submit({ request: bodyA, idempotencyKey: 'canon-key' });
  const b = s.submit({ request: bodyB, idempotencyKey: 'canon-key' });
  assert.equal(a.intentId, b.intentId);
});

test('状态转换表覆盖：允许转换通过、禁止转换拒绝、revoked 为终态', async () => {
  const { ALLOWED_TRANSITIONS, assertTransition } = await import('../src/transition-policy.ts');
  for (const [from, tos] of Object.entries(ALLOWED_TRANSITIONS)) {
    for (const to of tos) assert.doesNotThrow(() => assertTransition(from, to), `${from}->${to} 应允许`);
  }
  for (const forbidden of [['revoked', 'verified'], ['revoked', 'suspended'], ['revoked', 'stale'],
    ['suspended', 'verified'], ['rejected', 'verified']] as const) {
    assert.throws(() => assertTransition(forbidden[0], forbidden[1]), /INVALID_TRANSITION/, forbidden.join('->'));
  }
  assert.deepEqual(ALLOWED_TRANSITIONS.revoked, []);
});

/* ---------- 阶段 2.0.2：G01–G14 并发安全与验收闭环 ---------- */

test('G01. lease 执行期间过期、B 接管、A 迟到成功提交被拒绝', () => {
  const s = setup();
  const intent = s.submit();
  s.engine.processIntent({ intentId: intent.intentId });
  const reg = s.store.list()[0]!;
  s.clock.advance(60);
  const leaseA = s.store.claimVerification(reg.registrationId, 'worker-A', s.clock.nowIso(), 30, 'task-A');
  // A 在 barrier 处暂停（模拟执行中）
  s.engine.reverify({ registrationId: reg.registrationId, actor: s.actor, workerId: 'worker-A' });
  s.clock.advance(60);
  const leaseB = s.store.claimVerification(reg.registrationId, 'worker-B', s.clock.nowIso(), 60, 'task-B');
  assert.equal(leaseB.fencingRevision, leaseA.fencingRevision + 1);
  const resultB = s.engine.completeVerificationWithLease({
    registrationId: reg.registrationId, workerId: 'worker-B', leaseId: leaseB.leaseId,
    fencingRevision: leaseB.fencingRevision,
  });
  assert.equal(resultB.registration!.status, 'verified');
  const lateA = s.engine.completeVerificationWithLease({
    registrationId: reg.registrationId, workerId: 'worker-A', leaseId: leaseA.leaseId,
    fencingRevision: leaseA.fencingRevision,
  });
  assert.equal(lateA.errorCode, 'REVISION_CONFLICT');
  assert.equal(lateA.error, 'LEASE_FENCED');
  assert.equal(s.store.list()[0]!.registrationRevision, resultB.registration!.registrationRevision);
});

test('G02. lease 到期但尚未被接管，旧 worker 提交仍拒绝', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  s.clock.advance(60);
  const leaseA = s.store.claimVerification(reg.registrationId, 'worker-A', s.clock.nowIso(), 30, 'task-A');
  s.clock.advance(60);
  const late = s.engine.completeVerificationWithLease({
    registrationId: reg.registrationId, workerId: 'worker-A', leaseId: leaseA.leaseId,
    fencingRevision: leaseA.fencingRevision,
  });
  assert.equal(late.errorCode, 'REVISION_CONFLICT');
  assert.equal(s.store.getActiveLease(reg.registrationId)!.leaseId, leaseA.leaseId);
});

test('G03. 发布命令缺 decisionRevision/syncRevision/projectionDigest 时拒绝', () => {
  const s = setup();
  s.run();
  const full = publishCommand(s.engine, 'demo-public');
  const keys = ['decisionRevision', 'syncRevision', 'projectionDigest', 'publishOperationId'] as const;
  for (const key of keys) {
    const cmd: Partial<typeof full> = { ...full };
    delete cmd[key];
    assert.equal(s.engine.publishCatalogSync(cmd).errorCode, 'INVALID_PUBLISH_COMMAND', key);
  }
  assert.equal(s.ports.publisher.queueCalls.length, 0);
});

test('G04. 发布任务 projection snapshot 被调用方修改时仍发布原摘要或拒绝', () => {
  const s = setup();
  s.run();
  const cmd = publishCommand(s.engine, 'demo-public');
  const q = s.engine.queuedProjectionFor('demo-public', cmd.decisionRevision, cmd.syncRevision);
  assert.ok(q);
  q.projection.name = 'TAMPERED_BY_CALLER';
  const ok = s.engine.publishCatalogSync(cmd);
  assert.equal(ok.sync!.status, 'published');
  const queued = s.engine.queuedProjectionFor('demo-public', cmd.decisionRevision, cmd.syncRevision);
  assert.ok(queued);
  assert.notEqual(queued.projection.name, 'TAMPERED_BY_CALLER');
  assert.equal(s.ports.publisher.queueCalls[0]!.projection.name, 'Kaiwu Public Reference Fixture');
  const tamperedDigest = s.engine.publishCatalogSync({ ...cmd, projectionDigest: 'f'.repeat(64) });
  assert.equal(tamperedDigest.errorCode, 'STALE_PUBLISH_RESULT');
});

test('G05. 核验到期但过期事件未执行，发布被拒绝', () => {
  const s = setup();
  s.run();
  const cmd = publishCommand(s.engine, 'demo-public');
  // 推进到 expiresAt 之后但不投递 verified_fact_expired
  s.clock.advance(40 * 24 * 3600);
  const r = s.engine.publishCatalogSync(cmd);
  assert.equal(r.errorCode, 'STALE_PUBLISH_RESULT');
  assert.equal(s.ports.publisher.queueCalls.length, 0);
});

test('G06. 幂等 key 命中但 OIDC 身份无效，拒绝', () => {
  const s = setup();
  s.submit({ idempotencyKey: 'k-valid' });
  s.tokens.set('bad-token', { ...s.identity, iss: 'https://evil.example' });
  const r = s.submit({ idempotencyKey: 'k-valid', tokenHandle: 'bad-token' });
  assert.equal(r.error!.code, 'OIDC_ISSUER_MISMATCH');
  const expired = s.submit({ idempotencyKey: 'k-valid', tokenHandle: 'missing-handle' });
  assert.equal(expired.error!.code, 'OIDC_INVALID');
});

test('G07. OIDC 字段分别合法但交叉指向不同 repository/owner/ref/workflow，拒绝', () => {
  const s = setup({ identity: { workflow_ref: 'qinglixiong/kaiwu-fixture-public/.github/workflows/register.yml@refs/heads/other' } });
  assert.ok(['OIDC_SUBJECT_NOT_ALLOWED', 'WORKFLOW_NOT_ALLOWED'].includes(s.submit().error!.code));
  const s2 = setup({ identity: { repository: 'qinglixiong/kaiwu-fixture-private' } });
  assert.equal(s2.submit().error!.code, 'OIDC_SUBJECT_NOT_ALLOWED');
  const s3 = setup({ identity: { ref: 'refs/heads/main', sub: 'repo:qinglixiong/kaiwu-fixture-public:ref:refs/heads/other' } });
  assert.equal(s3.submit().error!.code, 'OIDC_SUBJECT_NOT_ALLOWED');
});

test('G08. rejected Intent 重复处理无副作用', () => {
  const s = setup();
  s.declarations.delete(`${s.identity.repository_id}@${s.identity.sha}`);
  const intent = s.submit();
  const first = s.engine.processIntent({ intentId: intent.intentId });
  assert.equal(first.errorCode, 'PROJECT_DECLARATION_MISSING');
  const attempts = s.engine.snapshot().attempts.length;
  const reads = s.ports.repo.reads.readFileAtCommit;
  const second = s.engine.processIntent({ intentId: intent.intentId });
  assert.equal(second.idempotentReplay, true);
  assert.equal(s.engine.snapshot().attempts.length, attempts);
  assert.equal(s.ports.repo.reads.readFileAtCommit, reads);
});

test('G09. revoked Registration 新 Intent 被拒绝，不产生 succeeded', () => {
  const s = setup();
  const first = s.run().intent;
  const reg = s.store.list()[0]!;
  s.engine.withdraw({ registrationId: reg.registrationId, expectedRevision: reg.registrationRevision, actor: s.actor });
  s.tokens.set('new-token', { ...s.identity, jti: 'jti-after-revoke' });
  const second = s.submit({ idempotencyKey: 'new-key', tokenHandle: 'new-token' });
  assert.equal(second.terminal, true);
  assert.equal(second.errorCode, 'REGISTRATION_REVOKED');
  assert.equal(first.error, undefined);
  assert.equal(s.store.list()[0]!.status, 'revoked');
});

test('G10. 合法 projectId 以 pending- 开头仍可正常处理', () => {
  const s = setup({ declaration: { projectId: 'pending-feature-x' } });
  const r = s.run().result;
  assert.equal(r.registration!.status, 'verified');
  assert.equal(r.registration!.projectId, 'pending-feature-x');
  assert.equal(r.registration!.bindingStatus, 'bound');
});

test('G11. 修改 setDeclaration 原始输入对象不影响已保存 commit', () => {
  const s = setup();
  const snap = { path: FIXED_DECLARATION_PATH, commitSha: s.identity.sha, blobSha: 'a'.repeat(40), declaration: { ...s.declaration } };
  s.ports.repo.setDeclaration(1001, s.identity.sha, snap);
  snap.declaration.name = 'MUTATED_INPUT';
  s.run();
  assert.equal(s.engine.snapshot().registrations.length, 1);
  assert.equal(s.ports.repo.readFileAtCommit(1001, s.identity.sha, FIXED_DECLARATION_PATH, s.ports.app.createRepositoryScopedToken(9001, 1001)).declaration.name, 'Kaiwu Public Reference Fixture');
});

test('G12. 修改 readFileAtCommit 返回对象不影响后续读取', () => {
  const s = setup();
  const handle = s.ports.app.createRepositoryScopedToken(9001, 1001);
  const a = s.ports.repo.readFileAtCommit(1001, s.identity.sha, FIXED_DECLARATION_PATH, handle);
  a.declaration.name = 'MUTATED_OUTPUT';
  const b = s.ports.repo.readFileAtCommit(1001, s.identity.sha, FIXED_DECLARATION_PATH, handle);
  assert.notEqual(b.declaration.name, 'MUTATED_OUTPUT');
});

test('G13. 成功提交任一对象写入失败时所有状态回滚', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  s.clock.advance(60);
  const lease = s.store.claimVerification(reg.registrationId, 'worker-fault', s.clock.nowIso(), 60, 'task-fault');
  const foundAttempt = s.engine.snapshot().attempts.find((a) => a.registrationId === reg.registrationId);
  assert.ok(foundAttempt);
  const activeAttempt: VerificationAttempt = { ...foundAttempt, status: 'running' };
  s.store.addAttempt(activeAttempt);
  const before = s.engine.snapshot();
  assert.throws(() => s.store.commitVerification({
    registration: { ...reg, status: 'verified', registrationRevision: 'r99' },
    attempt: { ...activeAttempt, status: 'succeeded' },
    failAt: 'commit',
  }, {
    registrationId: reg.registrationId, workerId: 'worker-fault', leaseId: lease.leaseId,
    fencingRevision: lease.fencingRevision, expectedRevision: reg.registrationRevision,
    expectedNextRevision: 'r99', attemptId: activeAttempt.attemptId, nowIso: s.clock.nowIso(),
  }), /FAULT_INJECTION:commit/);
  assert.deepEqual(s.engine.snapshot(), before);
});

test('G14. 没有自动 CI 门禁：仅手动诊断 workflow、检查按需手动、测试按变更影响面选测', () => {
  const root = path.resolve(HERE, '../../..');
  const workflowDir = path.resolve(root, '.github/workflows');
  const workflows = fs.readdirSync(workflowDir).filter((file) => /\.ya?ml$/.test(file));
  assert.deepEqual(workflows.sort(), ['manual-checks.yml', 'release.yml'], 'CI 只保留手动诊断与 tag 触发的发布 workflow，不保留自动开发门禁');
  const manual = fs.readFileSync(path.join(workflowDir, 'manual-checks.yml'), 'utf8');
  assert.match(manual, /on:\n\s+workflow_dispatch:/, 'workflow 只能由 workflow_dispatch 显式触发');
  assert.ok(!/^\s+(push|pull_request|schedule|workflow_run):/m.test(manual), 'workflow 不得随 push / PR / 定时 / 其他运行自动触发');
  const releaseYml = fs.readFileSync(path.join(workflowDir, 'release.yml'), 'utf8');
  assert.match(releaseYml, /on:\n\s+push:\n\s+tags:/, '发布 workflow 只能由版本 tag 显式触发');
  assert.ok(!/^\s+(pull_request|schedule|workflow_dispatch):/m.test(releaseYml), '发布 workflow 不得随 PR / 定时触发');
  assert.ok(manual.includes('npm run check'), '手动诊断缺少密钥 + 类型检查');
  assert.ok(!/^\s*run:.*npm test/m.test(manual), '手动诊断不应常跑全量测试（由本地按需执行）');
  assert.ok(!manual.includes('check-all.ts --files'), '不应再使用已退役的 --files 选测');

  const checkAll = fs.readFileSync(path.resolve(root, 'platform/tools/check-all.ts'), 'utf8');
  assert.ok(checkAll.includes('check-secrets.ts'), '诊断缺少密钥不入库检查');
  assert.ok(checkAll.includes('typecheck.ts'), '诊断缺少类型检查');
  assert.ok(!checkAll.includes('check-impact.ts'), '诊断不应再依赖已退役的影响映射');

  // 设计层取消全量测试入口：仓库不再提供「一条命令跑全仓」的脚本，改由变更影响面选测。
  const pkg = JSON.parse(fs.readFileSync(path.resolve(root, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
  assert.equal(pkg.scripts.test, undefined, '不允许再提供全量测试脚本：全量会把本地流程拖死，测试范围必须按改动影响面选');
  assert.match(pkg.scripts['test:scope'] ?? '', /test-scope\.ts/, '按影响面选测必须走 platform/tools/test-scope.ts');
  assert.match(pkg.scripts['test:one'] ?? '', /--test$/, '单个/少量测试文件必须能直接跑：test:one <文件...>');
  const scope = pkg.scripts['test:scope'] ?? '';
  assert.ok(!scope.includes('*'), '选测脚本不得内嵌全仓 glob');
  // 选测的候选根必须覆盖全部维护中的测试目录形态，否则「按影响面选测」会漏掉新目录。
  // 根清单只有一份事实：选测脚本自己导出的 TEST_ROOTS，不在这里抄第二份。
  const coveredRoots = [...TEST_ROOTS];
  const tracked: string[] = [];
  // 产品模板里的 assets/<能力包> 是平台资产的逐字节副本（sha256 由 .provenance.json 与产品门禁双重校验，禁止本地修改），
  // 其测试归属上游平台套件，不重复纳入本仓测试覆盖统计；其余模板源码与测试仍必须被选测覆盖。
  const VENDORED_COPY = /^templates\/profiles\/[^/]+\/assets(\/|$)/;
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      if (['node_modules', 'archive', '.git', 'dist', 'build', 'out', 'coverage'].includes(entry.name)) continue;
      const rel = dir ? `${dir}/${entry.name}` : entry.name;
      if (isVendored(rel) || VENDORED_COPY.test(rel)) continue;
      if (entry.isDirectory()) walk(rel);
      else if (rel.endsWith('.test.ts')) tracked.push(rel);
    }
  };
  walk('');
  const uncovered = tracked.filter((file) => !coveredRoots.some((prefix) => file === prefix || file.startsWith(prefix + '/')));
  assert.deepEqual(uncovered, [], `选测候选根未覆盖维护中的测试：${uncovered.join(', ')}`);
  assert.ok(tracked.length >= 144, `活跃测试数量异常：${tracked.length}`);
  for (const file of [
    'tooling/shared/tests/validate-schemas.test.ts',
    'platform/tools/tests/uninstall-asset.test.ts',
    'tooling/workspace/tests/workspace.test.ts',
    'tooling/workspace/tests/autonomy.test.ts',
    'tooling/public-catalog/tests/public-catalog.test.ts',
    'tooling/registration-simulator/tests/registration-simulator.test.ts',
    'platform/tools/check-all.ts',
  ]) assert.ok(fs.existsSync(path.resolve(root, file)), `缺少指定套件或入口 ${file}`);
});

/* ---------- 阶段 2.0.2 独立复验：不可变性、原子性、webhook 与发布事实重验 ---------- */

test('G15. Store 与 fake ports 读写均返回不可变快照，外部修改不改写内部状态', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  const before = s.engine.snapshot();
  const view = s.engine.getRegistration({ registrationId: reg.registrationId, actor: s.actor });
  view.registration!.status = 'revoked';
  view.registration!.registrationRevision = 'r999';
  view.sync!.status = 'withdrawn';
  view.attempts![0]!.status = 'permanent_failed';
  const snap = s.engine.snapshot();
  snap.audit[0]!.event = 'TAMPERED';
  snap.leases[0]!.workerId = 'TAMPERED';
  const handle = s.ports.app.createRepositoryScopedToken(s.grant.installationId, 1001);
  s.ports.repo.getRepository(1001, handle).visibility = 'private';
  s.ports.app.getInstallationForRepository(1001).authorizationStatus = 'revoked';
  assert.deepEqual(s.engine.snapshot(), before);
  assert.equal(s.engine.reverify({ registrationId: reg.registrationId, actor: s.actor }).registration!.status, 'verified');
});

test('G16. 非法状态启动核验失败时回滚全部 lease/attempt，无部分状态残留', () => {
  const s = setup();
  s.declarations.delete(`${s.identity.repository_id}@${s.identity.sha}`);
  s.engine.processIntent({ intentId: s.submit().intentId });
  const reg = s.store.list()[0]!;
  assert.equal(reg.status, 'rejected');
  const before = s.engine.snapshot();
  const r = s.engine.reverify({ registrationId: reg.registrationId, actor: s.actor });
  assert.equal(r.error!.code, 'INVALID_TRANSITION');
  assert.deepEqual(s.engine.snapshot(), before);
});

test('G17. 原子提交门故障注入经真实 reverify 路径回滚，无残留 lease/attempt/revision', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  const before = s.engine.snapshot();
  const origCommit = s.store.commitVerification.bind(s.store);
  s.store.commitVerification = (..._args: Parameters<MemoryStore['commitVerification']>) => {
    throw Object.assign(new Error('FAULT_INJECTION:commit'), { code: 'FAULT_INJECTION:commit' });
  };
  const r = s.engine.reverify({ registrationId: reg.registrationId, actor: s.actor });
  assert.equal(r.error!.code, 'FAULT_INJECTION:commit');
  assert.deepEqual(s.engine.snapshot(), before);
  s.store.commitVerification = origCommit;
});

test('G18. webhook 在活动 lease 期间不消费 deliveryId，重放后完成重核验', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  s.clock.advance(60);
  s.store.claimVerification(reg.registrationId, 'worker-active', s.clock.nowIso(), 30);
  const d = delivery({ deliveryId: 'delivery-deferred' });
  const first = s.engine.applyEvent({ event: 'webhook_received', registrationId: reg.registrationId, delivery: d });
  assert.equal(first.status, 'deferred');
  assert.equal(first.errorCode, 'REQUEST_ALREADY_PROCESSING');
  s.clock.advance(60);
  const replay = s.engine.applyEvent({ event: 'webhook_replayed', registrationId: reg.registrationId, delivery: d });
  assert.equal(replay.errorCode ?? null, null);
  assert.equal(replay.registration!.status, 'verified');
  assert.ok(s.engine.snapshot().attempts.length > 1);
});

test('G19. 排队后仓库事实变化（archived/private/license）使发布 fail closed', () => {
  for (const patch of [{ archived: true }, { visibility: 'private' }, { licenseSpdx: 'Proprietary' }]) {
    const s = setup();
    s.run();
    const cmd = publishCommand(s.engine, 'demo-public');
    s.ports.repo.setFacts(1001, { ...s.facts, ...patch });
    const r = s.engine.publishCatalogSync(cmd);
    assert.equal(r.errorCode, 'STALE_PUBLISH_RESULT', JSON.stringify(patch));
    assert.equal(s.ports.publisher.queueCalls.length, 0);
  }
});

test('G20. 真实重叠核验：A 在 barrier 暂停期间 lease 过期、B 接管，A 迟到提交被 fencing 拒绝', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0]!;
  s.clock.advance(60);
  const leaseA = s.store.claimVerification(reg.registrationId, 'worker-A', s.clock.nowIso(), 30, 'task-A');
  let barrierHit = false;
  const lateA = s.engine.reverify({
    registrationId: reg.registrationId, actor: s.actor, workerId: 'worker-A',
    onBarrier: ({ lease }) => {
      barrierHit = true;
      assert.equal(lease.leaseId, leaseA.leaseId);
      s.clock.advance(60);
      const leaseB = s.store.claimVerification(reg.registrationId, 'worker-B', s.clock.nowIso(), 60, 'task-B');
      assert.equal(leaseB.fencingRevision, leaseA.fencingRevision + 1);
      const winB = s.engine.completeVerificationWithLease({
        registrationId: reg.registrationId, workerId: 'worker-B', leaseId: leaseB.leaseId,
        fencingRevision: leaseB.fencingRevision,
      });
      assert.equal(winB.registration!.status, 'verified');
    },
  });
  assert.equal(barrierHit, true);
  assert.equal(lateA.error!.code, 'REVISION_CONFLICT');
  assert.equal(s.store.list()[0]!.registrationRevision, s.engine.snapshot().registrations[0]!.registrationRevision);
});

test('G21. 交叉集成：许可证据/第三方许可状态/证据摘要缺失或非验证态时发布决策 fail closed', () => {
  for (const patch of [
    { licenseEvidenceStatus: 'unverified' },
    { licenseEvidenceStatus: undefined },
    { thirdPartyLicenseStatus: 'unclear' },
    { licenseEvidenceDigest: undefined },
  ]) {
    const s = setup();
    const facts: Record<string, unknown> = { ...s.facts };
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) delete facts[k];
      else facts[k] = v;
    }
    s.ports.repo.setFacts(1001, facts as unknown as RepositoryFacts);
    const r = s.run().result;
    assert.equal(r.decision?.eligible, false, JSON.stringify(patch));
    assert.equal((r.decision?.reasonCodes?.length ?? 0) > 0, true, JSON.stringify(patch));
    assert.equal(s.ports.publisher.queueCalls.length, 0);
  }
});
