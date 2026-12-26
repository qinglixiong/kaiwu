import type { Diagnostic, Result } from '../../shared/types/index.js';
import type { CapabilityContract } from '../types/index.js';
import { finiteStateModel } from './schema-types.ts';
import type { CapabilityState, CapabilityTransition } from './schema-types.ts';

export type ContractDiffClassification = 'patch' | 'minor' | 'major';

export type ContractDiffEntity =
  | 'operation'
  | 'event'
  | 'error'
  | 'effect'
  | 'port'
  | 'state'
  | 'transition'
  | 'invariant'
  | 'type'
  | 'conformance'
  | 'metadata'
  | 'portability'
  | 'concurrency'
  | 'contract';

export type ContractDiffChange = 'added' | 'removed' | 'modified';

export interface ContractDiffReason {
  readonly classification: ContractDiffClassification;
  readonly entity: ContractDiffEntity;
  readonly change: ContractDiffChange;
  readonly subject: string;
  readonly message: string;
}

export interface ContractDiffReport {
  readonly previousVersion: string;
  readonly nextVersion: string;
  readonly classification: ContractDiffClassification;
  /** Advisory only: the classification informs review, it never replaces architecture approval. */
  readonly advisory: true;
  readonly reasons: readonly ContractDiffReason[];
}

const RANK: Record<ContractDiffClassification, number> = { patch: 0, minor: 1, major: 2 };

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort((a, b) => compareText(a[0], b[0]))
      .map(([key, child]) => JSON.stringify(key) + ':' + canonical(child));
    return '{' + entries.join(',') + '}';
  }
  return JSON.stringify(value) ?? 'undefined';
}

function sameJson(a: unknown, b: unknown): boolean {
  return canonical(a) === canonical(b);
}

class Reasons {
  readonly items: ContractDiffReason[] = [];

  add(
    classification: ContractDiffClassification,
    entity: ContractDiffEntity,
    change: ContractDiffChange,
    subject: string,
    message: string,
  ): void {
    this.items.push({ classification, entity, change, subject, message });
  }

  get classification(): ContractDiffClassification {
    let result: ContractDiffClassification = 'patch';
    for (const item of this.items) {
      if (RANK[item.classification] > RANK[result]) result = item.classification;
    }
    return result;
  }
}

function keyed<T>(items: readonly T[], key: (item: T) => string): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) map.set(key(item), item);
  return map;
}

function diffKeyed<T>(
  reasons: Reasons,
  previous: readonly T[],
  next: readonly T[],
  key: (item: T) => string,
  entity: ContractDiffEntity,
  removedClassification: ContractDiffClassification,
  addedClassification: ContractDiffClassification,
  label: string,
): void {
  const before = keyed(previous, key);
  const after = keyed(next, key);
  for (const id of [...before.keys()].sort(compareText)) {
    if (!after.has(id)) reasons.add(removedClassification, entity, 'removed', id, `${label} ${id} 被删除或重命名。`);
  }
  for (const id of [...after.keys()].sort(compareText)) {
    if (!before.has(id)) reasons.add(addedClassification, entity, 'added', id, `${label} ${id} 为新增。`);
  }
}

/**
 * Classify the behavioural difference between two versions of the same Capability Contract.
 * The result is an advisory SemVer suggestion for reviewers, never an architecture approval.
 */
