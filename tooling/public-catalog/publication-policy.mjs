// 阶段 1.1 / 1.1.3 纯策略：由独立核验事实与服务端登记计算发布决策（fail closed）。
// 三类事实分离：平台自身许可证（platformLicense）、被索引项目许可证（projectLicenseSpdx +
// licenseEvidenceStatus）、公共目录准入政策（公共目录准入策略.json，独立版本化）。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadSchema, validate } from '../../platform/delivery/I01_build/tools/validate-schemas.mjs';
import { parseLicensePolicy } from '../../platform/delivery/I04_artifact/src/sbom.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const LICENSE_POLICY_REL = 'platform/governance/J08_legal/许可策略.yaml';
export const CATALOG_POLICY_REL = 'platform/governance/J02_docs/公共目录准入策略.json';
const ISO_TZ = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,9})?(Z|[+-][0-9]{2}:[0-9]{2})$/;
const SPDX_VALUE = /^[A-Za-z0-9][A-Za-z0-9.+-]*$/;

/** 平台自身许可证事实（不再作为所有项目准入判定的唯一依据） */
export function loadPlatformLicense({ repoRoot = ROOT } = {}) {
  const file = path.join(repoRoot, LICENSE_POLICY_REL);
  if (!fs.existsSync(file)) throw new Error(`平台许可策略文件缺失：${LICENSE_POLICY_REL}（fail closed）`);
  const policy = parseLicensePolicy(fs.readFileSync(file, 'utf8'));
  const spdx = typeof policy.spdx === 'string' ? policy.spdx.trim() : '';
  if (!spdx || !SPDX_VALUE.test(spdx)) throw new Error(`平台许可策略 license.spdx 缺失或格式非法：${LICENSE_POLICY_REL}（fail closed）`);
  return spdx;
}

