import type { Result } from '../../shared/types/index.js';
import { canonicalJson } from '../../host-capability/src/canonical.ts';
import type {
  Actor,
  CleanupPlan,
  DeployAdapterDescriptor,
  DeploymentAuthorization,
  DeploymentEvent,
  DeploymentEventDataMap,
  DeploymentEventDraft,
  DeploymentEventType,
  DeploymentStatus,
  Digest,
  EffectiveOutcome,
  ResourceRef,
  StepRef,
} from '../types/index.js';
import { authorizeDeploymentRequest, checkStepAuthorization } from './authorization.ts';
import { fail } from './common.ts';
import {
  computeCleanupPlanDigest,
  computeDeploymentManifestDigest,
  computeEventDigest,
  computeStepPlanDigest,
} from './digest.ts';
import { projectDeployment } from './projection.ts';
import { isTerminalStatus, validateCleanupPlan, validateDeploymentEventSchema } from './validate.ts';

const POST_TERMINAL_EVENTS: ReadonlySet<DeploymentEventType> = new Set<DeploymentEventType>([
  'late-evidence-arrived',
  'reconciliation-evaluated',
  'reconciliation-decided',
  'evidence-rejected',
  'anchor-recorded',
  'note',
]);

const SYSTEM_ACTOR: Actor = { kind: 'service', id: 'system' };

export interface ActiveDeploymentSummary {
  deploymentId: string;
  kind: string;
  status: string;
  releaseId?: string;
  executionTargetId?: string;
  environment?: string;
}

export interface DeploymentAppendContext {
  now?: string | Date;
  authorization?: DeploymentAuthorization;
  parentAuthorization?: DeploymentAuthorization;
  adapter?: DeployAdapterDescriptor;
  steps?: readonly StepRef[];
  /** Verified evidence lookup: evidenceId -> evidenceDigest. Absence fails closed (EV_UNVERIFIED). */
  evidence?: Readonly<Record<string, Digest>>;
  activeDeployments?: readonly ActiveDeploymentSummary[];
  originalDeployment?: {
    deploymentId: string;
    terminalStatus: string;
    terminalEventDigest: string;
    deploymentManifestDigest: string;
    createdResources: readonly ResourceRef[];
  };
  rollbackTarget?: { status: string; effectiveOutcome: string };
  reconcileWindowMs?: number;
}

export interface AppendDeploymentResult {
  events: DeploymentEvent[];
  appended: DeploymentEvent[];
  idempotent: boolean;
  deploymentId: string;
}

function sealEvent(seq: number, prevEventDigest: Digest | null, draft: DeploymentEventDraft): DeploymentEvent {
  const unsigned = {
    seq,
    type: draft.type,
    at: draft.at,
    actor: draft.actor,
    data: draft.data,
    prevEventDigest,
  };
  const eventDigest = computeEventDigest(unsigned);
  return { ...unsigned, eventDigest } as unknown as DeploymentEvent;
}

function currentNow(draft: DeploymentEventDraft, context: DeploymentAppendContext): string {
  if (context.now === undefined) return draft.at;
  return typeof context.now === 'string' ? context.now : context.now.toISOString();
}

function requestedFieldError(draft: DeploymentEventDraft): { code: string; message: string; pointer: string } | null {
  if (draft.type !== 'requested') return null;
  const data = draft.data as unknown as Record<string, unknown>;
  const kind = data.kind;
  if (kind === 'cleanup') {
    for (const field of ['releaseId', 'releaseManifestDigest', 'deploymentManifestDigest', 'rollbackOf', 'manifest']) {
      if (field in data) {
        return { code: 'EVENT_FIELD_NOT_APPLICABLE', message: `cleanup requested 事件不允许包含字段 ${field}。`, pointer: `/data/${field}` };
      }
    }
  } else if (kind === 'deploy' || kind === 'rollback') {
    for (const field of ['cleanupOf', 'cleanupPlanDigest', 'cleanupPlan']) {
      if (field in data) {
        return { code: 'EVENT_FIELD_NOT_APPLICABLE', message: `${kind} requested 事件不允许包含字段 ${field}。`, pointer: `/data/${field}` };
      }
    }
  }
  return null;
}

