// 纯 OIDC claims 策略：只处理已验签/规范化的 WorkflowIdentity，不实现 JWT 密码学验签。
// 阶段 2.0.2：除逐字段 allowlist 外，强制 subject / repository / workflow_ref / ref 交叉绑定。
import { loadSchema, validate } from '../../shared/validate-schemas.ts';
import type { WorkflowIdentity } from '../../shared/contract-types.ts';

export interface OidcPolicy {
  issuer: string;
  audience: string;
  allowedSubjects: readonly string[];
  allowedRefs: readonly string[];
  allowedWorkflowRefs: readonly string[];
  clockSkewSeconds: number;
  maxTokenLifetimeSeconds: number;
}

export const DEFAULT_POLICY: Readonly<OidcPolicy> = Object.freeze({
  issuer: 'https://token.actions.githubusercontent.com',
  audience: 'kaiwu-control-center-fixture',
  allowedSubjects: ['repo:qinglixiong/kaiwu-fixture-public:ref:refs/heads/main', 'repo:qinglixiong/kaiwu-fixture-private:ref:refs/heads/main'],
  allowedRefs: ['refs/heads/main'],
  allowedWorkflowRefs: [
    'qinglixiong/kaiwu-fixture-public/.github/workflows/register.yml@refs/heads/main',
    'qinglixiong/kaiwu-fixture-private/.github/workflows/register.yml@refs/heads/main',
  ],
  clockSkewSeconds: 30,
  maxTokenLifetimeSeconds: 600,
});

export interface IdentityBinding {
  repositoryOwner: string;
  repository: string;
  ref: string;
  workflow: string;
}

export type WorkflowIdentityEvaluation =
  | { ok: true; identity: WorkflowIdentity; binding: IdentityBinding | null }
  | { ok: false; errorCode: string };

/** 从 sub / workflow_ref 解析 owner/repo/ref 三元组并检查交叉一致性 */
export function parseAndBindIdentity(identity: WorkflowIdentity): IdentityBinding | null {
  const sub = /^repo:([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+):ref:(.+)$/.exec(identity.sub);
  if (!sub) return null;
  const subOwner = sub[1];
  const subRepo = sub[2];
  const subRef = sub[3];
  if (subOwner === undefined || subRepo === undefined || subRef === undefined) return null;
  const wf = /^([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+)\/\.github\/workflows\/([A-Za-z0-9._-]+)\.(?:yml|yaml)@(.+)$/.exec(identity.workflow_ref);
  if (!wf) return null;
  const wfOwner = wf[1];
  const wfRepo = wf[2];
  const wfName = wf[3];
  const wfRef = wf[4];
  if (wfOwner === undefined || wfRepo === undefined || wfName === undefined || wfRef === undefined) return null;
  const [repoOwner, repoName] = identity.repository.split('/');
  if (repoOwner === undefined || repoName === undefined) return null;
  if (subOwner !== repoOwner || subRepo !== repoName || wfOwner !== repoOwner || wfRepo !== repoName) return null;
  if (subRef !== identity.ref || wfRef !== identity.ref) return null;
  return { repositoryOwner: repoOwner, repository: repoName, ref: identity.ref, workflow: `${wfOwner}/${wfRepo}/.github/workflows/${wfName}` };
}

export function evaluateWorkflowIdentity(
  identity: unknown,
  policy: OidcPolicy = DEFAULT_POLICY,
  nowEpoch: number = Number.NaN,
  consumedJtis: ReadonlySet<string> = new Set(),
): WorkflowIdentityEvaluation {
  const err = (code: string): WorkflowIdentityEvaluation => ({ ok: false, errorCode: code });
  if (!identity || validate(identity, loadSchema('workflow-identity')).length) return err('OIDC_INVALID');
  const id = identity as WorkflowIdentity;
  if (!parseAndBindIdentity(id)) return err('OIDC_SUBJECT_NOT_ALLOWED');
  if (id.iss !== policy.issuer) return err('OIDC_ISSUER_MISMATCH');
  if (id.aud !== policy.audience) return err('OIDC_AUDIENCE_MISMATCH');
  if (!policy.allowedSubjects.includes(id.sub)) return err('OIDC_SUBJECT_NOT_ALLOWED');
  if (!policy.allowedRefs.includes(id.ref)) return err('WORKFLOW_NOT_ALLOWED');
  if (id.sub.includes(':pull_request') || !policy.allowedWorkflowRefs.includes(id.workflow_ref)) return err('WORKFLOW_NOT_ALLOWED');
  const skew = policy.clockSkewSeconds;
  if (id.iat > nowEpoch + skew || id.nbf > nowEpoch + skew || id.exp <= nowEpoch - skew
    || id.exp - id.iat > policy.maxTokenLifetimeSeconds) return err('OIDC_TOKEN_EXPIRED');
  if (consumedJtis.has(id.jti)) return err('OIDC_TOKEN_REPLAYED');
  const normalized: WorkflowIdentity = {
    iss: id.iss, aud: id.aud, sub: id.sub, repository: id.repository,
    repository_id: id.repository_id, repository_owner_id: id.repository_owner_id,
    ref: id.ref, sha: id.sha, workflow_ref: id.workflow_ref,
    iat: id.iat, nbf: id.nbf, exp: id.exp, jti: id.jti,
    ...(id.run_id !== undefined ? { run_id: id.run_id } : {}),
    ...(id.run_attempt !== undefined ? { run_attempt: id.run_attempt } : {}),
  };
  return { ok: true, identity: normalized, binding: parseAndBindIdentity(normalized) };
}
