import type { Diagnostic, Result } from '../../shared/types/index.js';
import { canonicalJson } from '../../host-capability/src/canonical.ts';
import type {
  AdapterRef,
  AuthorizationBinding,
  CleanupAuthorizationBinding,
  CleanupOfRef,
  CleanupPlan,
  DeployAdapterDescriptor,
  DeploymentAuthorization,
  DeploymentKind,
  DeploymentTarget,
  Digest,
  ResourceRef,
  StepRef,
} from '../types/index.js';
import { diagnostic, fail, firstCode, parseInstant, resolveNow } from './common.ts';
import { cleanupPreauthWithinParent, computeStepPlanDigest, verifyBindingDigest } from './digest.ts';
import { validateCleanupPlan, validateDeploymentAuthorizationSchema } from './validate.ts';

const TERMINAL_NON_SUCCESS: ReadonlySet<string> = new Set(['failed', 'cancelled', 'timed-out', 'expired', 'unknown-orphan', 'rejected']);

export interface AuthorizationValidationOptions {
  /** Reference clock for expiry/revocation checks; defaults to the current time. */
  now?: string | Date;
  /** Parent deployment authorization for a cleanup binding carrying preauthorizedBy. */
  parentAuthorization?: DeploymentAuthorization;
}

function forbiddenBindingField(value: unknown): string | null {
  if (value === null || typeof value !== 'object') return null;
  const binding = (value as Record<string, unknown>).binding;
  if (binding === null || typeof binding !== 'object') return null;
  const record = binding as Record<string, unknown>;
  const kind = record.kind;
  if (kind === 'cleanup') {
    for (const field of ['releaseId', 'releaseManifestDigest', 'deploymentManifestDigest', 'rollbackOf', 'manifest', 'cleanupPlan']) {
      if (field in record) return field;
    }
    return null;
  }
  if (kind === 'deploy' || kind === 'rollback') {
    for (const field of ['cleanupOf', 'cleanupPlanDigest', 'cleanupPlan', 'preauthorizedBy']) {
      if (field in record) return field;
    }
  }
  return null;
}

function sameCanonical(a: unknown, b: unknown): boolean {
  try { return canonicalJson(a) === canonicalJson(b); } catch { return false; }
}

function isCleanupBinding(binding: AuthorizationBinding): binding is CleanupAuthorizationBinding {
  return binding.kind === 'cleanup';
}

function expirationMs(auth: DeploymentAuthorization): number {
  const approvalMs = parseInstant(auth.approval.expiresAt);
  const bindingMs = parseInstant(auth.binding.expiresAt);
  if (approvalMs === undefined || bindingMs === undefined) return Number.NaN;
  return Math.min(approvalMs, bindingMs);
}

/**
 * Validate a deployment-authorization record:
 * - fail-closed schema and digest checks, cross-kind field inapplicability (EVENT_FIELD_NOT_APPLICABLE)
 * - two-layer expiry windows (approval/binding and parent cleanup preauthorization clause)
 * - parent preauthorization scoping (same deployment, target, environment, adapter, permissions subset)
 */
