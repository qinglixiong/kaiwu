import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createFakeClock, createFakeIdGenerator, createFakeOidcVerifier, createFakeGitHubAppPort,
  createFakeGitHubRepositoryPort, createFakeCatalogPublisher,
} from '../src/fake-ports.mjs';
import { createMemoryStore } from '../src/store.mjs';
import { createRegistrationEngine, FIXED_DECLARATION_PATH } from '../src/registration-engine.mjs';
import { DEFAULT_POLICY } from '../src/oidc-policy.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(HERE, '../../../platform/delivery/I01_build/tools/fixtures/developer-platform');
const STAGE2 = path.join(FIXTURES, 'stage2');
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const sha40 = 'f2eaae8f896b83d2291ca59b6b226039eaa7781d';
const newSha40 = 'a'.repeat(40);

function setup(over = {}) {
  const clock = createFakeClock(over.startIso ?? '2026-12-25T00:00:00Z');
  const ids = createFakeIdGenerator('sim');
  const identity = { ...read(path.join(STAGE2, 'workflow-identity.json')), ...(over.identity ?? {}) };
  const grant = { ...read(path.join(STAGE2, 'github-installation-grant.json')), ...(over.grant ?? {}) };
  const facts = { ...read(path.join(STAGE2, 'repository-facts.json')), ...(over.facts ?? {}) };
  const declaration = { ...read(path.join(FIXTURES, 'projects/public-opt-in.json')), ...(over.declaration ?? {}) };
  const tokens = new Map([['oidc-handle-1', identity]]);
  const grants = new Map([[1001, grant], ...(over.grants ?? [])]);
  const factsByRepo = new Map([[1001, facts], ...(over.factsByRepo ?? [])]);
  const declarations = new Map([[`${identity.repository_id}@${identity.sha}`, { path: FIXED_DECLARATION_PATH, commitSha: identity.sha, blobSha: newSha40, declaration }]]);
  const ports = {
    clock, idGenerator: ids,
    oidc: createFakeOidcVerifier(tokens),
    app: createFakeGitHubAppPort(grants),
    repo: createFakeGitHubRepositoryPort({ factsByRepo, declarations, failures: new Map() }),
    publisher: createFakeCatalogPublisher({ fail: Boolean(over.publishFail) }),
  };
  const store = over.store ?? createMemoryStore({ instanceId: 'instance-fixture', idGenerator: ids });
  const engine = createRegistrationEngine({ ports, policy: over.policy ?? DEFAULT_POLICY, store });
  const actor = { instanceId: 'instance-fixture', role: 'member' };
  const request = read(path.join(STAGE2, 'registration-intent-request.json'));
  const submit = (opt = {}) => engine.submitRegistrationIntent({
    request: opt.request ?? request,
    tokenHandle: opt.tokenHandle ?? 'oidc-handle-1',
    idempotencyKey: opt.idempotencyKey ?? 'key-1',
    instanceId: opt.instanceId ?? 'instance-fixture',
  });
  const run = (opt = {}) => {
    const intent = submit(opt);
    const result = intent.error ? { error: intent.error } : engine.processIntent({ tokenHandle: opt.tokenHandle ?? 'oidc-handle-1' });
    return { intent, result, snapshot: engine.snapshot() };
  };
  return { clock, ids, identity, grant, facts, declaration, tokens, grants, factsByRepo, declarations, ports, store, engine, actor, request, submit, run };
}
const delivery = (over = {}) => ({
  ...read(path.join(STAGE2, 'webhook-delivery.json')), ...over,
});
const hasError = (x, code) => x?.error?.code === code || x?.result?.errorCode === code;

/* ---------- A. OIDC 身份与请求边界（1–10） ---------- */

test('A1. 有效规范化身份可进入后续授权检查', () => {
  const s = setup();
  const intent = s.submit();
  assert.equal(intent.error, undefined);
  assert.equal(intent.status, 'pending');
  assert.equal(intent.schemaVersion, 'kaiwu.registration-intent-response/1');
  const r = s.engine.processIntent({ tokenHandle: 'oidc-handle-1' });
  assert.equal(r.registration.status, 'verified');
});

test('A2. issuer 不匹配拒绝', () => {
  const s = setup({ identity: { iss: 'https://evil.example' } });
  assert.equal(s.submit().error.code, 'OIDC_ISSUER_MISMATCH');
});