export function classifyContractDiff(
  previous: CapabilityContract,
  next: CapabilityContract,
): Result<ContractDiffReport> {
  if (previous.capabilityId !== next.capabilityId) {
    const diagnostic: Diagnostic = {
      code: 'DIFF_CAPABILITY_MISMATCH',
      severity: 'error',
      message: `只能比较同一 capabilityId 的契约：${previous.capabilityId} ≠ ${next.capabilityId}。`,
    };
    return { ok: false, diagnostics: [diagnostic] };
  }

  const reasons = new Reasons();

  diffKeyed(reasons, previous.operations, next.operations, (item) => item.id, 'operation', 'major', 'minor', 'operation');
  diffKeyed(reasons, previous.events, next.events, (item) => item.id, 'event', 'major', 'minor', 'event');
  diffKeyed(reasons, previous.errors, next.errors, (item) => item.code, 'error', 'major', 'minor', 'error');
  diffKeyed(reasons, previous.effects, next.effects, (item) => item.id, 'effect', 'major', 'minor', 'effect');
  diffKeyed(reasons, previous.ports, next.ports, (item) => item.id, 'port', 'major', 'minor', 'port');
  diffKeyed(reasons, previous.types, next.types, (item) => item.name, 'type', 'major', 'minor', 'type');
  diffKeyed(reasons, previous.invariants, next.invariants, (item) => item.id, 'invariant', 'major', 'minor', 'invariant');

  const previousStates: readonly CapabilityState[] = finiteStateModel(previous.stateModel)?.states ?? [];
  const nextStates: readonly CapabilityState[] = finiteStateModel(next.stateModel)?.states ?? [];
  diffKeyed(reasons, previousStates, nextStates, (item) => item.id, 'state', 'major', 'minor', 'state');

  const previousTransitions: readonly CapabilityTransition[] = finiteStateModel(previous.stateModel)?.transitions ?? [];
  const nextTransitions: readonly CapabilityTransition[] = finiteStateModel(next.stateModel)?.transitions ?? [];
  diffKeyed(reasons, previousTransitions, nextTransitions, (item) => item.id, 'transition', 'major', 'minor', 'transition');

  diffKeyed(reasons, previous.conformance, next.conformance, (item) => item.suiteId, 'conformance', 'major', 'minor', 'conformance suite');

  const operationsBefore = keyed(previous.operations, (item) => item.id);
  for (const operation of next.operations) {
    const before = operationsBefore.get(operation.id);
    if (before === undefined) continue;
    const behaviour = [
      ['mode', before.mode, operation.mode],
      ['inputSchemaRef', before.inputSchemaRef, operation.inputSchemaRef],
      ['outputSchemaRef', before.outputSchemaRef, operation.outputSchemaRef],
      ['finalOutputSchemaRef', before.finalOutputSchemaRef, operation.finalOutputSchemaRef],
      ['idempotency', before.idempotency, operation.idempotency],
      ['ordering', before.ordering, operation.ordering],
      ['cancellation', before.cancellation, operation.cancellation],
      ['timeout', before.timeout, operation.timeout],
    ] as const;
    for (const [field, prev, nextValue] of behaviour) {
      if (!sameJson(prev, nextValue)) {
        reasons.add('major', 'operation', 'modified', operation.id, `operation ${operation.id} 的 ${field} 发生变化。`);
      }
    }
    if (sameJson(before.errors, operation.errors) === false) {
      const removed = before.errors.filter((code) => !operation.errors.includes(code));
      reasons.add(
        removed.length > 0 ? 'major' : 'minor',
        'operation',
        'modified',
        operation.id,
        removed.length > 0
          ? `operation ${operation.id} 移除了错误码：${removed.sort(compareText).join(', ')}。`
          : `operation ${operation.id} 增加了错误码。`,
      );
    }
    if (!sameJson(before.effects, operation.effects)) {
      const removed = before.effects.filter((id) => !operation.effects.includes(id));
      reasons.add(
        removed.length > 0 ? 'major' : 'minor',
        'operation',
        'modified',
        operation.id,
        removed.length > 0
          ? `operation ${operation.id} 移除了副作用：${removed.sort(compareText).join(', ')}。`
          : `operation ${operation.id} 增加了副作用。`,
      );
    }
    if (!sameJson(before.preconditions, operation.preconditions) || !sameJson(before.postconditions, operation.postconditions)) {
      reasons.add('major', 'operation', 'modified', operation.id, `operation ${operation.id} 的前后置条件发生变化。`);
    }
  }

  const eventsBefore = keyed(previous.events, (item) => item.id);
  for (const event of next.events) {
    const before = eventsBefore.get(event.id);
    if (before === undefined) continue;
    const behaviour = [
      ['payloadSchemaRef', before.payloadSchemaRef, event.payloadSchemaRef],
      ['delivery', before.delivery, event.delivery],
      ['ordering', before.ordering, event.ordering],
      ['occurredAt', before.occurredAt, event.occurredAt],
      ['correlationRequired', before.correlationRequired, event.correlationRequired],
      ['causationRequired', before.causationRequired, event.causationRequired],
      ['replay', before.replay, event.replay],
      ['classification', before.classification, event.classification],
    ] as const;
    for (const [field, prev, nextValue] of behaviour) {
      if (prev !== nextValue) {
        reasons.add('major', 'event', 'modified', event.id, `event ${event.id} 的 ${field} 发生变化。`);
      }
    }
    if (!sameJson(before.producerOperationIds, event.producerOperationIds)) {
      reasons.add('minor', 'event', 'modified', event.id, `event ${event.id} 的生产者 operation 集合发生变化。`);
    }
  }

  const errorsBefore = keyed(previous.errors, (item) => item.code);
  for (const error of next.errors) {
    const before = errorsBefore.get(error.code);
    if (before === undefined) continue;
    for (const field of ['category', 'retryable', 'retryAfter', 'stateChanged', 'detailsSchemaRef'] as const) {
      if (!sameJson(before[field], error[field])) {
        reasons.add('major', 'error', 'modified', error.code, `error ${error.code} 的 ${field} 发生变化。`);
      }
    }
  }

  const effectsBefore = keyed(previous.effects, (item) => item.id);
  for (const effect of next.effects) {
    const before = effectsBefore.get(effect.id);
    if (before === undefined) continue;
    for (const field of ['kind', 'access', 'scope', 'dataClassification', 'authorization', 'reversible'] as const) {
      if (before[field] !== effect[field]) {
        reasons.add('major', 'effect', 'modified', effect.id, `effect ${effect.id} 的 ${field} 发生变化。`);
      }
    }
  }

  const portsBefore = keyed(previous.ports, (item) => item.id);
  for (const port of next.ports) {
    const before = portsBefore.get(port.id);
    if (before === undefined) {
      if (port.required) {
        reasons.add('major', 'port', 'modified', port.id, `新增必需 port ${port.id}，所有实现都必须补齐。`);
      }
      continue;
    }
    if (port.interfaceSchemaRef !== before.interfaceSchemaRef) {
      reasons.add('major', 'port', 'modified', port.id, `port ${port.id} 的 interfaceSchemaRef 发生变化。`);
    }
    if (!port.required && before.required) {
      reasons.add('minor', 'port', 'modified', port.id, `port ${port.id} 由必需降为可选。`);
    }
    if (port.required && !before.required) {
      reasons.add('major', 'port', 'modified', port.id, `port ${port.id} 由可选升为必需。`);
    }
    if (!sameJson(before.guarantees, port.guarantees) || !sameJson(before.failureModes, port.failureModes)) {
      reasons.add('major', 'port', 'modified', port.id, `port ${port.id} 的 guarantees/failureModes 发生变化。`);
    }
  }

  const typesBefore = keyed(previous.types, (item) => item.name);
  for (const type of next.types) {
    const before = typesBefore.get(type.name);
    if (before === undefined) continue;
    if (type.schemaRef !== before.schemaRef) {
      reasons.add('major', 'type', 'modified', type.name, `type ${type.name} 的 schemaRef 发生变化。`);
    }
    if (type.classification !== before.classification) {
      reasons.add('major', 'type', 'modified', type.name, `type ${type.name} 的 classification 发生变化。`);
    }
    if (type.description !== before.description) {
      reasons.add('patch', 'type', 'modified', type.name, `type ${type.name} 的描述更新。`);
    }
  }

  const invariantsBefore = keyed(previous.invariants, (item) => item.id);
  for (const invariant of next.invariants) {
    const before = invariantsBefore.get(invariant.id);
    if (before === undefined) continue;
    if (invariant.statement !== before.statement || invariant.scope !== before.scope) {
      reasons.add('major', 'invariant', 'modified', invariant.id, `invariant ${invariant.id} 的语句或范围发生变化。`);
    }
  }

  const transitionsBefore = keyed(previousTransitions, (item) => item.id);
  for (const transition of nextTransitions) {
    const before = transitionsBefore.get(transition.id);
    if (before === undefined) continue;
    if (!sameJson(before, transition)) {
      reasons.add('major', 'transition', 'modified', transition.id, `transition ${transition.id} 的状态转换语义发生变化。`);
    }
  }

  if (previous.stateModel.kind !== next.stateModel.kind) {
    reasons.add('major', 'state', 'modified', 'stateModel', `状态机种类由 ${previous.stateModel.kind} 变为 ${next.stateModel.kind}。`);
  } else if (previous.stateModel.kind === 'finite-state' && next.stateModel.kind === 'finite-state') {
    if (previous.stateModel.initial !== next.stateModel.initial) {
      reasons.add('major', 'state', 'modified', 'initial', `initial 状态由 ${previous.stateModel.initial} 变为 ${next.stateModel.initial}。`);
    }
    if (previous.stateModel.invalidTransition !== next.stateModel.invalidTransition) {
      reasons.add('major', 'state', 'modified', 'invalidTransition', 'invalidTransition 语义发生变化。');
    }
  }

  if (previous.portability.level !== next.portability.level) {
    reasons.add('major', 'portability', 'modified', 'level', `portability.level 由 ${previous.portability.level} 变为 ${next.portability.level}。`);
  }
  if (previous.portability.deterministic !== next.portability.deterministic) {
    reasons.add('major', 'portability', 'modified', 'deterministic', 'portability.deterministic 声明发生变化。');
  }
  if (!sameJson(previous.portability.constraints, next.portability.constraints)) {
    const removed = previous.portability.constraints.filter((item) => !next.portability.constraints.includes(item));
    reasons.add(removed.length > 0 ? 'minor' : 'major', 'portability', 'modified', 'constraints', 'portability.constraints 集合发生变化。');
  }

  if (!sameJson(previous.concurrency, next.concurrency)) {
    reasons.add('major', 'concurrency', 'modified', 'concurrency', '并发/隔离语义发生变化。');
  }

  const conformanceBefore = keyed(previous.conformance, (item) => item.suiteId);
  for (const suite of next.conformance) {
    const before = conformanceBefore.get(suite.suiteId);
    if (before !== undefined && before.contentDigest !== suite.contentDigest) {
      reasons.add('patch', 'conformance', 'modified', suite.suiteId, `suite ${suite.suiteId} 的 contentDigest 更新。`);
    }
  }

  if (!sameJson(previous.metadata, next.metadata)) {
    reasons.add('patch', 'metadata', 'modified', 'metadata', 'metadata 描述性内容更新。');
  }

  const sortedReasons = [...reasons.items].sort((a, b) =>
    RANK[b.classification] - RANK[a.classification]
    || compareText(a.entity, b.entity)
    || compareText(a.subject, b.subject)
    || compareText(a.message, b.message));

  return {
    ok: true,
    value: {
      previousVersion: previous.contractVersion,
      nextVersion: next.contractVersion,
      classification: reasons.classification,
      advisory: true,
      reasons: sortedReasons,
    },
    diagnostics: [],
  };
}