export function validateDeploymentAuthorization(value: unknown, options: AuthorizationValidationOptions = {}): Result<DeploymentAuthorization> {
  const forbidden = forbiddenBindingField(value);
  if (forbidden !== null) {
    return fail('EVENT_FIELD_NOT_APPLICABLE', `授权绑定字段 ${forbidden} 不适用于当前授权类型。`, `/binding/${forbidden}`);
  }
  const structural = validateDeploymentAuthorizationSchema(value);
  if (!structural.ok) return structural;
  const auth = structural.value;
  const binding = auth.binding;
  const diagnostics: Diagnostic[] = [];
  if (auth.approval.authorizationId !== auth.authorizationId) {
    diagnostics.push(diagnostic('AUTH_BINDING_MISMATCH', 'approval.authorizationId 与顶层 authorizationId 不一致。', '/approval/authorizationId'));
  }
  if (!verifyBindingDigest(binding)) {
    diagnostics.push(diagnostic('AUTH_BINDING_MISMATCH', 'bindingDigest 与剥离该字段后的 RFC8785 摘要不一致。', '/binding/bindingDigest'));
  }
  if (binding.kind === 'deploy' || binding.kind === 'rollback') {
    if (!cleanupPreauthWithinParent(binding.cleanup, binding.expiresAt)) {
      diagnostics.push(diagnostic('CLEANUP_PREAUTH_EXPIRES_AFTER_PARENT', '授权内嵌 cleanup.onFailure 子条款 expiresAt 晚于父授权 binding.expiresAt。', '/binding/cleanup/expiresAt'));
    }
  }
  const nowMs = resolveNow(options.now);
  if (isCleanupBinding(binding) && binding.preauthorizedBy !== undefined) {
    const parent = options.parentAuthorization;
    if (parent === undefined) {
      diagnostics.push(diagnostic('CLEANUP_NOT_AUTHORIZED', '带 preauthorizedBy 的 cleanup 授权缺少可核验的父授权。', '/binding/preauthorizedBy'));
    } else {
      const parentForbidden = forbiddenBindingField(parent);
      if (parentForbidden !== null || !verifyBindingDigest(parent.binding) || parent.approval.authorizationId !== parent.authorizationId) {
        diagnostics.push(diagnostic('AUTH_BINDING_MISMATCH', '父授权摘要或身份不一致，不能派生 cleanup 授权。', '/binding/preauthorizedBy'));
      } else if (parent.binding.kind === 'cleanup') {
        diagnostics.push(diagnostic('CLEANUP_NOT_AUTHORIZED', 'cleanup 授权只能由 deploy/rollback 授权派生。', '/binding/preauthorizedBy'));
      } else {
        if (parent.authorizationId !== binding.preauthorizedBy) {
          diagnostics.push(diagnostic('AUTH_BINDING_MISMATCH', 'preauthorizedBy 未指向有效父授权。', '/binding/preauthorizedBy'));
        }
        if (parent.binding.deploymentId !== binding.cleanupOf.deploymentId) {
          diagnostics.push(diagnostic('AUTH_SCOPE_MISMATCH', '派生 cleanup 授权指向的 deploymentId 与父授权不一致。', '/binding/cleanupOf/deploymentId'));
        }
        if (parent.binding.cleanup.onFailure !== true) {
          diagnostics.push(diagnostic('CLEANUP_NOT_AUTHORIZED', '父授权没有开启 cleanup.onFailure 预授权。', '/binding/preauthorizedBy'));
        } else if (!cleanupPreauthWithinParent(parent.binding.cleanup, parent.binding.expiresAt)) {
          diagnostics.push(diagnostic('CLEANUP_PREAUTH_EXPIRES_AFTER_PARENT', '父授权的 cleanup 子条款自身晚于父授权 binding.expiresAt。', '/binding/preauthorizedBy'));
        }
        const parentRevoked = parent.revokedAt !== undefined || parent.approval.revokedAt !== undefined;
        if (parentRevoked) {
          diagnostics.push(diagnostic('AUTH_REVOKED', '父授权已撤销，派生 cleanup 授权不可执行。', '/binding/preauthorizedBy'));
        } else {
          const parentMs = expirationMs(parent);
          const parentCleanupMs = parent.binding.cleanup.onFailure === true ? parseInstant(parent.binding.cleanup.expiresAt) : undefined;
          const effectiveParentMs = parentCleanupMs === undefined ? parentMs : Math.min(parentMs, parentCleanupMs);
          if (!Number.isFinite(effectiveParentMs) || nowMs > effectiveParentMs) {
            diagnostics.push(diagnostic('AUTH_EXPIRED', '父授权或其 cleanup 子条款已过期。', '/binding/preauthorizedBy'));
          }
        }
        if (parent.binding.cleanup.onFailure === true) {
          const parentCleanupExpires = parent.binding.cleanup.expiresAt;
          const derivedExpires = binding.expiresAt;
          const p = parseInstant(parentCleanupExpires);
          const d = parseInstant(derivedExpires);
          if (p === undefined || d === undefined || d > p) {
            diagnostics.push(diagnostic('CLEANUP_PREAUTH_EXPIRES_AFTER_PARENT', '派生 cleanup 授权 expiresAt 晚于父授权 cleanup 子条款 expiresAt。', '/binding/expiresAt'));
          }
          if (!sameCanonical({ targetRef: parent.binding.targetRef, executionTargetId: parent.binding.executionTargetId, environment: parent.binding.environment, adapter: parent.binding.adapter },
            { targetRef: binding.targetRef, executionTargetId: binding.executionTargetId, environment: binding.environment, adapter: binding.adapter })) {
            diagnostics.push(diagnostic('AUTH_SCOPE_MISMATCH', '派生 cleanup 授权的目标、环境或适配器与父授权不一致。', '/binding'));
          }
          const parentPerm = new Set(parent.binding.cleanup.permissions);
          const parentDestr = new Set(parent.binding.cleanup.destructiveOps);
          for (const op of binding.permissions) {
            if (!parentPerm.has(op) && !parentDestr.has(op)) {
              diagnostics.push(diagnostic('AUTH_SCOPE_MISMATCH', `派生 cleanup 授权包含父授权未授予的权限：${op}`, '/binding/permissions'));
            }
          }
          for (const op of binding.destructiveOps) {
            if (!parentDestr.has(op)) {
              diagnostics.push(diagnostic('AUTH_SCOPE_MISMATCH', `派生 cleanup 授权包含父授权未授予的破坏性操作：${op}`, '/binding/destructiveOps'));
            }
          }
        }
      }
    }
  }
  if (auth.revokedAt !== undefined || auth.approval.revokedAt !== undefined) {
    diagnostics.push(diagnostic('AUTH_REVOKED', '授权已撤销。', '/revokedAt'));
  }
  const ownExpiry = expirationMs(auth);
  if (!Number.isFinite(ownExpiry) || nowMs > ownExpiry) {
    diagnostics.push(diagnostic('AUTH_EXPIRED', '授权已过期。', '/binding/expiresAt'));
  }
  if (diagnostics.length > 0) return { ok: false, diagnostics };
  return { ok: true, value: auth, diagnostics: [] };
}