test('A3. audience 不匹配拒绝', () => {
  const s = setup({ identity: { aud: 'other-instance' } });
  assert.equal(s.submit().error.code, 'OIDC_AUDIENCE_MISMATCH');
});

test('A4. subject 不符合允许策略拒绝', () => {
  const s = setup({ identity: { sub: 'repo:attacker/evil:ref:refs/heads/main' } });
  assert.equal(s.submit().error.code, 'OIDC_SUBJECT_NOT_ALLOWED');
});

test('A5. token 过期 / nbf 未到拒绝', () => {
  const s = setup({ startIso: '2026-12-25T02:00:00Z' });
  assert.equal(s.submit().error.code, 'OIDC_TOKEN_EXPIRED');
  const s2 = setup({ identity: { nbf: 1798156800 + 3600 } });
  assert.equal(s2.submit().error.code, 'OIDC_TOKEN_EXPIRED');
});

test('A6. 重复 jti 拒绝', () => {
  const s = setup();
  assert.equal(s.submit().error, undefined);
  assert.equal(s.submit({ idempotencyKey: 'key-2' }).error.code, 'OIDC_TOKEN_REPLAYED');
});

test('A7. repository_id 与 API facts 不匹配拒绝', () => {
  const s = setup({ facts: { repositoryId: 9999, verifiedRepositoryId: 9999 } });
  const r = s.run().result;
  assert.equal(r.registration.status, 'suspended');
  assert.equal(r.errorCode, 'REPOSITORY_ID_MISMATCH');
});

test('A8. fork PR / 未允许 workflow_ref 拒绝', () => {
  const s = setup({ identity: { sub: 'repo:qinglixiong/kaiwu-fixture-public:pull_request:1', workflow_ref: 'fork/evil/.github/workflows/x.yml@refs/pull/1/merge' } });
  assert.equal(s.submit().error.code, 'OIDC_SUBJECT_NOT_ALLOWED');
  const s2 = setup({ identity: { workflow_ref: 'qinglixiong/kaiwu-fixture-public/.github/workflows/evil.yml@refs/heads/main' } });
  assert.equal(['OIDC_SUBJECT_NOT_ALLOWED', 'WORKFLOW_NOT_ALLOWED'].includes(s2.submit().error.code), true);
});

test('A9. JWT 原文不进入领域对象、审计、日志 fixture', () => {
  const s = setup();
  const { snapshot } = s.run();
  assert.equal(JSON.stringify(snapshot).includes('oidc-handle-1'), false);
  assert.equal(JSON.stringify(snapshot).includes('eyJ'), false);
});

test('A10. 任意 declarationPath 被拒绝，仅允许固定路径', () => {
  const s = setup();
  assert.equal(s.submit({ request: { ...s.request, declarationPath: '../../etc/passwd' } }).error.code, 'PROJECT_DECLARATION_INVALID');
});

/* ---------- B. GitHub App 授权与仓库事实（11–23） ---------- */

test('B11. App installation 不存在 → pending / APP_INSTALLATION_REQUIRED', () => {
  const s = setup({ grants: new Map() });
  s.grants.delete(1001);
  const r = s.run().result;
  assert.equal(r.registration.status, 'pending');
  assert.equal(r.errorCode, 'APP_INSTALLATION_REQUIRED');
});

test('B12. repository 不在 selected 范围 → pending，不产生 Verification', () => {
  const s = setup({ grant: { selectedRepositoryIds: [9999] } });
  const r = s.run().result;
  assert.equal(r.registration.status, 'pending');
  assert.equal(r.errorCode, 'APP_REPOSITORY_NOT_SELECTED');
  assert.equal(s.engine.snapshot().attempts.every((a) => a.status !== 'succeeded'), true);
});

test('B13. installation revoked → suspended 并撤下目录', () => {
  const s = setup({ grant: { authorizationStatus: 'revoked' } });
  const r = s.run().result;
  assert.equal(r.registration.status, 'suspended');
  assert.equal(r.errorCode, 'APP_INSTALLATION_REVOKED');
  assert.equal(s.engine.snapshot().syncs[0].status, 'withdrawn');
});

test('B14. permissions 不足 → pending，不能自动申请更大权限', () => {
  const s = setup({ grant: { permissions: { metadata: 'read', contents: 'write' } } });
  const r = s.run().result;
  assert.equal(r.registration.status, 'pending');
  assert.equal(r.errorCode, 'APP_PERMISSION_INSUFFICIENT');
});

