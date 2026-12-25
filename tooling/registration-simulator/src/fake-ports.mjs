// 仅用于确定性测试的 fake ports；不是生产信任来源，不含真实 token/JWT/私钥/网络调用。
export function createFakeClock(startIso = '2026-12-25T00:00:00Z') {
  let ms = Date.parse(startIso);
  return {
    nowIso: () => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    nowEpoch: () => Math.floor(ms / 1000),
    advance: (seconds) => { ms += seconds * 1000; },
  };
}

export function createFakeIdGenerator(prefix = 'sim') {
  const counters = new Map();
  return {
    next(kind) {
      const n = (counters.get(kind) ?? 0) + 1;
      counters.set(kind, n);
      const tag = {
        intent: 'ri', registration: 'reg', attempt: 'att', sync: 'sync', correlation: 'corr',
        delivery: 'delivery', lease: 'lease', verification: 'verification',
      }[kind] ?? kind;
      return `${prefix}_${tag}_${String(n).padStart(3, '0')}`;
    },
  };
}

export function createFakeOidcVerifier(tokens = new Map()) {
  return {
    verify(token) {
      const claims = tokens.get(token);
      if (!claims) { const e = new Error('OIDC_INVALID'); e.code = 'OIDC_INVALID'; throw e; }
      return claims;
    },
  };
}

const deepFreeze = (obj) => {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    for (const v of Object.values(obj)) deepFreeze(v);
    Object.freeze(obj);
  }
  return obj;
};
export const HANDLE_MARKER = Symbol('fake-ephemeral-token-handle');
export function createFakeGitHubAppPort(grantsByRepo = new Map(), idGenerator = null) {
  return {
    getInstallationForRepository(repositoryId) {
      const grant = grantsByRepo.get(repositoryId);
      if (!grant) { const e = new Error('APP_INSTALLATION_REQUIRED'); e.code = 'APP_INSTALLATION_REQUIRED'; throw e; }
      if (grant.authorizationStatus === 'revoked') { const e = new Error('APP_INSTALLATION_REVOKED'); e.code = 'APP_INSTALLATION_REVOKED'; throw e; }
      if (grant.authorizationStatus !== 'active') { const e = new Error('APP_INSTALLATION_REQUIRED'); e.code = 'APP_INSTALLATION_REQUIRED'; throw e; }
      if (grant.repositorySelection === 'selected' && !(grant.selectedRepositoryIds ?? []).includes(repositoryId)) {
        const e = new Error('APP_REPOSITORY_NOT_SELECTED'); e.code = 'APP_REPOSITORY_NOT_SELECTED'; throw e;
      }
      if (grant.permissions?.metadata !== 'read' || grant.permissions?.contents !== 'read') {
        const e = new Error('APP_PERMISSION_INSUFFICIENT'); e.code = 'APP_PERMISSION_INSUFFICIENT'; throw e;
      }
      return structuredClone(grant);
    },
    createRepositoryScopedToken(installationId, repositoryId) {
      return Object.freeze({
        [HANDLE_MARKER]: true,
        handleId: idGenerator ? idGenerator.next('handle') : `handle_${installationId}_${repositoryId}`,
        installationId,
        repositoryId,
      });
    },
  };
}