export interface DeploymentRequestBindingInput {
  kind: DeploymentKind;
  deploymentId: string;
  target: DeploymentTarget;
  environment: string;
  adapter: AdapterRef;
  releaseId?: string;
  releaseManifestDigest?: Digest;
  deploymentManifestDigest?: Digest;
  rollbackOf?: string;
  cleanupOf?: CleanupOfRef;
  cleanupPlanDigest?: Digest;
  stepPlanDigest?: Digest;
}

/**
 * Bind an authorization record to a concrete deployment request.
 * A signed deploy authorization cannot be reused for a rollback/cleanup or another deployment.
 */
export function authorizeDeploymentRequest(
  authorization: unknown,
  request: DeploymentRequestBindingInput,
  options: AuthorizationValidationOptions = {},
): Result<DeploymentAuthorization> {
  const validated = validateDeploymentAuthorization(authorization, options);
  if (!validated.ok) return validated;
  const auth = validated.value;
  const binding = auth.binding;
  if (binding.kind !== request.kind) {
    return fail('AUTH_BINDING_MISMATCH', `授权类型 ${binding.kind} 与请求类型 ${request.kind} 不一致。`, '/binding/kind');
  }
  if (binding.deploymentId !== request.deploymentId) {
    return fail('AUTH_BINDING_MISMATCH', '授权绑定的 deploymentId 与请求不一致。', '/binding/deploymentId');
  }
  if (binding.executionTargetId !== request.target.executionTargetId
    || binding.environment !== request.environment
    || binding.adapter.assetId !== request.adapter.assetId
    || binding.adapter.version !== request.adapter.version
    || !sameCanonical(binding.targetRef, request.target.targetRef)) {
    return fail('AUTH_SCOPE_MISMATCH', '授权绑定的目标、环境或适配器与请求不一致。', '/binding');
  }
  if (binding.kind === 'deploy' || binding.kind === 'rollback') {
    if (request.releaseId === undefined || request.releaseManifestDigest === undefined || request.deploymentManifestDigest === undefined) {
      return fail('AUTH_BINDING_MISMATCH', 'deploy/rollback 请求缺少用于绑定校验的 release 摘要。', '/binding');
    }
    if (binding.releaseId !== request.releaseId
      || binding.releaseManifestDigest !== request.releaseManifestDigest
      || binding.deploymentManifestDigest !== request.deploymentManifestDigest) {
      return fail('AUTH_BINDING_MISMATCH', '授权绑定的 release 摘要与请求不一致。', '/binding');
    }
    if (binding.kind === 'rollback' && binding.rollbackOf !== request.rollbackOf) {
      return fail('AUTH_BINDING_MISMATCH', 'rollback 授权绑定的 rollbackOf 与请求不一致。', '/binding/rollbackOf');
    }
  } else {
    if (request.cleanupOf === undefined || request.cleanupPlanDigest === undefined) {
      return fail('AUTH_BINDING_MISMATCH', 'cleanup 请求缺少 cleanupOf 或 cleanupPlanDigest。', '/binding');
    }
    if (!sameCanonical(binding.cleanupOf, request.cleanupOf) || binding.cleanupPlanDigest !== request.cleanupPlanDigest) {
      return fail('AUTH_BINDING_MISMATCH', 'cleanup 授权绑定的清理对象或清理计划摘要与请求不一致。', '/binding');
    }
  }
  if (request.stepPlanDigest !== undefined && binding.stepPlanDigest !== request.stepPlanDigest) {
    return fail('STEP_PLAN_MISMATCH', '请求 stepPlanDigest 与授权绑定不一致。', '/binding/stepPlanDigest');
  }
  return { ok: true, value: auth, diagnostics: [] };
}

