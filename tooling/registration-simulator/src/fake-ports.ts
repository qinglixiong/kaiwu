// 仅用于确定性测试的 fake ports；不是生产信任来源，不含真实 token/JWT/私钥/网络调用。
import type {
  GitHubInstallationGrant,
  ProjectDeclaration,
  PublicProjection,
  RepositoryFacts,
  WorkflowIdentity,
} from '../../shared/contract-types.ts';
import type {
  CatalogPublisherPort,
  Clock,
  GitHubAppPort,
  GitHubRepositoryPort,
  IdGenerator,
  OidcVerifier,
  PublishProjectionInput,
  PublishQueueResult,
  RepositoryDeclarationSnapshot,
  WithdrawProjectionInput,
  WithdrawProjectionResult,
} from './types.ts';

const codedError = (code: string): Error & { code: string } => Object.assign(new Error(code), { code });

export function createFakeClock(startIso = '2026-12-25T00:00:00Z'): Clock {
  let ms = Date.parse(startIso);
  return {
    nowIso: () => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    nowEpoch: () => Math.floor(ms / 1000),
    advance: (seconds: number) => { ms += seconds * 1000; },
  };
}

export function createFakeIdGenerator(prefix = 'sim'): IdGenerator {
  const counters = new Map<string, number>();
  const tags: Record<string, string> = {
    intent: 'ri', registration: 'reg', attempt: 'att', sync: 'sync', correlation: 'corr',
    delivery: 'delivery', lease: 'lease', verification: 'verification',
  };
  return {
    next(kind: string): string {
      const n = (counters.get(kind) ?? 0) + 1;
      counters.set(kind, n);
      const tag = tags[kind] ?? kind;
      return `${prefix}_${tag}_${String(n).padStart(3, '0')}`;
    },
  };
}

export function createFakeOidcVerifier(tokens: Map<string, WorkflowIdentity> = new Map()): OidcVerifier {
  return {
    verify(token: string): WorkflowIdentity {
      const claims = tokens.get(token);
      if (!claims) throw codedError('OIDC_INVALID');
      return claims;
    },
  };
}

const deepFreeze = <T>(obj: T): T => {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    for (const v of Object.values(obj as Record<string, unknown>)) deepFreeze(v);
    Object.freeze(obj);
  }
  return obj;
};
export const HANDLE_MARKER: unique symbol = Symbol('fake-ephemeral-token-handle');

export interface RepositoryScopedTokenHandle {
  readonly [HANDLE_MARKER]: true;
  readonly handleId: string;
  readonly installationId: number;
  readonly repositoryId: number;
}

export interface FakeGitHubAppPort extends GitHubAppPort {
  getInstallationForRepository(repositoryId: number): GitHubInstallationGrant;
  createRepositoryScopedToken(installationId: number, repositoryId: number): Readonly<RepositoryScopedTokenHandle>;
}

export function createFakeGitHubAppPort(
  grantsByRepo: Map<number, GitHubInstallationGrant> = new Map(),
  idGenerator: IdGenerator | null = null,
): FakeGitHubAppPort {
  return {
    getInstallationForRepository(repositoryId: number): GitHubInstallationGrant {
      const grant = grantsByRepo.get(repositoryId);
      if (!grant) throw codedError('APP_INSTALLATION_REQUIRED');
      if (grant.authorizationStatus === 'revoked') throw codedError('APP_INSTALLATION_REVOKED');
      if (grant.authorizationStatus !== 'active') throw codedError('APP_INSTALLATION_REQUIRED');
      if (grant.repositorySelection === 'selected' && !(grant.selectedRepositoryIds ?? []).includes(repositoryId)) {
        throw codedError('APP_REPOSITORY_NOT_SELECTED');
      }
      if (grant.permissions?.metadata !== 'read' || grant.permissions?.contents !== 'read') {
        throw codedError('APP_PERMISSION_INSUFFICIENT');
      }
      return structuredClone(grant);
    },
    createRepositoryScopedToken(installationId: number, repositoryId: number): Readonly<RepositoryScopedTokenHandle> {
      return Object.freeze({
        [HANDLE_MARKER]: true as const,
        handleId: idGenerator ? idGenerator.next('handle') : `handle_${installationId}_${repositoryId}`,
        installationId,
        repositoryId,
      });
    },
  };
}

export interface FakeGitHubRepositoryPortOptions {
  factsByRepo?: Map<number, RepositoryFacts>;
  declarations?: Map<string, RepositoryDeclarationSnapshot>;
  failures?: Map<string, string>;
  branchHeads?: Map<number, string>;
  expectedInstallations?: Map<number, number>;
}

export class FakeGitHubRepositoryPort implements GitHubRepositoryPort {
  facts: Map<number, RepositoryFacts>;
  declarations: Map<string, RepositoryDeclarationSnapshot>;
  failures: Map<string, string>;
  branchHeads: Map<number, string>;
  expectedInstallations: Map<number, number>;
  reads: { getRepository: number; readFileAtCommit: number; getLatestCommitSha: number };
  trace: string[];

