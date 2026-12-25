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
      const tag = { intent: 'ri', registration: 'reg', attempt: 'att', sync: 'sync', correlation: 'corr', delivery: 'delivery' }[kind] ?? kind;
      return `${prefix}_${tag}_${String(n).padStart(3, '0')}`;
    },
  };
}

export function createFakeOidcVerifier(tokens = new Map()) {
  return {
    // token 只能是不透明句柄；不接受/返回 JWT 原文
    verify(token) {
      const claims = tokens.get(token);
      if (!claims) { const e = new Error('OIDC_INVALID'); e.code = 'OIDC_INVALID'; throw e; }
      return claims;
    },
  };
}

const HANDLE_MARKER = Symbol('fake-ephemeral-token-handle');
export function createFakeGitHubAppPort(grantsByRepo = new Map()) {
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
      return grant;
    },
    createRepositoryScopedToken(installationId, repositoryId) {
      return Object.freeze({ [HANDLE_MARKER]: true, installationId, repositoryId });
    },
  };
}

export function createFakeGitHubRepositoryPort({ factsByRepo = new Map(), declarations = new Map(), failures = new Map() } = {}) {
  const maybeFail = (key) => {
    const code = failures.get(key);
    if (code) { const e = new Error(code); e.code = code; throw e; }
  };
  return {
    getRepository(repositoryId) {
      maybeFail('getRepository');
      const facts = factsByRepo.get(repositoryId);
      if (!facts) { const e = new Error('REPOSITORY_NOT_FOUND'); e.code = 'REPOSITORY_NOT_FOUND'; throw e; }
      return facts;
    },
    readFileAtCommit(repositoryId, commitSha, fixedPath) {
      maybeFail('readFileAtCommit');
      const snap = declarations.get(`${repositoryId}@${commitSha}`);
      if (!snap || snap.path !== fixedPath) { const e = new Error('PROJECT_DECLARATION_MISSING'); e.code = 'PROJECT_DECLARATION_MISSING'; throw e; }
      return snap;
    },
    setFacts(repositoryId, facts) { factsByRepo.set(repositoryId, facts); },
    setDeclaration(repositoryId, commitSha, snap) { declarations.set(`${repositoryId}@${commitSha}`, snap); },
    setFailure(key, code) { if (code) failures.set(key, code); else failures.delete(key); },
  };
}

export function createFakeCatalogPublisher({ fail = false } = {}) {
  return {
    preview: (projection) => ({ ok: true, projection }),
    queue: ({ projectId, decisionRevision }) => {
      if (fail) return { ok: false, errorCode: 'PROVIDER_UNAVAILABLE' };
      return { ok: true, status: 'published', publishedProjectionRevision: `${decisionRevision}:${projectId}` };
    },
    withdraw: ({ projectId }) => ({ ok: true, status: 'withdrawn', projectId }),
  };
}