export function validateRollbackTarget(target: { status: string; effectiveOutcome: string }): Result<void> {
  if (target.status === 'succeeded' || target.effectiveOutcome === 'succeeded') {
    return { ok: true, value: undefined, diagnostics: [] };
  }
  return fail('ROLLBACK_TARGET_NOT_ACTIVE', 'rollback 目标记录不是成功态（status/effectiveOutcome 均非 succeeded）。');
}

export interface StepAuthorizationContext {
  now?: string | Date;
  parentAuthorization?: DeploymentAuthorization;
  adapter?: DeployAdapterDescriptor;
  expectedSteps?: readonly StepRef[];
  expectedStepPlanDigest?: Digest;
  cleanupPlan?: CleanupPlan;
  createdResources?: readonly ResourceRef[];
  original?: {
    deploymentId: string;
    terminalStatus: string;
    terminalEventDigest: string;
    deploymentManifestDigest: string;
    createdResources: readonly ResourceRef[];
  };
  rollbackTarget?: { status: string; effectiveOutcome: string };
  /** When true, a step needing a permission outside the signed binding is reported as privilege escalation. */
  executing?: boolean;
}

/**
 * Authorize a single execution step against a validated binding, adapter catalog and optional plan.
 * The check is re-run before every step; no authorization state is cached.
 */