test('B15. GitHub API 事实与 OIDC repo/owner ID 一致 → 核验继续', () => {
  const s = setup();
  const r = s.run().result;
  assert.equal(r.registration.status, 'verified');
  assert.equal(r.sync.status, 'queued');
});

test('B16. ownerId 不一致 → suspended', () => {
  const s = setup({ facts: { ownerId: 9999, verifiedOwnerId: 9999 } });
  const r = s.run().result;
  assert.equal(r.registration.status, 'suspended');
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
  assert.equal(r.registration.status, 'rejected');
  assert.equal(r.errorCode, 'REPOSITORY_BINDING_CONFLICT');
});

test('B18. 同 repositoryId 重复并发请求只产生一个活动 Registration', () => {
  const s = setup();
  s.tokens.set('oidc-handle-2', { ...s.identity, jti: 'jti-concurrent-002' });
  const a = s.submit({ idempotencyKey: 'k1' });
  const b = s.submit({ idempotencyKey: 'k2', tokenHandle: 'oidc-handle-2' });
  assert.equal(a.registrationId, b.registrationId);
  s.engine.processIntent({ tokenHandle: 'oidc-handle-1' });
  assert.equal(s.store.list().length, 1);
});

test('B19. 仓库改名且 repoId/ownerId 不变 → canonicalFullName 更新', () => {
  const s = setup();
  s.run();
  const renamed = { ...s.facts, canonicalFullName: 'qinglixiong/kaiwu-renamed' };
  s.ports.repo.setFacts(1001, renamed);
  const ev = s.engine.applyEvent({ event: 'repository_renamed', registrationId: s.store.list()[0].registrationId });
  assert.equal(ev.registration.status, 'verified');
  assert.equal(ev.registration.canonicalFullName, 'qinglixiong/kaiwu-renamed');
});

test('B20. owner transfer → suspended，Registration.ownerId 保持原值', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0];
  const before = reg.ownerId;
  s.ports.repo.setFacts(1001, { ...s.facts, ownerId: 3003, verifiedOwnerId: 3003, canonicalFullName: 'new-owner/kaiwu-fixture-public' });
  const ev = s.engine.applyEvent({ event: 'repository_transferred', registrationId: reg.registrationId });
  assert.equal(ev.registration.status, 'suspended');
  assert.equal(ev.registration.ownerId, before);
  assert.equal(s.engine.snapshot().syncs[0].status, 'withdrawn');
});

test('B21. Public→Private → PublicationDecision 不 eligible、CatalogSync withdrawn', () => {
  const s = setup();
  s.run();
  s.ports.repo.setFacts(1001, { ...s.facts, visibility: 'private' });
  const ev = s.engine.applyEvent({ event: 'repository_became_private', registrationId: s.store.list()[0].registrationId });
  assert.equal(ev.decision.eligible, false);
  assert.ok(ev.decision.reasonCodes.includes('REPOSITORY_NOT_PUBLIC'));
  assert.equal(ev.sync.status, 'withdrawn');
});

test('B22. archived → archived / withdrawn', () => {
  const s = setup();
  s.run();
  s.ports.repo.setFacts(1001, { ...s.facts, archived: true });
  const ev = s.engine.applyEvent({ event: 'repository_archived', registrationId: s.store.list()[0].registrationId });
  assert.equal(ev.registration.status, 'archived');
  assert.equal(ev.sync.status, 'withdrawn');
});

test('B23. API 429/5xx/timeout → retrying，不能生成新 Verification', () => {
  const s = setup();
  s.ports.repo.setFailure('getRepository', 'PROVIDER_RATE_LIMITED');
  const r = s.run().result;
  assert.equal(r.registration.status, 'retrying');
  assert.equal(r.errorCode, 'PROVIDER_RATE_LIMITED');
  assert.ok(s.engine.snapshot().attempts.every((a) => a.status !== 'succeeded'));
});

/* ---------- C. 声明与发布资格（24–32） ---------- */

test('C24. declaration 缺失/Schema 非法 → rejected', () => {
  const s = setup();
  s.declarations.clear();
  const r = s.run().result;
  assert.equal(r.registration.status, 'rejected');
  assert.equal(r.errorCode, 'PROJECT_DECLARATION_MISSING');
  const s2 = setup();
  s2.declarations.set(`${s2.identity.repository_id}@${s2.identity.sha}`, {
    path: FIXED_DECLARATION_PATH, commitSha: s2.identity.sha, blobSha: newSha40,
    declaration: { ...s2.declaration, projectId: 'INVALID_ID' },
  });
  const r2 = s2.run().result;
  assert.equal(r2.registration.status, 'rejected');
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
  assert.equal(r.registration.status, 'rejected');
  assert.equal(r.errorCode, 'PROJECT_ID_CONFLICT');
});

