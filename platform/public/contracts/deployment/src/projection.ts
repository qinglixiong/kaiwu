import type {
  DeploymentEvent,
  DeploymentEventDataMap,
  DeploymentKind,
  DeploymentProjection,
  DeploymentRecordProjection,
  DeploymentStatus,
  Discrepancy,
  EffectiveOutcome,
  FollowUp,
  LateEvidenceProjection,
  ObservedReality,
  ReconciliationDecision,
  RejectedEvidenceProjection,
  ReconciliationProjection,
  RequestedData,
  ResourceRef,
  TerminalStatus,
  Timestamp,
} from '../types/index.js';
import { isTerminalStatus } from './validate.ts';

export interface ProjectionOptions {
  /** External follow-up record outcomes keyed by deploymentId; used only when a decision adopts remediation follow-up. */
  followUpOutcomes?: Readonly<Record<string, EffectiveOutcome>>;
  /** Optional follow-up kinds when a decision names only followUpDeploymentId. */
  followUpKinds?: Readonly<Record<string, FollowUp['kind']>>;
}

const POST_TERMINAL_EVENTS: ReadonlySet<string> = new Set([
  'late-evidence-arrived',
  'reconciliation-evaluated',
  'reconciliation-decided',
  'evidence-rejected',
  'anchor-recorded',
  'note',
]);

interface InDoubtInfo { seq: number; at: Timestamp; timeoutMs?: number }

function terminalizable(status: DeploymentStatus): status is TerminalStatus {
  return isTerminalStatus(status);
}

function uniquePush(list: string[], value: string): void {
  if (!list.includes(value)) list.push(value);
}

function uniqueResources(list: ResourceRef[], incoming: readonly ResourceRef[]): void {
  const seen = new Set(list.map((item) => item.resourceId));
  for (const item of incoming) {
    if (!seen.has(item.resourceId)) {
      seen.add(item.resourceId);
      list.push({ ...item });
    }
  }
}

function cloneTarget<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function deriveFromLate(late: readonly LateEvidenceProjection[], terminalStatus: DeploymentStatus): { observedReality: ObservedReality; discrepancy: Discrepancy } {
  if (late.length === 0) return { observedReality: 'unknown', discrepancy: 'none' };
  const latest = late[late.length - 1];
  if (latest === undefined) return { observedReality: 'unknown', discrepancy: 'none' };
  const outcome = latest.observedOutcome;
  if (outcome === 'partial') return { observedReality: 'partial-resources', discrepancy: 'ORPHAN_RESOURCES' };
  if (outcome === 'succeeded') {
    if (terminalStatus === 'succeeded') return { observedReality: 'matches-terminal', discrepancy: 'none' };
    if (terminalStatus === 'failed') return { observedReality: 'contradicts-terminal', discrepancy: 'TERMINAL_FAILED_BUT_REMOTE_SUCCEEDED' };
    if (terminalStatus === 'cancelled') return { observedReality: 'contradicts-terminal', discrepancy: 'TERMINAL_CANCELLED_BUT_REMOTE_SUCCEEDED' };
    return { observedReality: 'contradicts-terminal', discrepancy: 'ORPHAN_RESOURCES' };
  }
  // outcome === 'failed'
  if (terminalStatus === 'failed') return { observedReality: 'matches-terminal', discrepancy: 'none' };
  if (terminalStatus === 'succeeded') return { observedReality: 'contradicts-terminal', discrepancy: 'TERMINAL_SUCCEEDED_BUT_REMOTE_GONE' };
  return { observedReality: 'matches-terminal', discrepancy: 'none' };
}

/**
 * Pure projection of an append-only deployment event chain.
 * - Event chain integrity must be checked separately with verifyDeploymentChain; projection never writes events.
 * - Any non-post-terminal event after a terminal state violates the projection invariant.
 * - attempt.status/terminalSeq/terminalEventDigest never change after terminal.
 * - updatedAt is derived from the last event `at` (never hand-authored).
 */