export function checkStepAuthorization(
  authorization: unknown,
  step: StepRef,
  context: StepAuthorizationContext = {},
): Result<void> {
  const validated = validateDeploymentAuthorization(authorization, {
    ...(context.now === undefined ? {} : { now: context.now }),
    ...(context.parentAuthorization === undefined ? {} : { parentAuthorization: context.parentAuthorization }),
  });
  if (!validated.ok) return validated;
  const auth = validated.value;
  const binding = auth.binding;
  if (binding.kind === 'cleanup' && binding.preauthorizedBy !== undefined && context.original !== undefined
    && !TERMINAL_NON_SUCCESS.has(context.original.terminalStatus)) {
    return fail('CLEANUP_NOT_AUTHORIZED', '预授权清理仅允许原部署以失败/取消/超时/过期/孤立/拒绝终态结束。', '/binding/preauthorizedBy');
  }
  if (binding.kind === 'rollback') {
    // Fail-closed: rollback step authorization requires the target record state; absence is not "allowed".
    const targetResult = validateRollbackTarget(context.rollbackTarget ?? { status: 'unknown', effectiveOutcome: 'unknown' });
    if (!targetResult.ok) return targetResult;
  }
  const inPermissions = binding.permissions.includes(step.op);
  const inDestructive = binding.destructiveOps.includes(step.op);
  if (context.adapter !== undefined) {
    const entry = context.adapter.permissionCatalog.find((item) => item.id === step.op);
    if (entry === undefined) {
      return fail('UNKNOWN_PERMISSION', `步骤操作 ${step.op} 不在适配器权限目录内。`);
    }
    if (entry.destructive && !inDestructive) {
      return fail('OP_DESTRUCTIVE_NOT_GRANTED', `破坏性操作 ${step.op} 未在 destructiveOps 显式授予。`);
    }
    if (!inPermissions && !inDestructive) {
      return fail(context.executing === true ? 'PRIVILEGE_ESCALATION_BLOCKED' : 'OP_NOT_AUTHORIZED',
        context.executing === true ? `执行期扩权被拦截：${step.op} 不在已签名权限内。` : `步骤操作 ${step.op} 未在授权 permissions/destructiveOps 内。`);
    }
  } else if (!inPermissions && !inDestructive) {
    return fail(context.executing === true ? 'PRIVILEGE_ESCALATION_BLOCKED' : 'OP_NOT_AUTHORIZED',
      context.executing === true ? `执行期扩权被拦截：${step.op} 不在已签名权限内。` : `步骤操作 ${step.op} 未在授权 permissions/destructiveOps 内。`);
  }
  if (context.expectedSteps !== undefined) {
    const digest = computeStepPlanDigest(context.expectedSteps);
    if (digest !== binding.stepPlanDigest) {
      return fail('STEP_PLAN_MISMATCH', 'expectedSteps 的 stepPlanDigest 与授权绑定不一致。', '/binding/stepPlanDigest');
    }
    const match = context.expectedSteps.some((item) =>
      item.stepId === step.stepId && item.op === step.op
      && (item.resourceId === undefined || step.resourceId === undefined || item.resourceId === step.resourceId));
    if (!match) return fail('STEP_PLAN_MISMATCH', `步骤 ${step.stepId}/${step.op} 不在已授权步骤计划内。`);
  }
  if (context.expectedStepPlanDigest !== undefined && context.expectedStepPlanDigest !== binding.stepPlanDigest) {
    return fail('STEP_PLAN_MISMATCH', 'expectedStepPlanDigest 与授权绑定不一致。', '/binding/stepPlanDigest');
  }
  if (binding.kind === 'cleanup' && context.cleanupPlan !== undefined) {
    if (context.cleanupPlan.cleanupPlanDigest !== binding.cleanupPlanDigest) {
      return fail('CLEANUP_PLAN_DIGEST_MISMATCH', 'cleanupPlan.cleanupPlanDigest 与授权绑定不一致。', '/binding/cleanupPlanDigest');
    }
    const planValidation = validateCleanupPlan(context.cleanupPlan, context.original === undefined ? {} : {
      original: {
        deploymentId: context.original.deploymentId,
        terminalStatus: context.original.terminalStatus,
        terminalEventDigest: context.original.terminalEventDigest,
        deploymentManifestDigest: context.original.deploymentManifestDigest,
        createdResources: context.original.createdResources,
      },
    });
    if (!planValidation.ok) return planValidation;
    if (context.original !== undefined && !sameCanonical(context.cleanupPlan.cleanupOf, binding.cleanupOf)) {
      return fail('AUTH_BINDING_MISMATCH', '清理计划 cleanupOf 与授权绑定不一致。', '/binding/cleanupOf');
    }
    const planStep = context.cleanupPlan.steps.find((item) => item.stepId === step.stepId && item.op === step.op && item.resourceId === step.resourceId);
    if (planStep === undefined) {
      return fail('STEP_PLAN_MISMATCH', `清理步骤 ${step.stepId}/${step.op} 不在授权清理计划内。`);
    }
    const createdIds = new Set((context.original?.createdResources ?? context.createdResources ?? []).map((item) => item.resourceId));
    if (createdIds.size > 0 && step.resourceId !== undefined && !createdIds.has(step.resourceId)) {
      return fail('RESOURCE_NOT_OWNED_BY_DEPLOYMENT', '清理步骤引用的资源不属于原部署。');
    }
  }
  return { ok: true, value: undefined, diagnostics: [] };
}