test('C26. declaration 仓库定位与 OIDC/API 身份不符 → rejected', () => {
  const s = setup({ declaration: { repository: { provider: 'github', owner: 'attacker', name: 'spoofed' } } });
  const r = s.run().result;
  assert.equal(r.registration.status, 'rejected');
  assert.equal(r.errorCode, 'DECLARATION_REPOSITORY_MISMATCH');
});

test('C27. optIn=false → Registration 可 verified，但 CatalogSync not_requested', () => {
  const s = setup({ declaration: { publication: { optIn: false } } });
  const r = s.run().result;
  assert.equal(r.registration.status, 'verified');
  assert.equal(r.sync.status, 'not_requested');
  assert.equal(r.decision.eligible, false);
});

test('C28. optIn=true 且所有事实满足 → eligible + queued', () => {
  const s = setup();
  const r = s.run().result;
  assert.equal(r.decision.eligible, true);
  assert.equal(r.sync.status, 'queued');
});

test('C29. optIn 从 true 改 false → withdrawn', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0];
  const decl = s.declarations.get(`${s.identity.repository_id}@${s.identity.sha}`);
  s.declarations.set(`${s.identity.repository_id}@${s.identity.sha}`, {
    ...decl, declaration: { ...decl.declaration, publication: { optIn: false } },
  });
  const ev = s.engine.reverify({ registrationId: reg.registrationId, actor: s.actor });
  assert.equal(ev.registration.status, 'verified');
  assert.equal(ev.decision.eligible, false);
  assert.equal(ev.sync.status, 'withdrawn');
});

test('C30. 核验过期 → stale，不能沿用 published', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0];
  s.engine.publishCatalogSync({ projectId: reg.projectId });
  assert.equal(s.engine.snapshot().syncs[0].status, 'published');
  const ev = s.engine.applyEvent({ event: 'verification_expired', registrationId: reg.registrationId });
  assert.equal(ev.registration.status, 'stale');
  assert.equal(s.engine.snapshot().syncs[0].status, 'withdrawn');
});

test('C31. Private→Public 不自动发布，必须新核验并显式 opt-in', () => {
  const s = setup({ facts: { visibility: 'private' }, declaration: { publication: { optIn: false } } });
  const r = s.run().result;
  assert.equal(r.registration.status, 'verified');
  assert.equal(r.decision.eligible, false);
  s.ports.repo.setFacts(1001, { ...s.facts, visibility: 'public' });
  const ev = s.engine.reverify({ registrationId: r.registration.registrationId, actor: s.actor });
  assert.equal(ev.decision.eligible, false);
  assert.ok(ev.decision.reasonCodes.includes('PUBLICATION_OPT_IN_REQUIRED'));
  assert.notEqual(ev.sync.status, 'published');
});

test('C32. license 不符合权威策略 → 不公开', () => {
  const s = setup({ facts: { licenseSpdx: 'AGPL-3.0-only' } });
  const r = s.run().result;
  assert.equal(r.registration.status, 'verified');
  assert.equal(r.decision.eligible, false);
  assert.ok(r.decision.reasonCodes.includes('LICENSE_REQUIRED'));
  assert.equal(r.sync.status, 'withdrawn');
});

/* ---------- D. 幂等、重试、并发和 Webhook（33–42） ---------- */

test('D33. 相同 Idempotency-Key + 相同请求返回同一 intent', () => {
  const s = setup();
  const a = s.submit({ idempotencyKey: 'same-key' });
  const b = s.submit({ idempotencyKey: 'same-key' });
  assert.equal(a.intentId, b.intentId);
  assert.equal(s.engine.snapshot().registrations.length, 1);
});

test('D34. 相同 key + 不同请求体返回 IDEMPOTENCY_KEY_REUSED', () => {
  const s = setup();
  const first = s.submit({ idempotencyKey: 'same-key' });
  assert.equal(first.error, undefined);
  const second = s.submit({ idempotencyKey: 'same-key', request: { ...s.request, extraField: 'different-body' } });
  assert.equal(second.error.code, 'IDEMPOTENCY_KEY_REUSED');
});