export class FakeGitHubRepositoryPort {
  constructor({ factsByRepo = new Map(), declarations = new Map(), failures = new Map(), branchHeads = new Map(), expectedInstallations = new Map() } = {}) {
    this.facts = factsByRepo;
    this.declarations = declarations; // key: `${repositoryId}@${commitSha}` -> immutable snapshot
    this.failures = failures;
    this.branchHeads = branchHeads; // repositoryId -> latest commitSha
    this.expectedInstallations = expectedInstallations; // repositoryId -> installationId
    this.reads = { getRepository: 0, readFileAtCommit: 0, getLatestCommitSha: 0 };
    this.trace = [];
  }
  assertHandle(handle, repositoryId) {
    if (!handle || handle[HANDLE_MARKER] !== true || !Number.isInteger(handle.installationId) || handle.installationId < 1
      || handle.repositoryId !== repositoryId || this.expectedInstallations.get(repositoryId) !== handle.installationId) {
      const e = new Error('APP_PERMISSION_INSUFFICIENT');
      e.code = 'APP_PERMISSION_INSUFFICIENT';
      throw e;
    }
  }
  maybeFail(key) {
    const code = this.failures.get(key);
    if (code) { const e = new Error(code); e.code = code; throw e; }
  }
  getRepository(repositoryId, handle) {
    this.reads.getRepository += 1;
    this.trace.push(`getRepository:${repositoryId}`);
    this.assertHandle(handle, repositoryId);
    this.maybeFail('getRepository');
    const facts = this.facts.get(repositoryId);
    if (!facts) { const e = new Error('REPOSITORY_NOT_FOUND'); e.code = 'REPOSITORY_NOT_FOUND'; throw e; }
    return structuredClone(facts);
  }
  readFileAtCommit(repositoryId, commitSha, fixedPath, handle) {
    this.reads.readFileAtCommit += 1;
    this.trace.push(`readFileAtCommit:${repositoryId}@${commitSha}`);
    this.assertHandle(handle, repositoryId);
    this.maybeFail('readFileAtCommit');
    const snap = this.declarations.get(`${repositoryId}@${commitSha}`);
    if (!snap || snap.path !== fixedPath) { const e = new Error('PROJECT_DECLARATION_MISSING'); e.code = 'PROJECT_DECLARATION_MISSING'; throw e; }
    return structuredClone(snap);
  }
  getLatestCommitSha(repositoryId, handle) {
    this.reads.getLatestCommitSha += 1;
    this.trace.push(`getLatestCommitSha:${repositoryId}`);
    this.assertHandle(handle, repositoryId);
    const sha = this.branchHeads.get(repositoryId);
    if (!sha) { const e = new Error('REPOSITORY_NOT_FOUND'); e.code = 'REPOSITORY_NOT_FOUND'; throw e; }
    return sha;
  }
  setFacts(repositoryId, facts) { this.facts.set(repositoryId, structuredClone(facts)); }
  /** Git commit 不可变：同 SHA 同内容幂等，不同 blob/declaration 拒绝 */
  setDeclaration(repositoryId, commitSha, snap, { advanceHead = false } = {}) {
    const key = `${repositoryId}@${commitSha}`;
    const existing = this.declarations.get(key);
    if (existing) {
      if (existing.blobSha !== snap.blobSha || JSON.stringify(existing.declaration) !== JSON.stringify(snap.declaration)) {
        const e = new Error('DECLARATION_SNAPSHOT_IMMUTABLE');
        e.code = 'DECLARATION_SNAPSHOT_IMMUTABLE';
        throw e;
      }
      return existing;
    }
    const frozen = deepFreeze(structuredClone(snap));
    this.declarations.set(key, frozen);
    if (advanceHead) this.branchHeads.set(repositoryId, commitSha);
    return frozen;
  }
  advanceBranch(repositoryId, commitSha, snap) {
    return this.setDeclaration(repositoryId, commitSha, snap, { advanceHead: true });
  }
  setFailure(key, code) { if (code) this.failures.set(key, code); else this.failures.delete(key); }
}
export function createFakeGitHubRepositoryPort(options) { return new FakeGitHubRepositoryPort(options); }

export class FakeCatalogPublisher {
  constructor({ fail = false, failWithdraw = false } = {}) {
    this.fail = fail;
    this.failWithdraw = failWithdraw;
    this.projections = new Map(); // key `${projectId}:${decisionRevision}:${syncRevision}` -> projection
    this.queueCalls = [];
    this.withdrawals = [];
  }
  preview(projection) { return { ok: true, projection }; }
  queue({ projectId, decisionRevision, syncRevision, projection }) {
    this.queueCalls.push({ projectId, decisionRevision, syncRevision, projection });
    this.projections.set(`${projectId}:${decisionRevision}:${syncRevision}`, projection);
    if (this.fail) return { ok: false, errorCode: 'PROVIDER_UNAVAILABLE' };
    return { ok: true, status: 'published', publishedProjectionRevision: `${decisionRevision}:${syncRevision}` };
  }
  withdraw({ projectId, decisionRevision, syncRevision }) {
    if (this.failWithdraw) return { ok: false, errorCode: 'PROVIDER_UNAVAILABLE' };
    this.withdrawals.push({ projectId, decisionRevision, syncRevision });
    return { ok: true, status: 'withdrawn', projectId };
  }
}
export function createFakeCatalogPublisher(options) { return new FakeCatalogPublisher(options); }
