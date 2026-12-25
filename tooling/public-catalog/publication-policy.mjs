// 阶段 1.1 纯策略：由独立核验事实与服务端登记计算发布决策（fail closed）。
// 不读取项目仓库中的 visibility / verifiedPublic / verifiedAt，不信任任何自报核验字段。
import { loadSchema, validate } from '../../platform/delivery/I01_build/tools/validate-schemas.mjs';

const ISO_TZ = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,9})?(Z|[+-][0-9]{2}:[0-9]{2})$/;
/** 来自现有许可证策略（platform/governance/J08_legal/许可策略.yaml 与 SBOM licenseDeclared） */
export const ALLOWED_LICENSES = new Set(['AGPL-3.0-only', 'AGPL-3.0']);

function validTime(v) {
  return typeof v === 'string' && ISO_TZ.test(v) && Number.isFinite(Date.parse(v));
}
function firstError(instance, schemaName, label) {
  return validate(instance, loadSchema(schemaName), label);
}

/** 稳定机器码 → 决策状态映射；任何失败均 eligible=false */
function statusFor(reasons, declaration) {
  if (reasons.length === 0) return 'eligible';
  if (reasons.includes('DECLARATION_MISSING')) return 'not_requested';
  if (reasons.includes('REGISTRATION_MISSING') || reasons.includes('VERIFICATION_MISSING')) return 'pending';
  if (reasons.includes('PUBLICATION_OPT_IN_REQUIRED')) return 'withdrawn';
  if (reasons.includes('INSTALLATION_NOT_ACTIVE') || reasons.includes('VERIFICATION_EXPIRED')
    || reasons.includes('INVALID_VERIFICATION_DATA') || reasons.includes('OWNER_ID_MISMATCH')) return 'suspended';
  if (reasons.includes('REGISTRATION_NOT_VERIFIED')) return 'pending';
  return 'rejected';
}

/**
 * evaluatePublication({ declaration, registration, verification, now }) => PublicationDecision
 * 输入均为外部显式注入；now 为带时区 ISO-8601 字符串。
 */
export function evaluatePublication({ declaration = null, registration = null, verification = null, now } = {}) {
  const reasons = [];
  const add = (code) => { if (!reasons.includes(code)) reasons.push(code); };
  const decidedAt = validTime(now) ? now.replace(/\.[0-9]{1,9}(?=(Z|[+-][0-9]{2}:[0-9]{2})$)/, '') : new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

  if (!declaration || firstError(declaration, 'kaiwu-project', 'declaration').length) {
    add('DECLARATION_MISSING');
  }
  if (!registration || firstError(registration, 'project-registration', 'registration').length) {
    add('REGISTRATION_MISSING');
  }
  if (!verification || firstError(verification, 'repository-verification', 'verification').length) {
    add('VERIFICATION_MISSING');
  }
  if (reasons.length) {
    return fail(declaration, registration, verification, reasons, decidedAt);
  }

  if (declaration.projectId !== registration.projectId) add('PROJECT_ID_MISMATCH');
  if (declaration.repository.provider !== 'github' || registration.provider !== 'github' || verification.provider !== 'github') add('PROVIDER_MISMATCH');
  if (registration.repositoryId !== verification.repositoryId) add('REPOSITORY_ID_MISMATCH');
  if (registration.ownerId !== verification.ownerId) add('OWNER_ID_MISMATCH');

  const initialBinding = registration.initialBinding !== false;
  if (initialBinding) {
    const declaredFullName = `${declaration.repository.owner}/${declaration.repository.name}`;
    if (declaredFullName.toLowerCase() !== verification.canonicalFullName.toLowerCase()) {
      add('INITIAL_REPOSITORY_NAME_MISMATCH');
    }
  }
  if (registration.status !== 'verified') add('REGISTRATION_NOT_VERIFIED');
  if (verification.installationAuthorizationStatus !== 'active') add('INSTALLATION_NOT_ACTIVE');
  if (verification.visibility !== 'public') add('REPOSITORY_NOT_PUBLIC');
  if (verification.archived !== false) add('REPOSITORY_ARCHIVED');

  const timesValid = validTime(verification.verifiedAt) && validTime(verification.expiresAt) && validTime(now)
    && Date.parse(verification.expiresAt) > Date.parse(verification.verifiedAt);
  if (!timesValid) add('INVALID_VERIFICATION_DATA');
  else if (Date.parse(now) >= Date.parse(verification.expiresAt)) add('VERIFICATION_EXPIRED');

  if (declaration.publication.optIn !== true) add('PUBLICATION_OPT_IN_REQUIRED');
  if (!verification.licenseSpdx || !ALLOWED_LICENSES.has(verification.licenseSpdx)) add('LICENSE_REQUIRED');

  return fail(declaration, registration, verification, reasons, decidedAt);
}

function fail(declaration, registration, verification, reasons, decidedAt) {
  const decision = {
    projectId: declaration?.projectId || registration?.projectId || 'unknown',
    status: statusFor(reasons, declaration),
    eligible: reasons.length === 0,
    reasonCodes: reasons,
    registrationRevision: registration?.registrationRevision || 'none',
    verificationRevision: verification?.verificationRevision || 'none',
    decidedAt,
  };
  const errors = firstError(decision, 'publication-decision', 'PublicationDecision');
  if (errors.length) throw new Error(`PublicationDecision 自身非法：${errors.join('；')}`);
  return decision;
}

/** 由已通过策略的独立输入生成最小公开投影（allowlist） */
export function projectPublicProjection(declaration, verification, decision) {
  if (!decision.eligible) return null;
  const entry = {
    projectId: declaration.projectId,
    name: declaration.name,
    platform: declaration.platform.baseline,
    repositoryUrl: `https://github.com/${verification.canonicalFullName}`,
    license: verification.licenseSpdx,
    lastVerifiedAt: verification.verifiedAt,
  };
  if (typeof declaration.summary === 'string' && declaration.summary.length <= 200) {
    entry.summary = declaration.summary;
  }
  return entry;
}