export function projectDeployment(events: readonly DeploymentEvent[], options: ProjectionOptions = {}): DeploymentProjection {
  if (events.length === 0) throw new Error('PROJECTION_INVARIANT_VIOLATION: empty event chain');
  const first = events[0];
  if (first === undefined || first.type !== 'requested') throw new Error('PROJECTION_INVARIANT_VIOLATION: first event must be requested');
  const requested = first.data as RequestedData;
  const kind: DeploymentKind = requested.kind;
  const deploymentId = requested.deploymentId;
  const request: DeploymentRecordProjection['request'] = {
    idempotencyKey: requested.idempotencyKey,
    target: cloneTarget(requested.target),
    environment: requested.environment,
    adapter: cloneTarget(requested.adapter),
    requestedBy: cloneTarget(requested.requestedBy),
    ...(requested.kind === 'cleanup'
      ? { cleanupOf: cloneTarget(requested.cleanupOf), cleanupPlanDigest: requested.cleanupPlanDigest }
      : {
          releaseId: requested.releaseId,
          releaseManifestDigest: requested.releaseManifestDigest,
          deploymentManifestDigest: requested.deploymentManifestDigest,
          ...(requested.kind === 'rollback' ? { rollbackOf: requested.rollbackOf } : {}),
        }),
    ...(requested.previousDeploymentOf === undefined ? {} : { previousDeploymentOf: requested.previousDeploymentOf }),
  };

  let status: DeploymentStatus = 'requested';
  let terminalSeq: number | null = null;
  let terminalEventDigest: DeploymentRecordProjection['terminalEventDigest'] = null;
  let terminalReason: string | null = null;
  let authorization: DeploymentRecordProjection['authorization'] = null;
  const endpoints: string[] = [];
  const evidenceRefs: string[] = [];
  const createdResourceIds: ResourceRef[] = [];
  const removedIds: string[] = [];
  const remainingIds: string[] = [];
  let lastSeq = first.seq;
  let updatedAt = first.at;

  let observedReality: ObservedReality = 'unknown';
  let discrepancy: Discrepancy = 'none';
  let latestEvaluation: { observedReality: ObservedReality; discrepancy: Discrepancy } | null = null;
  const lateEvidence: LateEvidenceProjection[] = [];
  const rejectedEvidence: RejectedEvidenceProjection[] = [];
  let resolution: ReconciliationProjection['resolution'] = 'open';
  let decidedBy: ReconciliationProjection['decidedBy'] = null;
  const followUp: FollowUp[] = [];
  let inDoubt: InDoubtInfo | null = null;

  const setTerminal = (next: TerminalStatus, event: DeploymentEvent, reason: string | null): void => {
    status = next;
    terminalSeq = event.seq;
    terminalEventDigest = event.eventDigest;
    terminalReason = reason;
  };

  const isTerminalNow = (): boolean => terminalizable(status);

  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];
    if (event === undefined) continue;
    if (index > 0 && isTerminalNow() && !POST_TERMINAL_EVENTS.has(event.type)) {
      throw new Error(`PROJECTION_INVARIANT_VIOLATION: event ${event.type} at seq=${event.seq} is not allowed after terminal state.`);
    }
    lastSeq = event.seq;
    updatedAt = event.at;
    if (index === 0) continue;

    switch (event.type) {
      case 'requested':
        throw new Error('PROJECTION_INVARIANT_VIOLATION: duplicate requested event.');
      case 'validation-failed': {
        const data = event.data as DeploymentEventDataMap['validation-failed'];
        // T2 / T6: validation failures before any host call end `rejected` (requested or authorized);
        // T7 / execution failures after `started`/`cancelling` end `failed`.
        if (status === 'requested' || status === 'authorized') setTerminal('rejected', event, data.code);
        else if (status === 'started' || status === 'cancelling') setTerminal('failed', event, data.code);
        break;
      }
      case 'authorization-bound': {
        if (status === 'requested') {
          const data = event.data as DeploymentEventDataMap['authorization-bound'];
          authorization = {
            authorizationId: data.authorizationId,
            bindingDigest: data.bindingDigest,
            stepPlanDigest: data.stepPlanDigest,
            ...(data.cleanupPlanDigest === undefined ? {} : { cleanupPlanDigest: data.cleanupPlanDigest }),
          };
          status = 'authorized';
        }
        break;
      }
      case 'authorization-invalid': {
        const data = event.data as DeploymentEventDataMap['authorization-invalid'];
        const reasonCode = data.reason === 'expired' ? 'AUTH_EXPIRED'
          : data.reason === 'revoked' ? 'AUTH_REVOKED'
            : data.reason === 'scope-mismatch' ? 'AUTH_SCOPE_MISMATCH'
              : 'AUTH_BINDING_MISMATCH';
        if (status === 'requested' || status === 'authorized') {
          if (data.reason === 'expired') setTerminal('expired', event, 'AUTH_EXPIRED');
          else setTerminal('rejected', event, reasonCode);
        } else if (status === 'started' || status === 'cancelling') {
          setTerminal('failed', event, reasonCode);
        }
        break;
      }
      case 'started': {
        if (status === 'authorized') status = 'started';
        break;
      }
      case 'host-accepted': {
        const data = event.data as DeploymentEventDataMap['host-accepted'];
        uniqueResources(createdResourceIds, data.createdResourceIds);
        break;
      }
      case 'cancel-requested': {
        if (status === 'authorized') setTerminal('cancelled', event, 'cancelled-before-start');
        else if (status === 'started') status = 'cancelling';
        break;
      }
      case 'cancelled': {
        if (status === 'cancelling') setTerminal('cancelled', event, (event.data as DeploymentEventDataMap['cancelled']).reason);
        break;
      }
      case 'cancel-failed': {
        if (status === 'cancelling') status = 'started';
        break;
      }
      case 'step-started':
      case 'step-succeeded':
      case 'step-failed':
        break;
      case 'remote-succeeded': {
        const data = event.data as DeploymentEventDataMap['remote-succeeded'];
        endpoints.splice(0, endpoints.length, ...data.endpoints);
        uniquePush(evidenceRefs, data.evidenceId);
        if (status === 'cancelling') setTerminal('succeeded', event, 'remote-succeeded-during-cancel');
        else if (status === 'started') setTerminal('succeeded', event, null);
        break;
      }
      case 'remote-failed': {
        const data = event.data as DeploymentEventDataMap['remote-failed'];
        uniqueResources(createdResourceIds, data.createdResourceIds);
        if (status === 'started' || status === 'cancelling') setTerminal('failed', event, data.code);
        break;
      }
      case 'in-doubt': {
        const data = event.data as DeploymentEventDataMap['in-doubt'];
        if (status === 'started' || status === 'cancelling') {
          status = 'in-doubt';
          inDoubt = {
            seq: event.seq,
            at: event.at,
            ...(data.timeoutMs === undefined ? {} : { timeoutMs: data.timeoutMs }),
          };
        }
        break;
      }
      case 'reconciled': {
        const data = event.data as DeploymentEventDataMap['reconciled'];
        if (data.evidenceId !== undefined) uniquePush(evidenceRefs, data.evidenceId);
        if (status === 'in-doubt') {
          if (data.observedOutcome === 'succeeded' || data.observedOutcome === 'cleaned') setTerminal('succeeded', event, null);
          else setTerminal('failed', event, 'reconciled-failed');
        }
        break;
      }
      case 'cleanup-succeeded': {
        const data = event.data as DeploymentEventDataMap['cleanup-succeeded'];
        removedIds.splice(0, removedIds.length, ...data.removedIds);
        if (status === 'started') setTerminal('succeeded', event, null);
        break;
      }
      case 'cleanup-failed': {
        const data = event.data as DeploymentEventDataMap['cleanup-failed'];
        remainingIds.splice(0, remainingIds.length, ...data.remainingIds);
        if (status === 'started') setTerminal('failed', event, 'cleanup-failed');
        break;
      }
      case 'late-evidence-arrived': {
        const data = event.data as DeploymentEventDataMap['late-evidence-arrived'];
        lateEvidence.push({
          seq: event.seq,
          evidenceId: data.evidenceId,
          source: data.source,
          observedOutcome: data.observedOutcome,
          observedAt: data.observedAt,
          verified: true,
        });
        break;
      }
      case 'reconciliation-evaluated': {
        const data = event.data as DeploymentEventDataMap['reconciliation-evaluated'];
        latestEvaluation = { observedReality: data.observedReality, discrepancy: data.discrepancy };
        if (status === 'in-doubt') {
          // Window-based terminalization: the event at/after window end closes the in-doubt attempt.
          if (data.observedReality === 'unknown') setTerminal('unknown-orphan', event, 'reconcile-no-data');
          else if (data.requiredAction === 'close') setTerminal('timed-out', event, 'reconcile-timeout');
        }
        break;
      }
      case 'reconciliation-decided': {
        const data = event.data as DeploymentEventDataMap['reconciliation-decided'];
        if (!isTerminalNow()) break;
        resolution = data.decision;
        decidedBy = {
          seq: event.seq,
          decision: data.decision,
          reason: data.reason,
          ...(data.approvedBy === undefined ? {} : { approvedBy: data.approvedBy }),
        };
        followUp.splice(0, followUp.length, ...(data.followUp ?? []).map((item) => ({ ...item })));
        if (data.followUpDeploymentId !== undefined && !followUp.some((item) => item.deploymentId === data.followUpDeploymentId)) {
          followUp.push({
            deploymentId: data.followUpDeploymentId,
            kind: options.followUpKinds?.[data.followUpDeploymentId] ?? 'cleanup',
          });
        }
        break;
      }
      case 'evidence-rejected': {
        const data = event.data as DeploymentEventDataMap['evidence-rejected'];
        rejectedEvidence.push({
          seq: event.seq,
          evidenceId: data.evidenceId,
          reason: data.reason,
          observedAt: event.at,
          ...(data.observedDigest === undefined ? {} : { observedDigest: data.observedDigest }),
        });
        break;
      }
      case 'anchor-recorded':
      case 'note':
        break;
      default:
        break;
    }
  }

  if (!isTerminalNow()) inDoubt = inDoubt; // retained for clarity; window guards are enforced by appendDeploymentEvent
  const derived = deriveFromLate(lateEvidence, status);
  if (lateEvidence.length > 0) {
    observedReality = derived.observedReality;
    discrepancy = derived.discrepancy;
  } else if (latestEvaluation !== null) {
    observedReality = latestEvaluation.observedReality;
    discrepancy = latestEvaluation.discrepancy;
  } else {
    observedReality = 'unknown';
    discrepancy = 'none';
  }

  let effectiveOutcome: EffectiveOutcome | null = null;
  if (terminalizable(status)) {
    if (resolution === 'adopted') {
      const latest = lateEvidence[lateEvidence.length - 1];
      if (latest?.observedOutcome === 'succeeded') effectiveOutcome = 'succeeded';
      else if (latest?.observedOutcome === 'failed') effectiveOutcome = 'failed';
      else effectiveOutcome = status;
    } else if (resolution === 'remediated') {
      const id = followUp[0]?.deploymentId;
      const external = id === undefined ? undefined : options.followUpOutcomes?.[id];
      effectiveOutcome = external ?? status;
    } else {
      effectiveOutcome = status;
    }
  }

  const record: DeploymentRecordProjection = {
    schema: 'kaiwu.deployment-record/1',
    deploymentId,
    kind,
    status,
    terminalSeq,
    terminalEventDigest,
    terminalReason,
    lastSeq,
    updatedAt,
    request,
    authorization,
    endpoints,
    evidenceRefs,
    createdResourceIds,
    removedIds,
    remainingIds,
  };
  const reconciliation: ReconciliationProjection = {
    schema: 'kaiwu.deployment-reconciliation/1',
    deploymentId,
    kind,
    attempt: { status, terminalSeq, terminalEventDigest },
    observedReality,
    discrepancy,
    lateEvidence,
    rejectedEvidence,
    resolution,
    effectiveOutcome,
    followUp,
    decidedBy,
    lastSeq,
    updatedAt,
  };
  return { record, reconciliation };
}

export type { ReconciliationDecision };