function evidenceVerified(evidenceId: string, context: DeploymentAppendContext): boolean {
  const value = context.evidence?.[evidenceId];
  return typeof value === 'string' && value.length > 0;
}

function checkResourceOwnership(resources: readonly ResourceRef[], deploymentId: string): Result<void> {
  for (const resource of resources) {
    if (resource.deploymentId !== deploymentId) {
      return fail('RESOURCE_NOT_OWNED_BY_DEPLOYMENT', `资源 ${resource.resourceId} 的 deploymentId 标签不属于本次部署 ${deploymentId}。`);
    }
  }
  return { ok: true, value: undefined, diagnostics: [] };
}

function requestedCleanupPlan(events: readonly DeploymentEvent[]): CleanupPlan | undefined {
  const first = events[0];
  if (first === undefined || first.type !== 'requested') return undefined;
  const data = first.data as DeploymentEventDataMap['requested'];
  return data.kind === 'cleanup' ? data.cleanupPlan : undefined;
}

function lastInDoubtEvent(events: readonly DeploymentEvent[]): DeploymentEventDataMap['in-doubt'] & { at: string; seq: number } | undefined {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index];
    if (event?.type === 'in-doubt') {
      const data = event.data as DeploymentEventDataMap['in-doubt'];
      return { ...data, at: event.at, seq: event.seq };
    }
  }
  return undefined;
}