/**
 * Validate and authorize a full cleanup plan execution: independent auth needs all binding digests;
 * preauthorized cleanup additionally requires the original deployment's non-success terminal state.
 */
export function authorizeCleanupExecution(
  plan: unknown,
  authorization: unknown,
  context: StepAuthorizationContext = {},
): Result<CleanupPlan> {
  const planResult = validateCleanupPlan(plan, context.original === undefined ? {} : {
    original: {
      deploymentId: context.original.deploymentId,
      terminalStatus: context.original.terminalStatus,
      terminalEventDigest: context.original.terminalEventDigest,
      deploymentManifestDigest: context.original.deploymentManifestDigest,
      createdResources: context.original.createdResources,
    },
  });
  if (!planResult.ok) return planResult;
  const cleanupPlan = planResult.value;
  const validated = validateDeploymentAuthorization(authorization, {
    ...(context.now === undefined ? {} : { now: context.now }),
    ...(context.parentAuthorization === undefined ? {} : { parentAuthorization: context.parentAuthorization }),
  });
  if (!validated.ok) return validated;
  const auth = validated.value;
  if (auth.binding.kind !== 'cleanup') {
    return fail('CLEANUP_NOT_AUTHORIZED', '清理执行必须使用 cleanup 授权绑定。', '/binding/kind');
  }
  const binding = auth.binding;
  if (cleanupPlan.cleanupOf.deploymentId !== binding.cleanupOf.deploymentId
    || cleanupPlan.cleanupOf.terminalEventDigest !== binding.cleanupOf.terminalEventDigest
    || cleanupPlan.cleanupOf.deploymentManifestDigest !== binding.cleanupOf.deploymentManifestDigest
    || cleanupPlan.cleanupPlanDigest !== binding.cleanupPlanDigest) {
    return fail('AUTH_BINDING_MISMATCH', '清理计划的 cleanupOf 或 cleanupPlanDigest 与授权绑定不一致。', '/binding');
  }
  if (!sameCanonical(binding.cleanupOf, cleanupPlan.cleanupOf)) {
    return fail('AUTH_BINDING_MISMATCH', '清理计划 cleanupOf 与授权绑定不一致。', '/binding/cleanupOf');
  }
  if (binding.executionTargetId !== cleanupPlan.target.executionTargetId
    || binding.environment !== cleanupPlan.environment
    || binding.adapter.assetId !== cleanupPlan.adapter.assetId
    || binding.adapter.version !== cleanupPlan.adapter.version
    || !sameCanonical(binding.targetRef, cleanupPlan.target.targetRef)) {
    return fail('AUTH_SCOPE_MISMATCH', '清理计划的目标、环境或适配器与授权绑定不一致。', '/binding');
  }
  if (binding.stepPlanDigest !== computeStepPlanDigest(cleanupPlan.steps)) {
    return fail('STEP_PLAN_MISMATCH', '清理计划步骤摘要与授权绑定不一致。', '/binding/stepPlanDigest');
  }
  if (binding.preauthorizedBy !== undefined) {
    if (context.original === undefined) {
      return fail('CLEANUP_NOT_AUTHORIZED', '预授权清理执行缺少原部署记录上下文。', '/binding/preauthorizedBy');
    }
    if (!TERMINAL_NON_SUCCESS.has(context.original.terminalStatus)) {
      return fail('CLEANUP_NOT_AUTHORIZED', '预授权清理仅允许原部署以失败/取消/超时/过期/孤立/拒绝终态结束。', '/binding/preauthorizedBy');
    }
  }
  for (const step of cleanupPlan.steps) {
    const stepResult = checkStepAuthorization(auth, step, {
      ...(context.now === undefined ? {} : { now: context.now }),
      ...(context.parentAuthorization === undefined ? {} : { parentAuthorization: context.parentAuthorization }),
      ...(context.adapter === undefined ? {} : { adapter: context.adapter }),
      cleanupPlan,
      expectedSteps: cleanupPlan.steps,
      ...(context.original === undefined ? {} : { original: context.original }),
    });
    if (!stepResult.ok) return stepResult;
  }
  return { ok: true, value: cleanupPlan, diagnostics: [] };
}

export { firstCode };