test('D35. transient failure 按注入 clock 退避重试且次数有界', () => {
  const s = setup();
  s.ports.repo.setFailure('getRepository', 'PROVIDER_UNAVAILABLE');
  s.run();
  for (let i = 0; i < 8; i++) {
    s.clock.advance(900);
    s.engine.applyEvent({ event: 'retry_due', registrationId: s.store.list()[0].registrationId });
  }
  const reg = s.store.list()[0];
  assert.equal(reg.status, 'stale');
  assert.ok(reg.failureCount <= 5);
});

test('D36. permanent failure 不重试', () => {
  const s = setup();
  s.ports.repo.setFailure('readFileAtCommit', 'PROJECT_DECLARATION_INVALID');
  const r = s.run().result;
  assert.equal(r.registration.status, 'rejected');
  assert.equal(r.registration.nextVerificationAt, undefined);
  const ev = s.engine.applyEvent({ event: 'retry_due', registrationId: r.registration.registrationId });
  assert.equal(ev.skipped, true);
});

test('D37. lease 过期 worker 的迟到结果不得覆盖新 revision', () => {
  const s = setup();
  s.run();
  const old = s.store.list()[0];
  s.engine.reverify({ registrationId: old.registrationId, actor: s.actor });
  const current = s.store.list()[0];
  assert.notEqual(current.registrationRevision, old.registrationRevision);
  const late = s.engine.reverify({ registrationId: old.registrationId, expectedRevision: old.registrationRevision, actor: s.actor });
  assert.equal(late.error?.code ?? late.errorCode, 'REVISION_CONFLICT');
  assert.equal(s.store.list()[0].registrationRevision, current.registrationRevision);
});

test('D38. 重复 webhook delivery 不重复执行副作用', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0];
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
  const reg = s.store.list()[0];
  const before = { canonicalFullName: reg.canonicalFullName, ownerId: reg.ownerId, repositoryId: reg.repositoryId };
  const d = delivery({ deliveryId: 'delivery-2', payloadHash: 'b'.repeat(64) });
  s.engine.applyEvent({ event: 'webhook_received', registrationId: reg.registrationId, delivery: d });
  const after = s.store.list()[0];
  assert.equal(after.canonicalFullName, before.canonicalFullName);
  assert.equal(after.ownerId, before.ownerId);
  assert.equal(after.repositoryId, before.repositoryId);
});

test('D40. 用户撤销后迟到 worker 不得恢复 verified/published', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0];
  s.engine.withdraw({ registrationId: reg.registrationId, expectedRevision: reg.registrationRevision, actor: s.actor });
  const late = s.engine.reverify({ registrationId: reg.registrationId, actor: s.actor });
  assert.equal(late.lateWriteRejected, true);
  assert.equal(s.store.list()[0].status, 'revoked');
  assert.equal(s.engine.snapshot().syncs[0].status, 'withdrawn');
});

test('D41. Catalog publish 失败只影响 CatalogSync，不回滚合法 Registration', () => {
  const s = setup({ publishFail: true });
  s.run();
  const reg = s.store.list()[0];
  assert.equal(reg.status, 'verified');
  const r = s.engine.publishCatalogSync({ projectId: reg.projectId });
  assert.equal(r.sync.status, 'retrying');
  assert.equal(r.sync.lastErrorCode, 'PROVIDER_UNAVAILABLE');
  assert.equal(s.store.list()[0].status, 'verified');
});

test('D42. 同输入事件重放产生确定性输出', () => {
  const events = [
    { event: 'webhook_received', delivery: delivery({ deliveryId: 'det-1' }) },
    { event: 'repository_archived' },
    { event: 'catalog_publish_failed' },
  ];
  const s1 = setup();
  s1.run();
  s1.engine.replay(events);
  const s2 = setup();
  s2.run();
  s2.engine.replay(events);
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
  assert.equal(r.decision.eligible, false);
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
  const reg = s.store.list()[0];
  const other = s.engine.getRegistration({ registrationId: reg.registrationId, actor: { instanceId: 'other-instance', role: 'member' } });
  assert.equal(other.error.code, 'FORBIDDEN');
});

test('E46. 未授权用户查询私有 registration 返回统一安全错误', () => {
  const s = setup();
  s.run();
  const reg = s.store.list()[0];
  const anonymous = s.engine.getRegistration({ registrationId: reg.registrationId, actor: null });
  const member = s.engine.getRegistration({ registrationId: reg.registrationId, actor: s.actor });
  assert.equal(anonymous.error.code, 'FORBIDDEN');
  assert.equal(member.registration.registrationId, reg.registrationId);
});
