import type { ErrorObject, ValidateFunction } from 'ajv';
import type { Diagnostic, Result } from '../../shared/types/index.js';
import { bundledHostCapabilityRegistry } from '../../host-capability/src/bundled.ts';
import type {
  CleanupPlan,
  DeployAdapterDescriptor,
  DeploymentAuthorization,
  DeploymentManifest,
  ReleaseManifest,
  ResourceRef,
  TerminalStatus,
} from '../types/index.js';
import { compareText, diagnostic, fail, firstCode, failMany } from './common.ts';
import { verifyCleanupPlanDigest, verifyDeploymentManifestDigest, verifyReleaseManifestDigest } from './digest.ts';
import { deploymentValidators } from './schemas.ts';

function pointerOf(error: ErrorObject): string | undefined {
  let pointer = error.instancePath;
  const params = error.params as Record<string, unknown>;
  const property = error.keyword === 'required'
    ? params.missingProperty
    : error.keyword === 'additionalProperties'
      ? params.additionalProperty
      : undefined;
  if (typeof property === 'string') pointer += '/' + property.replace(/~/g, '~0').replace(/\//g, '~1');
  return pointer || undefined;
}

function messageOf(error: ErrorObject): string {
  switch (error.keyword) {
    case 'required': return '缺少必填字段。';
    case 'additionalProperties': return '包含契约未定义的字段。';
    case 'type': return '字段类型不符合契约。';
    case 'enum':
    case 'const': return '字段值不符合契约。';
    case 'pattern':
    case 'format': return '字段格式不符合契约。';
    case 'minLength':
    case 'minItems':
    case 'minimum': return '字段长度、条数或取值低于契约要求。';
    case 'oneOf':
    case 'anyOf': return '字段组合不符合契约。';
    default: return '字段不符合契约（' + error.keyword + '）。';
  }
}

function schemaFailure<T>(validate: ValidateFunction, value: unknown, schemaName: string): Result<T> {
  const diagnostics: Diagnostic[] = (validate.errors ?? []).map((error: ErrorObject): Diagnostic => {
    const pointer = pointerOf(error);
    return {
      code: 'INVALID_SCHEMA',
      severity: 'error',
      message: messageOf(error),
      ...(pointer === undefined ? {} : { pointer }),
      remediation: '请按照 ' + schemaName + ' 契约修正对应字段。',
    };
  });
  diagnostics.sort((a, b) =>
    compareText(a.pointer ?? '', b.pointer ?? '') || compareText(a.code, b.code) || compareText(a.message, b.message));
  return { ok: false, diagnostics };
}

function checkSchema<T>(validate: ValidateFunction, value: unknown, schemaName: string): Result<T> {
  if (validate(value)) return { ok: true, value: value as T, diagnostics: [] };
  return schemaFailure<T>(validate, value, schemaName);
}

export function validateReleaseManifestSchema(value: unknown): Result<ReleaseManifest> {
  return checkSchema<ReleaseManifest>(deploymentValidators.releaseManifest, value, 'kaiwu.release-manifest/1');
}

/**
 * Validate release manifest structure, self-excluded digest, and host requirement keys against
 * the bundled host-capability registries (unknown keys/features/protocols/constraints fail closed).
 */
export function validateReleaseManifest(value: unknown): Result<ReleaseManifest> {
  const structural = validateReleaseManifestSchema(value);
  if (!structural.ok) return structural;
  const release = structural.value;
  const diagnostics: Diagnostic[] = [];
  if (!verifyReleaseManifestDigest(release)) {
    diagnostics.push(diagnostic('RELEASE_DIGEST_MISMATCH', 'releaseDigest 与剥离该字段后的 RFC8785 摘要不一致。', '/releaseDigest'));
  }
  const registry = bundledHostCapabilityRegistry();
  release.hostRequirements.resourceDemands.forEach((demand, index) => {
    if (!registry.keyByKey.has(demand.key)) {
      diagnostics.push(diagnostic('RES_UNKNOWN_KEY', `发布需求引用了未登记能力键：${demand.key}`, `/hostRequirements/resourceDemands/${index}/key`));
    }
  });
  release.hostRequirements.features.forEach((feature, index) => {
    if (!registry.featureById.has(feature)) {
      diagnostics.push(diagnostic('RES_UNKNOWN_FEATURE', `未登记的 feature：${feature}`, `/hostRequirements/features/${index}`));
    }
  });
  release.hostRequirements.protocols.forEach((requirement, index) => {
    if (!registry.protocolByName.has(requirement.protocol)) {
      diagnostics.push(diagnostic('RES_UNKNOWN_PROTOCOL', `未登记的 protocol：${requirement.protocol}`, `/hostRequirements/protocols/${index}/protocol`));
    }
  });
  release.hostRequirements.securityRequirements.forEach((requirement, index) => {
    if (!registry.constraintByName.has(requirement.constraint)) {
      diagnostics.push(diagnostic('RES_UNKNOWN_SECURITY_CONSTRAINT', `未登记的安全约束：${requirement.constraint}`, `/hostRequirements/securityRequirements/${index}/constraint`));
    }
  });
  release.hostRequirements.securityAdvisories.forEach((advisory, index) => {
    if (!registry.constraintByName.has(advisory.constraint)) {
      diagnostics.push(diagnostic('RES_UNKNOWN_SECURITY_CONSTRAINT', `未登记的安全约束：${advisory.constraint}`, `/hostRequirements/securityAdvisories/${index}/constraint`));
    }
  });
  release.runtimeDefinition.sharedPools?.forEach((pool, index) => {
    if (!registry.keyByKey.has(pool.key)) {
      diagnostics.push(diagnostic('RES_UNKNOWN_KEY', `共享池引用了未登记能力键：${pool.key}`, `/runtimeDefinition/sharedPools/${index}/key`));
    }
  });
  release.runtimeDefinition.components.forEach((component, componentIndex) => {
    component.resourceDemands.forEach((demand, demandIndex) => {
      if (!registry.keyByKey.has(demand.key)) {
        diagnostics.push(diagnostic('RES_UNKNOWN_KEY', `组件需求引用了未登记能力键：${demand.key}`, `/runtimeDefinition/components/${componentIndex}/resourceDemands/${demandIndex}/key`));
      }
    });
  });
  if (diagnostics.length > 0) return failMany(diagnostics);
  return { ok: true, value: release, diagnostics: [] };
}

export function validateDeploymentManifestSchema(value: unknown): Result<DeploymentManifest> {
  return checkSchema<DeploymentManifest>(deploymentValidators.deploymentManifest, value, 'kaiwu.deployment-manifest/1');
}

export function validateDeploymentManifest(value: unknown): Result<DeploymentManifest> {
  const structural = validateDeploymentManifestSchema(value);
  if (!structural.ok) return structural;
  if (!verifyDeploymentManifestDigest(structural.value)) {
    return fail('MANIFEST_DIGEST_MISMATCH', 'deploymentManifestDigest 与剥离该字段后的 RFC8785 摘要不一致。', '/deploymentManifestDigest');
  }
  return { ok: true, value: structural.value, diagnostics: [] };
}

export function validateCleanupPlanSchema(value: unknown): Result<CleanupPlan> {
  return checkSchema<CleanupPlan>(deploymentValidators.cleanupPlan, value, 'kaiwu.cleanup-plan/1');
}

export interface CleanupPlanOriginalContext {
  deploymentId: string;
  terminalStatus: TerminalStatus | string;
  terminalEventDigest: string;
  deploymentManifestDigest: string;
  createdResources: readonly ResourceRef[];
}

export interface CleanupPlanValidationContext {
  original?: CleanupPlanOriginalContext;
}

const TERMINAL_STATUSES: ReadonlySet<string> = new Set([
  'succeeded', 'failed', 'cancelled', 'timed-out', 'unknown-orphan', 'rejected', 'expired',
]);

/**
 * Structural + digest + cleanup ownership validation.
 * Cleanup resources must be a subset of the original deployment's createdResourceIds and carry its
 * deploymentId label; an original record must already be terminal.
 */
export function validateCleanupPlan(value: unknown, context: CleanupPlanValidationContext = {}): Result<CleanupPlan> {
  const structural = validateCleanupPlanSchema(value);
  if (!structural.ok) return structural;
  const plan = structural.value;
  const diagnostics: Diagnostic[] = [];
  if (!verifyCleanupPlanDigest(plan)) {
    diagnostics.push(diagnostic('CLEANUP_PLAN_DIGEST_MISMATCH', 'cleanupPlanDigest 与剥离该字段后的 RFC8785 摘要不一致。', '/cleanupPlanDigest'));
  }
  const original = context.original;
  if (original !== undefined) {
    if (!TERMINAL_STATUSES.has(original.terminalStatus)) {
      diagnostics.push(diagnostic('CLEANUP_NOT_AUTHORIZED', '原部署记录尚未进入终态，不能生成清理计划。', '/cleanupOf'));
    }
    if (plan.cleanupOf.deploymentId !== original.deploymentId
      || plan.cleanupOf.terminalEventDigest !== original.terminalEventDigest
      || plan.cleanupOf.deploymentManifestDigest !== original.deploymentManifestDigest) {
      diagnostics.push(diagnostic('CLEANUP_OF_MISMATCH', 'cleanupOf 三元组（deploymentId + 终态事件摘要 + 原 manifest 摘要）与原部署记录不一致。', '/cleanupOf'));
    }
    const created = new Set(original.createdResources.map((item) => item.resourceId));
    const planResourceIds = new Set<string>();
    plan.resources.forEach((resource, index) => {
      planResourceIds.add(resource.resourceId);
      if (resource.deploymentIdLabel !== original.deploymentId) {
        diagnostics.push(diagnostic('RESOURCE_NOT_OWNED_BY_DEPLOYMENT', '清理资源标签不属于原 deploymentId。', `/resources/${index}/deploymentIdLabel`));
      }
      if (!created.has(resource.resourceId)) {
        diagnostics.push(diagnostic('RESOURCE_NOT_OWNED_BY_DEPLOYMENT', '清理资源不在原部署 createdResourceIds 内。', `/resources/${index}/resourceId`));
      }
    });
    plan.steps.forEach((step, index) => {
      if (!planResourceIds.has(step.resourceId)) {
        diagnostics.push(diagnostic('RESOURCE_NOT_OWNED_BY_DEPLOYMENT', '清理步骤引用了清理计划未声明的资源。', `/steps/${index}/resourceId`));
      }
    });
  }
  if (diagnostics.length > 0) return failMany(diagnostics);
  return { ok: true, value: plan, diagnostics: [] };
}

export function validateDeployAdapterDescriptorSchema(value: unknown): Result<DeployAdapterDescriptor> {
  return checkSchema<DeployAdapterDescriptor>(deploymentValidators.adapterDescriptor, value, 'kaiwu.deploy-adapter/1');
}

/** Adapter descriptor validation: unique permission ids, credential coverage for every permission. */
export function validateDeployAdapterDescriptor(value: unknown): Result<DeployAdapterDescriptor> {
  const structural = validateDeployAdapterDescriptorSchema(value);
  if (!structural.ok) return structural;
  const adapter = structural.value;
  const diagnostics: Diagnostic[] = [];
  const seen = new Set<string>();
  adapter.permissionCatalog.forEach((permission, index) => {
    if (seen.has(permission.id)) {
      diagnostics.push(diagnostic('DUPLICATE_PERMISSION_ID', `权限目录存在重复 id：${permission.id}`, `/permissionCatalog/${index}/id`));
    }
    seen.add(permission.id);
  });
  const covered = new Set<string>();
  adapter.credentialRequirements.forEach((requirement) => {
    for (const permission of requirement.forPermissions) covered.add(permission);
  });
  adapter.permissionCatalog.forEach((permission, index) => {
    if (!covered.has(permission.id)) {
      diagnostics.push(diagnostic('CREDENTIAL_COVERAGE_MISSING', `权限 ${permission.id} 没有被任何凭据需求声明覆盖。`, `/permissionCatalog/${index}`));
    }
  });
  if (diagnostics.length > 0) return failMany(diagnostics);
  return { ok: true, value: adapter, diagnostics: [] };
}

export function validateDeploymentRecordSchema(value: unknown): Result<Record<string, unknown>> {
  return checkSchema<Record<string, unknown>>(deploymentValidators.record, value, 'kaiwu.deployment-record/1');
}

export function validateDeploymentReconciliationSchema(value: unknown): Result<Record<string, unknown>> {
  return checkSchema<Record<string, unknown>>(deploymentValidators.reconciliation, value, 'kaiwu.deployment-reconciliation/1');
}

export function validateDeploymentEventSchema(value: unknown): Result<Record<string, unknown>> {
  return checkSchema<Record<string, unknown>>(deploymentValidators.event, value, 'kaiwu.deployment-event/1');
}

export function validateDeploymentAnchorSchema(value: unknown): Result<Record<string, unknown>> {
  return checkSchema<Record<string, unknown>>(deploymentValidators.anchor, value, 'kaiwu.deployment-anchor/1');
}

export function validateDeploymentAuthorizationSchema(value: unknown): Result<DeploymentAuthorization> {
  return checkSchema<DeploymentAuthorization>(deploymentValidators.authorization, value, 'kaiwu.deployment-authorization/1');
}

export function isTerminalStatus(status: string): boolean {
  return TERMINAL_STATUSES.has(status);
}

export { firstCode };
