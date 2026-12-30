/** 引擎层输出契约：合规差距（Conformance）与整改计划项（Plan），机器可读、直接可转成后续 Todo。 */
import type { ModelRef } from '../shared/index.ts';

export interface ConformanceIssue {
  readonly code: string;
  readonly severity: 'info' | 'warning' | 'action-required';
  readonly message: string;
  readonly ref: ModelRef;
  readonly relatedRefs: readonly ModelRef[];
}

export type PlanActionKind =
  | 'implement-realization'
  | 'define-operation-contract'
  | 'implement-operation-route'
  | 'resolve-known-gap';

export interface PlanItem {
  readonly id: string;
  readonly actionKind: PlanActionKind;
  readonly priority: 'P1' | 'P2';
  readonly targetRef: ModelRef;
  readonly relatedRefs: readonly ModelRef[];
  readonly title: string;
  readonly why: string;
}

export interface ConformanceSummary {
  readonly totalNodes: number;
  readonly specificationNodes: number;
  readonly realizationNodes: number;
  readonly availableRealizations: number;
  readonly reservedRealizations: number;
  readonly issueCount: number;
  readonly planItemCount: number;
}

export interface ConformanceReport {
  readonly summary: ConformanceSummary;
  readonly issues: readonly ConformanceIssue[];
  readonly plan: readonly PlanItem[];
}