function stepsForStream(events: readonly DeploymentEvent[], context: DeploymentAppendContext): readonly StepRef[] | undefined {
  const cleanup = requestedCleanupPlan(events);
  if (cleanup !== undefined) return context.steps ?? cleanup.steps;
  return context.steps;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function requestBindingInput(requested: DeploymentEventDataMap['requested'], stepPlanDigest?: Digest) {
  const base = {
    kind: requested.kind,
    deploymentId: requested.deploymentId,
    target: requested.target,
    environment: requested.environment,
    adapter: requested.adapter,
    ...(stepPlanDigest === undefined ? {} : { stepPlanDigest }),
  };
  if (requested.kind === 'cleanup') {
    return { ...base, cleanupOf: requested.cleanupOf, cleanupPlanDigest: requested.cleanupPlanDigest };
  }
  return {
    ...base,
    releaseId: requested.releaseId,
    releaseManifestDigest: requested.releaseManifestDigest,
    deploymentManifestDigest: requested.deploymentManifestDigest,
    ...(requested.kind === 'rollback' ? { rollbackOf: requested.rollbackOf } : {}),
  };
}

/**
 * Append one draft event to an append-only deployment chain.
 * - Caller supplies type/at/actor/data; seq, prevEventDigest and eventDigest are computed here.
 * - Rejects invalid schema, field applicability, state transitions, authorization gaps, unverifiable
 *   evidence and digest mismatches fail-closed without mutating the input events.
 * - A terminal reconciliation-evaluated(discrepancy=none, requiredAction=no-action) automatically
 *   appends a system reconciliation-decided(no-action) event (returned in `appended`).
 */
export function appendDeploymentEvent(
  events: readonly DeploymentEvent[],
  draft: DeploymentEventDraft,
  context: DeploymentAppendContext = {},
): Result<AppendDeploymentResult> {
  const lastEvent = events[events.length - 1];
  const deploymentIdFromExisting = events[0]?.type === 'requested'
    ? (events[0].data as DeploymentEventDataMap['requested']).deploymentId
    : undefined;

  // T1 idempotency: same idempotencyKey + same payload returns the existing stream; different payload reuses key.
  if (draft.type === 'requested' && events.length > 0) {
    const first = events[0];
    const existing = first?.type === 'requested' ? (first.data as DeploymentEventDataMap['requested']) : undefined;
    if (existing !== undefined && existing.idempotencyKey === draft.data.idempotencyKey) {
      if (canonicalJson(existing) === canonicalJson(draft.data)) {
        return {
          ok: true,
          value: { events: [...events], appended: [], idempotent: true, deploymentId: existing.deploymentId },
          diagnostics: [],
        };
      }
      return fail('IDEMPOTENCY_KEY_REUSED', '同一 idempotencyKey 被用于不同请求负载。');
    }
    return fail('EVENT_NOT_ALLOWED_IN_STATE', '已有记录流不接受新的 requested 事件；新部署必须开启新的记录流。');
  }
  if (draft.type === 'requested' && events.length === 0) {
    const data = draft.data;
    if (data.kind === 'deploy' || data.kind === 'rollback') {
      for (const active of context.activeDeployments ?? []) {
        if (active.deploymentId === data.deploymentId) continue;
        if (isTerminalStatus(active.status)) continue;
        if ((active.kind === 'deploy' || active.kind === 'rollback')
          && active.releaseId === data.releaseId
          && active.executionTargetId === data.target.executionTargetId
          && active.environment === data.environment) {
          return fail('CONFLICT_ACTIVE_DEPLOYMENT', `同一 (release, target, env) 存在活跃部署 ${active.deploymentId}（${active.status}）。`);
        }
      }
    }
  }
  if (events.length === 0 && draft.type !== 'requested') {
    return fail('EVENT_NOT_ALLOWED_IN_STATE', '新记录流必须以 requested 事件开始。');
  }

  // Duplicate late evidence id is an idempotent no-op and consumes no seq.
  if (draft.type === 'late-evidence-arrived' && events.length > 0) {
    for (const event of events) {
      if (event.type === 'late-evidence-arrived'
        && (event.data as DeploymentEventDataMap['late-evidence-arrived']).evidenceId === draft.data.evidenceId) {
        return {
          ok: true,
          value: { events: [...events], appended: [], idempotent: true, deploymentId: deploymentIdFromExisting ?? '' },
          diagnostics: [],
        };
      }
    }
  }

  let projection: ReturnType<typeof projectDeployment> | null = null;
  let status: DeploymentStatus | null = null;
  if (events.length > 0) {
    projection = projectDeployment(events);
    status = projection.record.status;
    if (isTerminalStatus(status) && !POST_TERMINAL_EVENTS.has(draft.type)) {
      return fail('EVENT_NOT_ALLOWED_AFTER_TERMINAL', `记录已处于终态 ${status}，不允许追加 ${draft.type}。`);
    }
  }

  const fieldError = requestedFieldError(draft);
  if (fieldError !== null) return fail(fieldError.code, fieldError.message, fieldError.pointer);

  // State-dependent prechecks that must surface contract codes before generic schema errors.
  if (draft.type === 'remote-succeeded' && status !== null) {
    if (status === 'cancelling' && draft.data.observedDuringCancel === undefined) {
      return fail('EVENT_FIELD_REQUIRED_IN_STATE', 'cancelling 状态下 remote-succeeded 必须携带 observedDuringCancel=true。', '/data/observedDuringCancel');
    }
    if (status !== 'cancelling' && draft.data.observedDuringCancel !== undefined) {
      return fail('EVENT_FIELD_NOT_APPLICABLE', 'observedDuringCancel 仅允许出现在 cancelling 状态。', '/data/observedDuringCancel');
    }
  }

  const seq = lastEvent === undefined ? 1 : lastEvent.seq + 1;
  const prevEventDigest = lastEvent === undefined ? null : lastEvent.eventDigest;
  const candidate = sealEvent(seq, prevEventDigest, draft);

  const schemaResult = validateDeploymentEventSchema(candidate);
  if (!schemaResult.ok) return { ok: false, diagnostics: schemaResult.diagnostics };

  const now = currentNow(draft, context);
  const policy = { now, ...(context.parentAuthorization === undefined ? {} : { parentAuthorization: context.parentAuthorization }) };
  const firstRequested = events.length > 0 || draft.type === 'requested'
    ? (draft.type === 'requested' ? draft.data : (events[0]?.data as DeploymentEventDataMap['requested']))
    : undefined;
  const deploymentId = deploymentIdFromExisting ?? (firstRequested?.deploymentId ?? '');
  const kind = firstRequested?.kind;
  const cleanupContextForAuth = (): StepAuthorizationContextLocal => {
    const cleanupPlan = requestedCleanupPlan(events) ?? (draft.type === 'requested' && draft.data.kind === 'cleanup' ? draft.data.cleanupPlan : undefined);
    const steps = stepsForStream(events, context) ?? cleanupPlan?.steps;
    return {
      now,
      ...(context.parentAuthorization === undefined ? {} : { parentAuthorization: context.parentAuthorization }),
      ...(context.adapter === undefined ? {} : { adapter: context.adapter }),
      ...(steps === undefined ? {} : { expectedSteps: steps }),
      ...(cleanupPlan === undefined ? {} : { cleanupPlan }),
      ...(context.originalDeployment === undefined ? {} : { original: context.originalDeployment }),
      ...(context.rollbackTarget === undefined ? {} : { rollbackTarget: context.rollbackTarget }),
    };
  };

  switch (draft.type) {
    case 'requested': {
      if (draft.data.kind === 'deploy' || draft.data.kind === 'rollback') {
        const manifestDigest = computeDeploymentManifestDigest(draft.data.manifest);
        if (manifestDigest !== draft.data.deploymentManifestDigest) {
          return fail('MANIFEST_DIGEST_MISMATCH', 'requested.deploymentManifestDigest 与 manifest 剥离自身摘要后的摘要不一致。', '/data/deploymentManifestDigest');
        }
        if (draft.data.manifest.release.releaseId !== draft.data.releaseId
          || draft.data.manifest.release.releaseManifestDigest !== draft.data.releaseManifestDigest) {
          return fail('MANIFEST_DIGEST_MISMATCH', 'requested 的 release 身份/摘要与内嵌 deployment manifest 不一致。', '/data/manifest/release');
        }
        if (draft.data.kind === 'rollback' && draft.data.manifest.kind !== 'rollback') {
          return fail('MANIFEST_DIGEST_MISMATCH', 'rollback requested 必须内嵌 kind=rollback 的 deployment manifest。', '/data/manifest/kind');
        }
        if (draft.data.kind === 'rollback' && context.rollbackTarget !== undefined) {
          const targetStatus = context.rollbackTarget.status;
          const effective = context.rollbackTarget.effectiveOutcome;
          if (targetStatus !== 'succeeded' && effective !== 'succeeded') {
            return fail('ROLLBACK_TARGET_NOT_ACTIVE', '回滚目标记录必须为 succeeded 或 effectiveOutcome=succeeded。', '/data/rollbackOf');
          }
        }
      } else {
        const planDigest = computeCleanupPlanDigest(draft.data.cleanupPlan);
        if (planDigest !== draft.data.cleanupPlanDigest) {
          return fail('CLEANUP_PLAN_DIGEST_MISMATCH', 'requested.cleanupPlanDigest 与 cleanupPlan 剥离自身摘要后的摘要不一致。', '/data/cleanupPlanDigest');
        }
        const plan = validateCleanupPlan(draft.data.cleanupPlan, context.originalDeployment === undefined ? {} : {
          original: {
            deploymentId: context.originalDeployment.deploymentId,
            terminalStatus: context.originalDeployment.terminalStatus,
            terminalEventDigest: context.originalDeployment.terminalEventDigest,
            deploymentManifestDigest: context.originalDeployment.deploymentManifestDigest,
            createdResources: context.originalDeployment.createdResources,
          },
        });
        if (!plan.ok) return plan;
        if (canonicalJson(draft.data.cleanupOf) !== canonicalJson(draft.data.cleanupPlan.cleanupOf)) {
          return fail('CLEANUP_PLAN_DIGEST_MISMATCH', 'requested.cleanupOf 与 cleanupPlan.cleanupOf 不一致。', '/data/cleanupOf');
        }
      }
      break;
    }
    case 'validation-failed': {
      if (status === null || !['requested', 'authorized', 'started', 'cancelling'].includes(status)) {
        return fail('EVENT_NOT_ALLOWED_IN_STATE', `validation-failed 不允许在状态 ${status ?? 'none'} 出现。`);
      }
      break;
    }
    case 'authorization-bound': {
      if (status !== 'requested' || firstRequested === undefined) {
        return fail('EVENT_NOT_ALLOWED_IN_STATE', `authorization-bound 只允许从 requested 状态追加，当前为 ${status ?? 'none'}。`);
      }
      if (context.authorization === undefined) {
        return fail('AUTH_BINDING_MISMATCH', 'authorization-bound 缺少可校验的授权上下文（fail-closed）。');
      }
      const bound = authorizeDeploymentRequest(context.authorization, requestBindingInput(firstRequested, draft.data.stepPlanDigest), policy);
      if (!bound.ok) return bound;
      const binding = bound.value.binding;
      if (draft.data.authorizationId !== bound.value.authorizationId
        || draft.data.bindingDigest !== binding.bindingDigest
        || draft.data.stepPlanDigest !== binding.stepPlanDigest) {
        return fail('AUTH_BINDING_MISMATCH', 'authorization-bound 事件的授权 id/绑定摘要/步骤计划摘要与授权记录不一致。');
      }
      if (binding.kind === 'cleanup') {
        if (draft.data.cleanupPlanDigest === undefined) {
          return fail('EVENT_FIELD_REQUIRED_IN_STATE', 'cleanup authorization-bound 必须携带 cleanupPlanDigest。', '/data/cleanupPlanDigest');
        }
        if (draft.data.cleanupPlanDigest !== binding.cleanupPlanDigest) {
          return fail('AUTH_BINDING_MISMATCH', 'authorization-bound.cleanupPlanDigest 与授权绑定不一致。', '/data/cleanupPlanDigest');
        }
      }
      const steps = stepsForStream(events, context) ?? (firstRequested.kind === 'cleanup' ? firstRequested.cleanupPlan.steps : undefined);
      if (steps !== undefined && computeStepPlanDigest(steps) !== binding.stepPlanDigest) {
        return fail('STEP_PLAN_MISMATCH', '实际步骤计划的 stepPlanDigest 与授权绑定不一致。');
      }
      break;
    }
    case 'authorization-invalid': {
      if (status === null || !['requested', 'authorized', 'started', 'cancelling'].includes(status)) {
        return fail('EVENT_NOT_ALLOWED_IN_STATE', `authorization-invalid 不允许在状态 ${status ?? 'none'} 出现。`);
      }
      break;
    }
    case 'started': {
      if (status !== 'authorized' || firstRequested === undefined) {
        return fail('EVENT_NOT_ALLOWED_IN_STATE', `started 只允许从 authorized 状态追加，当前为 ${status ?? 'none'}。`);
      }
      if (context.authorization === undefined) {
        return fail('AUTH_BINDING_MISMATCH', 'started 缺少可校验的授权上下文（fail-closed）。');
      }
      const stepPlanDigest = context.authorization.binding.kind === firstRequested.kind
        ? context.authorization.binding.stepPlanDigest
        : undefined;
      const bound = authorizeDeploymentRequest(context.authorization, requestBindingInput(firstRequested, stepPlanDigest), policy);
      if (!bound.ok) return bound;
      const steps = stepsForStream(events, context);
      if (steps !== undefined && steps.length > 0) {
        const firstStep = steps[0];
        if (firstStep !== undefined) {
          const stepResult = checkStepAuthorization(context.authorization, firstStep, cleanupContextForAuth());
          if (!stepResult.ok) return stepResult;
        }
      }
      break;
    }
    case 'host-accepted': {
      if (status !== 'started') {
        return fail('EVENT_NOT_ALLOWED_IN_STATE', `host-accepted 只允许在 started 状态追加，当前为 ${status ?? 'none'}。`);
      }
      const ownership = checkResourceOwnership(draft.data.createdResourceIds, deploymentId);
      if (!ownership.ok) return ownership;
      break;
    }
    case 'cancel-requested': {
      if (kind === 'cleanup') return fail('EVENT_FIELD_NOT_APPLICABLE', 'cleanup 记录不可取消。');
      if (status !== 'authorized' && status !== 'started') {
        return fail('EVENT_NOT_ALLOWED_IN_STATE', `cancel-requested 只允许在 authorized/started 状态追加，当前为 ${status ?? 'none'}。`);
      }
      if (!draft.data.confirmedByHost) {
        return fail('EVENT_NOT_ALLOWED_IN_STATE', 'cancel-requested 需要宿主确认（confirmedByHost=true）才能推进取消状态。');
      }
      break;
    }
    case 'cancelled': {
      if (kind === 'cleanup') return fail('EVENT_FIELD_NOT_APPLICABLE', 'cleanup 记录不可取消。');
      if (status !== 'cancelling') {
        return fail('EVENT_NOT_ALLOWED_IN_STATE', `cancelled 只允许在 cancelling 状态追加，当前为 ${status ?? 'none'}。`);
      }
      break;
    }
    case 'cancel-failed': {
      if (kind === 'cleanup') return fail('EVENT_FIELD_NOT_APPLICABLE', 'cleanup 记录不可取消。');
      if (status !== 'cancelling') {
        return fail('EVENT_NOT_ALLOWED_IN_STATE', `cancel-failed 只允许在 cancelling 状态追加，当前为 ${status ?? 'none'}。`);
      }
      break;
    }
    case 'step-started': {
      if (status !== 'started') {
        return fail('EVENT_NOT_ALLOWED_IN_STATE', `step-started 只允许在 started 状态追加，当前为 ${status ?? 'none'}。`);
      }
      if (context.authorization === undefined) {
        return fail('AUTH_BINDING_MISMATCH', 'step-started 缺少可校验的授权上下文（fail-closed）。');
      }
      const ctx = cleanupContextForAuth();
      const steps = ctx.expectedSteps;
      if (steps === undefined) {
        return fail('STEP_PLAN_MISMATCH', 'step-started 缺少步骤计划上下文，无法核对授权 stepPlanDigest。');
      }
      const matchedStep = steps.find((item) => item.stepId === draft.data.stepId && item.op === draft.data.op);
      if (matchedStep === undefined) {
        return fail('STEP_PLAN_MISMATCH', `步骤 ${draft.data.stepId}/${draft.data.op} 不在已授权步骤计划内。`);
      }
      const stepResult = checkStepAuthorization(context.authorization, matchedStep, ctx);
      if (!stepResult.ok) return stepResult;
      break;
    }
    case 'step-succeeded':
    case 'step-failed': {
      if (status !== 'started' && status !== 'cancelling' && status !== 'in-doubt') {
        return fail('EVENT_NOT_ALLOWED_IN_STATE', `${draft.type} 只允许在 started/cancelling/in-doubt 状态追加，当前为 ${status ?? 'none'}。`);
      }
      break;
    }
    case 'remote-succeeded': {
      if (status !== 'started' && status !== 'cancelling') {
        return fail('EVENT_NOT_ALLOWED_IN_STATE', `remote-succeeded 只允许在 started/cancelling 状态追加，当前为 ${status ?? 'none'}。`);
      }
      if (!evidenceVerified(draft.data.evidenceId, context)) {
        return fail('EV_UNVERIFIED', `remote-succeeded 证据 ${draft.data.evidenceId} 无法核验或缺失。`, '/data/evidenceId');
      }
      break;
    }
    case 'remote-failed': {
      if (status !== 'started' && status !== 'cancelling') {
        return fail('EVENT_NOT_ALLOWED_IN_STATE', `remote-failed 只允许在 started/cancelling 状态追加，当前为 ${status ?? 'none'}。`);
      }
      const ownership = checkResourceOwnership(draft.data.createdResourceIds, deploymentId);
      if (!ownership.ok) return ownership;
      break;
    }
    case 'in-doubt': {
      if (status !== 'started' && status !== 'cancelling') {
        return fail('EVENT_NOT_ALLOWED_IN_STATE', `in-doubt 只允许在 started/cancelling 状态追加，当前为 ${status ?? 'none'}。`);
      }
      break;
    }
    case 'reconciled': {
      if (status !== 'in-doubt') {
        return fail('EVENT_NOT_ALLOWED_IN_STATE', `reconciled 只允许在 in-doubt 状态追加，当前为 ${status ?? 'none'}。`);
      }
      if (kind === 'cleanup' && draft.data.observedOutcome === 'succeeded') {
        return fail('EVENT_FIELD_NOT_APPLICABLE', 'cleanup 的 reconciled 应使用 observedOutcome=cleaned 或 failed。', '/data/observedOutcome');
      }
      if (kind !== 'cleanup' && draft.data.observedOutcome === 'cleaned') {
        return fail('EVENT_FIELD_NOT_APPLICABLE', 'deploy/rollback 的 reconciled 不允许 observedOutcome=cleaned。', '/data/observedOutcome');
      }
      const needsEvidence = draft.data.observedOutcome === 'succeeded' || draft.data.observedOutcome === 'cleaned';
      if (needsEvidence && draft.data.evidenceId === undefined) {
        return fail('EV_UNVERIFIED', 'reconciled 成功/清理完成结果缺少证据 evidenceId。', '/data/evidenceId');
      }
      if (draft.data.evidenceId !== undefined && !evidenceVerified(draft.data.evidenceId, context)) {
        return fail('EV_UNVERIFIED', 'reconciled 证据无法核验。', '/data/evidenceId');
      }
      break;
    }
    case 'cleanup-succeeded':
    case 'cleanup-failed': {
      if (kind !== 'cleanup') return fail('EVENT_FIELD_NOT_APPLICABLE', `${draft.type} 仅适用于 cleanup 记录。`);
      if (status !== 'started') {
        return fail('EVENT_NOT_ALLOWED_IN_STATE', `${draft.type} 只允许在 started 状态追加，当前为 ${status ?? 'none'}。`);
      }
      const plan = requestedCleanupPlan(events);
      const planIds = new Set((plan?.resources ?? []).map((item) => item.resourceId));
      const ids = draft.type === 'cleanup-succeeded' ? draft.data.removedIds : draft.data.remainingIds;
      for (const id of ids) {
        if (planIds.size > 0 && !planIds.has(id)) {
          return fail('RESOURCE_NOT_OWNED_BY_DEPLOYMENT', `cleanup 结果包含清理计划未声明的资源：${id}`);
        }
      }
      break;
    }
    case 'late-evidence-arrived': {
      const expected = context.evidence?.[draft.data.evidenceId];
      if (expected === undefined || expected !== draft.data.evidenceDigest) {
        return fail('EV_UNVERIFIED', `迟到证据 ${draft.data.evidenceId} 未通过可核验摘要比对。`, '/data/evidenceDigest');
      }
      break;
    }
    case 'reconciliation-evaluated': {
      if (status === 'in-doubt') {
        const inDoubt = lastInDoubtEvent(events);
        const windowMs = inDoubt?.timeoutMs ?? context.reconcileWindowMs ?? 0;
        const startMs = inDoubt === undefined ? Number.NaN : Date.parse(inDoubt.at);
        const eventMs = Date.parse(draft.at);
        if (Number.isFinite(startMs) && Number.isFinite(eventMs) && eventMs < startMs + windowMs) {
          return fail('RECONCILE_WINDOW_OPEN', 'in-doubt 对账窗口尚未结束，不能关闭记录。');
        }
        if (draft.data.observedReality === 'unknown') {
          // T17: no data and window reached -> unknown-orphan.
          break;
        }
        if (draft.data.requiredAction !== 'close') {
          return fail('EVENT_NOT_ALLOWED_IN_STATE', 'in-doubt 窗口结束只接受 requiredAction=close 或 observedReality=unknown 的 closing evaluated 事件。');
        }
        break;
      }
      if (status === null || !isTerminalStatus(status)) {
        return fail('EVENT_NOT_ALLOWED_IN_STATE', `reconciliation-evaluated 只允许在 in-doubt 或终态追加，当前为 ${status ?? 'none'}。`);
      }
      break;
    }
    case 'reconciliation-decided': {
      if (status === null || !isTerminalStatus(status)) {
        return fail('EVENT_NOT_ALLOWED_IN_STATE', `reconciliation-decided 只允许在终态追加，当前为 ${status ?? 'none'}。`);
      }
      if (draft.data.decision === 'dismissed' && (draft.actor.kind !== 'human' || draft.data.approvedBy === undefined || draft.data.approvedBy.trim() === '')) {
        return fail('EVENT_FIELD_REQUIRED_IN_STATE', 'dismissed 决策必须由人工操作者给出并提供 approvedBy。', '/data/approvedBy');
      }
      if (draft.data.decision === 'adopted' && (projection === null || projection.reconciliation.lateEvidence.length === 0)) {
        return fail('EV_UNVERIFIED', 'adopted 决策需要至少一条已验证的 lateEvidence。');
      }
      if (draft.data.decision === 'remediated') {
        const hasId = draft.data.followUpDeploymentId !== undefined;
        const hasArray = draft.data.followUp !== undefined && draft.data.followUp.length > 0;
        if (!hasId && !hasArray) {
          return fail('FOLLOWUP_REQUIRED', 'remediated 决策必须提供 followUpDeploymentId 或 followUp[]。');
        }
      }
      break;
    }
    case 'evidence-rejected': {
      break;
    }
    case 'anchor-recorded': {
      if (status === null || !isTerminalStatus(status)) {
        return fail('EVENT_NOT_ALLOWED_IN_STATE', 'anchor-recorded 只允许在终态后追加。');
      }
      if (draft.data.anchoredSeq > (lastEvent?.seq ?? 0)) {
        return fail('ANCHOR_AHEAD_OF_LOG', 'anchor-recorded 不能锚定尚不存在的 seq。', '/data/anchoredSeq');
      }
      break;
    }
    case 'note': {
      break;
    }
    default:
      return fail('EVENT_NOT_ALLOWED_IN_STATE', '未知事件类型。');
  }

  const nextEvents = [...events, candidate];
  const nextProjection = projectDeployment(nextEvents);

  // Terminal reconciliation-evaluated with no discrepancy + no-action auto-appends system decision.
  if (draft.type === 'reconciliation-evaluated'
    && status !== null && isTerminalStatus(status)
    && draft.data.discrepancy === 'none'
    && draft.data.requiredAction === 'no-action') {
    const decisionDraft: DeploymentEventDraft = {
      type: 'reconciliation-decided',
      at: draft.at,
      actor: SYSTEM_ACTOR,
      data: {
        decision: 'no-action',
        reason: 'reconciliation-evaluated: no discrepancy',
        actor: SYSTEM_ACTOR,
      },
    };
    const followUpResult = appendDeploymentEvent(nextEvents, decisionDraft, context);
    if (!followUpResult.ok) return followUpResult;
    return {
      ok: true,
      value: {
        events: followUpResult.value.events,
        appended: [candidate, ...followUpResult.value.appended],
        idempotent: false,
        deploymentId: nextProjection.record.deploymentId,
      },
      diagnostics: [],
    };
  }

  return {
    ok: true,
    value: {
      events: nextEvents,
      appended: [candidate],
      idempotent: false,
      deploymentId: nextProjection.record.deploymentId,
    },
    diagnostics: [],
  };
}

// Local alias to keep context construction decoupled from the public authorization module name.
interface StepAuthorizationContextLocal {
  now: string;
  parentAuthorization?: DeploymentAuthorization;
  adapter?: DeployAdapterDescriptor;
  expectedSteps?: readonly StepRef[];
  cleanupPlan?: CleanupPlan;
  original?: {
    deploymentId: string;
    terminalStatus: string;
    terminalEventDigest: string;
    deploymentManifestDigest: string;
    createdResources: readonly ResourceRef[];
  };
  rollbackTarget?: { status: string; effectiveOutcome: string };
}

export type { EffectiveOutcome };