  constructor({
    factsByRepo = new Map(),
    declarations = new Map(),
    failures = new Map(),
    branchHeads = new Map(),
    expectedInstallations = new Map(),
  }: FakeGitHubRepositoryPortOptions = {}) {
    this.facts = factsByRepo;
    this.declarations = declarations; // key: `${repositoryId}@${commitSha}` -> immutable snapshot
    this.failures = failures;
    this.branchHeads = branchHeads; // repositoryId -> latest commitSha
    this.expectedInstallations = expectedInstallations; // repositoryId -> installationId
    this.reads = { getRepository: 0, readFileAtCommit: 0, getLatestCommitSha: 0 };
    this.trace = [];
  }
  assertHandle(handle: unknown, repositoryId: number): void {
    const record = handle && typeof handle === 'object' ? handle as Record<PropertyKey, unknown> : null;
    const installationId = record?.installationId;
    if (!record || record[HANDLE_MARKER] !== true || typeof installationId !== 'number' || !Number.isInteger(installationId) || installationId < 1
      || record.repositoryId !== repositoryId || this.expectedInstallations.get(repositoryId) !== installationId) {
      throw codedError('APP_PERMISSION_INSUFFICIENT');
    }
  }
  maybeFail(key: string): void {
    const code = this.failures.get(key);
    if (code) throw codedError(code);
  }
  getRepository(repositoryId: number, handle: unknown): RepositoryFacts {
    this.reads.getRepository += 1;
    this.trace.push(`getRepository:${repositoryId}`);
    this.assertHandle(handle, repositoryId);
    this.maybeFail('getRepository');
    const facts = this.facts.get(repositoryId);
    if (!facts) throw codedError('REPOSITORY_NOT_FOUND');
    return structuredClone(facts);
  }
  readFileAtCommit(repositoryId: number, commitSha: string, fixedPath: string, handle: unknown): RepositoryDeclarationSnapshot {
    this.reads.readFileAtCommit += 1;
    this.trace.push(`readFileAtCommit:${repositoryId}@${commitSha}`);
    this.assertHandle(handle, repositoryId);
    this.maybeFail('readFileAtCommit');
    const snap = this.declarations.get(`${repositoryId}@${commitSha}`);
    if (!snap || snap.path !== fixedPath) throw codedError('PROJECT_DECLARATION_MISSING');
    return structuredClone(snap);
  }
  getLatestCommitSha(repositoryId: number, handle: unknown): string {
    this.reads.getLatestCommitSha += 1;
    this.trace.push(`getLatestCommitSha:${repositoryId}`);
    this.assertHandle(handle, repositoryId);
    const sha = this.branchHeads.get(repositoryId);
    if (!sha) throw codedError('REPOSITORY_NOT_FOUND');
    return sha;
  }
  setFacts(repositoryId: number, facts: RepositoryFacts): void { this.facts.set(repositoryId, structuredClone(facts)); }
  /** Git commit 不可变：同 SHA 同内容幂等，不同 blob/declaration 拒绝 */
  setDeclaration(repositoryId: number, commitSha: string, snap: RepositoryDeclarationSnapshot, { advanceHead = false }: { advanceHead?: boolean } = {}): RepositoryDeclarationSnapshot {
    const key = `${repositoryId}@${commitSha}`;
    const existing = this.declarations.get(key);
    if (existing) {
      if (existing.blobSha !== snap.blobSha || JSON.stringify(existing.declaration) !== JSON.stringify(snap.declaration)) {
        throw codedError('DECLARATION_SNAPSHOT_IMMUTABLE');
      }
      return existing;
    }
    const frozen = deepFreeze(structuredClone(snap));
    this.declarations.set(key, frozen);
    if (advanceHead) this.branchHeads.set(repositoryId, commitSha);
    return frozen;
  }
  advanceBranch(repositoryId: number, commitSha: string, snap: RepositoryDeclarationSnapshot): RepositoryDeclarationSnapshot {
    return this.setDeclaration(repositoryId, commitSha, snap, { advanceHead: true });
  }
  setFailure(key: string, code: string | undefined): void { if (code) this.failures.set(key, code); else this.failures.delete(key); }
}
export function createFakeGitHubRepositoryPort(options: FakeGitHubRepositoryPortOptions = {}): FakeGitHubRepositoryPort {
  return new FakeGitHubRepositoryPort(options);
}

export interface FakeCatalogPublisherOptions {
  fail?: boolean;
  failWithdraw?: boolean;
}

export interface QueueCallRecord {
  projectId: string;
  decisionRevision: string;
  syncRevision: number;
  projection: PublicProjection;
}

export interface WithdrawCallRecord {
  projectId: string;
  decisionRevision: string;
  syncRevision: number;
}

export class FakeCatalogPublisher implements CatalogPublisherPort {
  fail: boolean;
  failWithdraw: boolean;
  projections: Map<string, PublicProjection>;
  queueCalls: QueueCallRecord[];
  withdrawals: WithdrawCallRecord[];

  constructor({ fail = false, failWithdraw = false }: FakeCatalogPublisherOptions = {}) {
    this.fail = fail;
    this.failWithdraw = failWithdraw;
    this.projections = new Map(); // key `${projectId}:${decisionRevision}:${syncRevision}` -> projection
    this.queueCalls = [];
    this.withdrawals = [];
  }
  preview(projection: PublicProjection): { ok: true; projection: PublicProjection } { return { ok: true, projection }; }
  queue({ projectId, decisionRevision, syncRevision, projection }: PublishProjectionInput): PublishQueueResult {
    this.queueCalls.push({ projectId, decisionRevision, syncRevision, projection });
    this.projections.set(`${projectId}:${decisionRevision}:${syncRevision}`, projection);
    if (this.fail) return { ok: false, errorCode: 'PROVIDER_UNAVAILABLE' };
    return { ok: true, status: 'published', publishedProjectionRevision: `${decisionRevision}:${syncRevision}` };
  }
  withdraw({ projectId, decisionRevision, syncRevision }: WithdrawProjectionInput): WithdrawProjectionResult {
    if (this.failWithdraw) return { ok: false, errorCode: 'PROVIDER_UNAVAILABLE' };
    this.withdrawals.push({ projectId, decisionRevision, syncRevision });
    return { ok: true, status: 'withdrawn', projectId };
  }
}
export function createFakeCatalogPublisher(options: FakeCatalogPublisherOptions = {}): FakeCatalogPublisher {
  return new FakeCatalogPublisher(options);
}
