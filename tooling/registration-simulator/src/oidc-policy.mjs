// 纯 OIDC claims 策略：只处理已验签/规范化的 WorkflowIdentity，不实现 JWT 密码学验签。
import { loadSchema, validate } from '../../../platform/delivery/I01_build/tools/validate-schemas.mjs';

export const DEFAULT_POLICY = Object.freeze({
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

export function evaluateWorkflowIdentity(identity, policy = DEFAULT_POLICY, nowEpoch, consumedJtis = new Set()) {
  const err = (code) => ({ ok: false, errorCode: code });
  if (!identity || validate(identity, loadSchema('workflow-identity')).length) return err('OIDC_INVALID');
  if (identity.iss !== policy.issuer) return err('OIDC_ISSUER_MISMATCH');
  if (identity.aud !== policy.audience) return err('OIDC_AUDIENCE_MISMATCH');
  if (!policy.allowedSubjects.includes(identity.sub)) return err('OIDC_SUBJECT_NOT_ALLOWED');
  if (!policy.allowedRefs.includes(identity.ref)) return err('WORKFLOW_NOT_ALLOWED');
  if (identity.sub.includes(':pull_request') || !policy.allowedWorkflowRefs.includes(identity.workflow_ref)) {
    return err('WORKFLOW_NOT_ALLOWED');
  }
  const skew = policy.clockSkewSeconds;
  if (identity.iat > nowEpoch + skew || identity.nbf > nowEpoch + skew || identity.exp <= nowEpoch - skew
    || identity.exp - identity.iat > policy.maxTokenLifetimeSeconds) return err('OIDC_TOKEN_EXPIRED');
  if (consumedJtis.has(identity.jti)) return err('OIDC_TOKEN_REPLAYED');
  const normalized = {
    iss: identity.iss, aud: identity.aud, sub: identity.sub, repository: identity.repository,
    repository_id: identity.repository_id, repository_owner_id: identity.repository_owner_id,
    ref: identity.ref, sha: identity.sha, workflow_ref: identity.workflow_ref,
    iat: identity.iat, nbf: identity.nbf, exp: identity.exp, jti: identity.jti,
  };
  return { ok: true, identity: normalized };
}