/** 版本化公共目录准入政策（与平台许可证分离） */
export function loadCatalogAdmissionPolicy({ repoRoot = ROOT } = {}) {
  const file = path.join(repoRoot, CATALOG_POLICY_REL);
  if (!fs.existsSync(file)) throw new Error(`公共目录准入策略缺失：${CATALOG_POLICY_REL}（fail closed）`);
  let policy;
  try { policy = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { throw new Error(`公共目录准入策略解析失败：${CATALOG_POLICY_REL}（fail closed）`); }
  const ca = policy.catalogAdmission;
  if (policy.schemaVersion !== 'kaiwu.catalog-admission-policy/1' || typeof policy.policyVersion !== 'string' || !policy.policyVersion
    || !ca || ca.requireLicenseEvidence !== 'verified' || ca.requireThirdPartyLicenseStatus !== 'clear'
    || ca.requireRegistrationRevisionBinding !== true || ca.requireInstallationIdBinding !== true
    || !Number.isInteger(ca.maxVerificationTtlDays) || ca.maxVerificationTtlDays < 1 || ca.maxVerificationTtlDays > 90
    || !Array.isArray(ca.allowedProjectLicenses) || !ca.allowedProjectLicenses.length
    || !ca.allowedProjectLicenses.every((s) => typeof s === 'string' && SPDX_VALUE.test(s))) {
    throw new Error(`公共目录准入策略字段缺失或非法：${CATALOG_POLICY_REL}（fail closed）`);
  }
  return policy;
}

/** 兼容调用入口：语义限定为 platformLicense，不再用作项目准入唯一值 */
export const loadAuthorityLicense = loadPlatformLicense;

function validTime(v) {
  return typeof v === 'string' && ISO_TZ.test(v) && Number.isFinite(Date.parse(v));
}
function firstError(instance, schemaName, label) {
  return validate(instance, loadSchema(schemaName), label);
}
function evidenceDigestOf(input) {
  const canonical = JSON.stringify({
    repositoryId: input.repositoryId, ownerId: input.ownerId,
    projectLicenseSpdx: input.projectLicenseSpdx,
    licenseEvidenceStatus: input.licenseEvidenceStatus,
    thirdPartyLicenseStatus: input.thirdPartyLicenseStatus,
    policyVersion: input.policyVersion,
    sourceCommitSha: input.sourceCommitSha,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function statusFor(reasons) {
  if (reasons.length === 0) return 'eligible';
  if (reasons.includes('DECLARATION_MISSING')) return 'not_requested';
  if (reasons.includes('REGISTRATION_MISSING') || reasons.includes('VERIFICATION_MISSING')) return 'pending';
  if (reasons.includes('PUBLICATION_OPT_IN_REQUIRED')) return 'withdrawn';
  if (reasons.some((code) => [
    'INSTALLATION_NOT_ACTIVE', 'INSTALLATION_ID_MISMATCH', 'VERIFICATION_EXPIRED',
    'VERIFICATION_FROM_FUTURE', 'VERIFICATION_TTL_EXCEEDED', 'INVALID_VERIFICATION_DATA',
    'OWNER_ID_MISMATCH', 'DECLARED_OWNER_MISMATCH', 'REGISTRATION_REVISION_MISMATCH',
    'REGISTRATION_CHANGED_AFTER_VERIFICATION', 'REGISTRATION_CANONICAL_NAME_MISMATCH',
  ].includes(code))) return 'suspended';
  if (reasons.includes('REGISTRATION_NOT_VERIFIED')) return 'pending';
  return 'rejected';
}

/** 设计 §1.2 契约：独立输入 → { eligible, reasonCodes, policyVersion, verifiedAt, evidenceDigest } */
export function evaluateCatalogPublication(input = {}) {
  const policy = input.policy ?? loadCatalogAdmissionPolicy();
  const reasons = [];
  const add = (code) => { if (!reasons.includes(code)) reasons.push(code); };
  const now = input.now;
  const verifiedAt = input.verifiedAt;
  const base = {
    projectId: input.projectId ?? 'unknown',
    status: 'rejected', eligible: false, reasonCodes: reasons,
    policyVersion: policy.policyVersion,
    verifiedAt: validTime(verifiedAt) ? verifiedAt : null,
    evidenceDigest: evidenceDigestOf(input),
  };
  if (input.repositoryVisibility !== 'public') add('REPOSITORY_NOT_PUBLIC');
  if (input.explicitOptIn !== true) add('PUBLICATION_OPT_IN_REQUIRED');
  if (input.licenseEvidenceStatus !== 'verified') {
    add(input.licenseEvidenceStatus === 'conflict' ? 'LICENSE_EVIDENCE_CONFLICT' : 'LICENSE_EVIDENCE_UNVERIFIED');
  }
  if (input.thirdPartyLicenseStatus !== 'clear') add('THIRD_PARTY_LICENSE_UNCLEAR');
  if (input.policyVersion && input.policyVersion !== policy.policyVersion) add('CATALOG_POLICY_VERSION_MISMATCH');
  const spdx = typeof input.projectLicenseSpdx === 'string' ? input.projectLicenseSpdx : null;
  if (!spdx || !policy.catalogAdmission.allowedProjectLicenses.includes(spdx)) add('LICENSE_REQUIRED');
  if (input.identityVerified !== true) add('INVALID_VERIFICATION_DATA');
  const verifiedAtMs = Date.parse(input.verifiedAt);
  const expiresAtMs = Date.parse(input.verificationExpiresAt);
  const nowMs = Date.parse(now);
  if (!validTime(input.verifiedAt) || !validTime(input.verificationExpiresAt) || !validTime(now)
    || !Number.isFinite(verifiedAtMs) || !Number.isFinite(expiresAtMs) || !Number.isFinite(nowMs)
    || expiresAtMs <= verifiedAtMs) add('INVALID_VERIFICATION_DATA');
  else if (verifiedAtMs > nowMs) add('VERIFICATION_FROM_FUTURE');
  else if (nowMs >= expiresAtMs) add('VERIFICATION_EXPIRED');
  else if (expiresAtMs - verifiedAtMs > policy.catalogAdmission.maxVerificationTtlDays * 86_400_000) add('VERIFICATION_TTL_EXCEEDED');
  base.status = statusFor(reasons);
  base.eligible = reasons.length === 0;
  return base;
}

/**
 * evaluatePublication({ declaration, registration, verification, now, catalogPolicy }) => PublicationDecision
 * 兼容既有阶段 1.1 调用，委托给版本化公共目录准入契约，并保留 registration/verification 交叉绑定判定。
 */
export function evaluatePublication({ declaration = null, registration = null, verification = null, now, allowedLicense = undefined, catalogPolicy } = {}) {
  if (allowedLicense !== undefined) {
    throw new Error('allowedLicense 参数已弃用：项目准入须使用版本化公共目录准入策略（fail closed）');
  }
  const policy = catalogPolicy ?? loadCatalogAdmissionPolicy();
  const reasons = [];
  const add = (code) => { if (!reasons.includes(code)) reasons.push(code); };
  const decidedAt = validTime(now)
    ? now.replace(/\.[0-9]{1,9}(?=(Z|[+-][0-9]{2}:[0-9]{2})$)/, '')
    : new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

  if (!declaration || firstError(declaration, 'kaiwu-project', 'declaration').length) add('DECLARATION_MISSING');
  if (!registration || firstError(registration, 'project-registration', 'registration').length) add('REGISTRATION_MISSING');
  if (!verification || firstError(verification, 'repository-verification', 'verification').length) add('VERIFICATION_MISSING');
  if (reasons.length) return fail(declaration, registration, verification, reasons, decidedAt, policy);

  if (declaration.projectId !== registration.projectId) add('PROJECT_ID_MISMATCH');
  if (declaration.repository.provider !== 'github' || registration.provider !== 'github' || verification.provider !== 'github') add('PROVIDER_MISMATCH');
  if (registration.repositoryId !== verification.repositoryId) add('REPOSITORY_ID_MISMATCH');
  if (registration.ownerId !== verification.ownerId) add('OWNER_ID_MISMATCH');
  if (registration.installationId !== verification.installationId) add('INSTALLATION_ID_MISMATCH');
  if (registration.registrationRevision !== verification.registrationRevision) add('REGISTRATION_REVISION_MISMATCH');
  const declaredOwner = declaration.repository.owner.toLowerCase();
  const verifiedOwner = verification.canonicalFullName.split('/')[0].toLowerCase();
  if (declaredOwner !== verifiedOwner) add('DECLARED_OWNER_MISMATCH');
  if (registration.initialBinding !== false) {
    const declaredFullName = `${declaration.repository.owner}/${declaration.repository.name}`;
    if (declaredFullName.toLowerCase() !== verification.canonicalFullName.toLowerCase()) add('INITIAL_REPOSITORY_NAME_MISMATCH');
  }
  if (registration.canonicalFullName.toLowerCase() !== verification.canonicalFullName.toLowerCase()) add('REGISTRATION_CANONICAL_NAME_MISMATCH');
  if (registration.status !== 'verified') add('REGISTRATION_NOT_VERIFIED');
  if (verification.installationAuthorizationStatus !== 'active') add('INSTALLATION_NOT_ACTIVE');
  if (verification.visibility !== 'public') add('REPOSITORY_NOT_PUBLIC');
  if (verification.archived !== false) add('REPOSITORY_ARCHIVED');

  const verifiedAtMs = Date.parse(verification.verifiedAt);
  const expiresAtMs = Date.parse(verification.expiresAt);
  const nowMs = Date.parse(now);
  const timesValid = validTime(verification.verifiedAt) && validTime(verification.expiresAt) && validTime(now)
    && Number.isFinite(verifiedAtMs) && Number.isFinite(expiresAtMs) && Number.isFinite(nowMs)
    && expiresAtMs > verifiedAtMs && verifiedAtMs <= nowMs;
  if (!timesValid) add('INVALID_VERIFICATION_DATA');
  else if (nowMs >= expiresAtMs) add('VERIFICATION_EXPIRED');
  else if (expiresAtMs - verifiedAtMs > policy.catalogAdmission.maxVerificationTtlDays * 86_400_000) add('VERIFICATION_TTL_EXCEEDED');
  if (validTime(registration.updatedAt) && validTime(verification.verifiedAt)
    && Date.parse(verification.verifiedAt) < Date.parse(registration.updatedAt)) add('REGISTRATION_CHANGED_AFTER_VERIFICATION');

  if (declaration.publication.optIn !== true) add('PUBLICATION_OPT_IN_REQUIRED');
  const spdx = verification.licenseSpdx ?? null;
  const evidenceStatus = verification.licenseEvidenceStatus ?? 'missing';
  if (evidenceStatus !== 'verified') add(evidenceStatus === 'conflict' ? 'LICENSE_EVIDENCE_CONFLICT' : 'LICENSE_EVIDENCE_UNVERIFIED');
  if (!/^[a-f0-9]{64}$/i.test(verification.licenseEvidenceDigest ?? '')) add('LICENSE_EVIDENCE_DIGEST_INVALID');
  if (verification.thirdPartyLicenseStatus !== 'clear') add('THIRD_PARTY_LICENSE_UNCLEAR');
  if (!spdx || !policy.catalogAdmission.allowedProjectLicenses.includes(spdx)) add('LICENSE_REQUIRED');
  return fail(declaration, registration, verification, reasons, decidedAt, policy);
}

function fail(declaration, registration, verification, reasons, decidedAt, policy) {
  const decision = {
    projectId: declaration?.projectId || registration?.projectId || 'unknown',
    status: statusFor(reasons),
    eligible: reasons.length === 0,
    reasonCodes: reasons,
    registrationRevision: registration?.registrationRevision || 'none',
    verificationRevision: verification?.verificationRevision || 'none',
    decidedAt,
  };
  const errors = firstError(decision, 'publication-decision', 'PublicationDecision');
  if (errors.length) throw new Error(`PublicationDecision 自身非法：${errors.join('；')}`);
  if (policy) decision.policyVersion = policy.policyVersion;
  return decision;
}

/** 由已通过策略的独立输入生成最小公开投影（allowlist，显示项目自身 SPDX 与证据状态） */
export function projectPublicProjection(declaration, verification, decision) {
  if (!decision.eligible) return null;
  const entry = {
    projectId: declaration.projectId,
    name: declaration.name,
    platform: declaration.platform.baseline,
    repositoryUrl: `https://github.com/${verification.canonicalFullName}`,
    license: verification.licenseSpdx,
    licenseEvidenceStatus: verification.licenseEvidenceStatus,
    lastVerifiedAt: verification.verifiedAt,
  };
  if (typeof declaration.summary === 'string' && declaration.summary.length <= 200) entry.summary = declaration.summary;
  return entry;
}
