import type { Diagnostic, Result } from '../../shared/types/index.js';
import type { CapabilityContract } from '../types/index.js';
import { finiteStateModel } from './schema-types.ts';
import type {
  CapabilityEffect,
  CapabilityError,
  CapabilityEvent,
  CapabilityInvariant,
  CapabilityOperation,
  CapabilityPort,
  CapabilityState,
  CapabilityTransition,
  CapabilityType,
} from './schema-types.ts';

/** Stable identifier index of one Capability Contract, sorted for deterministic consumption. */
export interface CapabilityContractIndex {
  readonly capabilityId: string;
  readonly contractVersion: string;
  readonly types: readonly string[];
  readonly operations: readonly string[];
  readonly events: readonly string[];
  readonly errors: readonly string[];
  readonly effects: readonly string[];
  readonly ports: readonly string[];
  readonly states: readonly string[];
  readonly transitions: readonly string[];
  readonly invariants: readonly string[];
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sortDiagnostics(diagnostics: Diagnostic[]): Diagnostic[] {
  return diagnostics.sort((a, b) =>
    compareText(a.pointer ?? '', b.pointer ?? '')
    || compareText(a.code, b.code)
    || compareText(a.message, b.message));
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

class Diagnostics {
  readonly items: Diagnostic[] = [];

  add(code: string, severity: 'error' | 'warning', pointer: string, message: string, subjectRef?: string): void {
    this.items.push({
      code,
      severity,
      pointer,
      message,
      ...(subjectRef === undefined ? {} : { subjectRef }),
    });
  }

  get hasError(): boolean {
    return this.items.some((item) => item.severity === 'error');
  }
}

function isLocalSchemaRef(reference: string): boolean {
  return reference.startsWith('#/');
}

function indexIds(
  values: readonly { readonly [key: string]: unknown }[],
  idKey: string,
  pointerBase: string,
  code: string,
  diagnostics: Diagnostics,
  idLabel: string,
): Set<string> {
  const seen = new Set<string>();
  values.forEach((value, index) => {
    const id = value[idKey];
    if (typeof id !== 'string') return;
    if (seen.has(id)) {
      diagnostics.add(code, 'error', `${pointerBase}/${index}/${idKey}`, `重复的${idLabel}：${id}`, id);
      return;
    }
    seen.add(id);
  });
  return seen;
}

function requireRefs(
  references: readonly string[],
  known: ReadonlySet<string>,
  pointerBase: string,
  code: string,
  label: string,
  diagnostics: Diagnostics,
): void {
  references.forEach((reference, index) => {
    if (!known.has(reference)) {
      diagnostics.add(code, 'error', `${pointerBase}/${index}`, `引用了未定义的${label}：${reference}`, reference);
    }
  });
}

function requireSchemaRef(reference: string, pointer: string, diagnostics: Diagnostics): void {
  if (!isLocalSchemaRef(reference)) {
    diagnostics.add(
      'NON_LOCAL_SCHEMA_REF',
      'error',
      pointer,
      `schemaRef 必须是包内 JSON Pointer（#/...）；禁止 http(s) 等外部动态引用：${reference}`,
      reference,
    );
  }
}

/**
 * Analyze an already validated Capability Contract without IO: identifier uniqueness, cross-reference
 * integrity, finite-state reachability, retry/idempotency consistency and portability determinism.
 * Every recoverable problem is collected instead of stopping at the first one.
 */
export function analyzeCapabilityContract(contract: CapabilityContract): Result<CapabilityContractIndex> {
  const diagnostics = new Diagnostics();

  const types = indexIds(contract.types, 'name', '/types', 'DUPLICATE_CONTRACT_ID', diagnostics, '类型名');
  const operations = indexIds(contract.operations, 'id', '/operations', 'DUPLICATE_CONTRACT_ID', diagnostics, 'operation.id');
  const events = indexIds(contract.events, 'id', '/events', 'DUPLICATE_CONTRACT_ID', diagnostics, 'event.id');
  const errors = indexIds(contract.errors, 'code', '/errors', 'DUPLICATE_CONTRACT_ID', diagnostics, 'error.code');
  const effects = indexIds(contract.effects, 'id', '/effects', 'DUPLICATE_CONTRACT_ID', diagnostics, 'effect.id');
  const ports = indexIds(contract.ports, 'id', '/ports', 'DUPLICATE_CONTRACT_ID', diagnostics, 'port.id');
  const invariants = indexIds(contract.invariants, 'id', '/invariants', 'DUPLICATE_CONTRACT_ID', diagnostics, 'invariant.id');

  const states = new Set<string>();
  const transitions = new Set<string>();
  const finiteState = finiteStateModel(contract.stateModel);
  if (finiteState !== undefined) {
    finiteState.states.forEach((state: CapabilityState, index: number) => {
      if (states.has(state.id)) {
        diagnostics.add('DUPLICATE_CONTRACT_ID', 'error', `/stateModel/states/${index}/id`, `重复的 state.id：${state.id}`, state.id);
        return;
      }
      states.add(state.id);
    });
    finiteState.transitions.forEach((transition: CapabilityTransition, index: number) => {
      if (transitions.has(transition.id)) {
        diagnostics.add('DUPLICATE_CONTRACT_ID', 'error', `/stateModel/transitions/${index}/id`, `重复的 transition.id：${transition.id}`, transition.id);
        return;
      }
      transitions.add(transition.id);
    });
  }

  contract.types.forEach((item: CapabilityType, index: number) => requireSchemaRef(item.schemaRef, `/types/${index}/schemaRef`, diagnostics));

  contract.operations.forEach((operation: CapabilityOperation, index: number) => {
    requireSchemaRef(operation.inputSchemaRef, `/operations/${index}/inputSchemaRef`, diagnostics);
    requireSchemaRef(operation.outputSchemaRef, `/operations/${index}/outputSchemaRef`, diagnostics);
    if (operation.finalOutputSchemaRef !== undefined) {
      requireSchemaRef(operation.finalOutputSchemaRef, `/operations/${index}/finalOutputSchemaRef`, diagnostics);
    }
    requireRefs(operation.errors, errors, `/operations/${index}/errors`, 'UNKNOWN_ERROR_REF', 'error.code', diagnostics);
    requireRefs(operation.effects, effects, `/operations/${index}/effects`, 'UNKNOWN_EFFECT_REF', 'effect.id', diagnostics);
  });

  contract.events.forEach((event: CapabilityEvent, index: number) => {
    requireSchemaRef(event.payloadSchemaRef, `/events/${index}/payloadSchemaRef`, diagnostics);
    requireRefs(event.producerOperationIds, operations, `/events/${index}/producerOperationIds`, 'UNKNOWN_OPERATION_REF', 'operation.id', diagnostics);
  });

  contract.errors.forEach((error: CapabilityError, index: number) => {
    if (error.detailsSchemaRef !== undefined) {
      requireSchemaRef(error.detailsSchemaRef, `/errors/${index}/detailsSchemaRef`, diagnostics);
    }
    if (error.retryable && error.stateChanged !== 'never') {
      diagnostics.add(
        'RETRYABLE_STATE_CHANGING_ERROR',
        'warning',
        `/errors/${index}/retryable`,
        `错误 ${error.code} 声明可重试且可能改变状态（stateChanged=${error.stateChanged}）；调用方必须按非幂等重试处理。`,
        error.code,
      );
    }
  });

  contract.ports.forEach((port: CapabilityPort, index: number) => {
    requireSchemaRef(port.interfaceSchemaRef, `/ports/${index}/interfaceSchemaRef`, diagnostics);
  });

  if (finiteState !== undefined) {
    const model = finiteState;
    if (!states.has(model.initial)) {
      diagnostics.add('UNKNOWN_STATE_REF', 'error', '/stateModel/initial', `initial 状态未在 states 中声明：${model.initial}`, model.initial);
    }
    const reachable = new Set<string>();
    if (states.has(model.initial)) {
      reachable.add(model.initial);
      const outgoing = new Map<string, string[]>();
      for (const transition of model.transitions) {
        const list = outgoing.get(transition.from) ?? [];
        list.push(transition.to);
        outgoing.set(transition.from, list);
      }
      const queue = [model.initial];
      while (queue.length > 0) {
        const current = queue.shift() as string;
        for (const next of outgoing.get(current) ?? []) {
          if (states.has(next) && !reachable.has(next)) {
            reachable.add(next);
            queue.push(next);
          }
        }
      }
    }
    model.states.forEach((state: CapabilityState, index: number) => {
      if (reachable.size > 0 && !reachable.has(state.id)) {
        diagnostics.add('UNREACHABLE_STATE', 'warning', `/stateModel/states/${index}`, `状态 ${state.id} 从 initial 不可达。`, state.id);
      }
    });
    model.transitions.forEach((transition: CapabilityTransition, index: number) => {
      requireRefs([transition.from], states, `/stateModel/transitions/${index}/from`, 'UNKNOWN_STATE_REF', 'state.id', diagnostics);
      requireRefs([transition.to], states, `/stateModel/transitions/${index}/to`, 'UNKNOWN_STATE_REF', 'state.id', diagnostics);
      requireRefs(transition.emittedEvents, events, `/stateModel/transitions/${index}/emittedEvents`, 'UNKNOWN_EVENT_REF', 'event.id', diagnostics);
      requireRefs(transition.effects, effects, `/stateModel/transitions/${index}/effects`, 'UNKNOWN_EFFECT_REF', 'effect.id', diagnostics);
      if (transition.trigger.kind === 'operation') {
        requireRefs([transition.trigger.id], operations, `/stateModel/transitions/${index}/trigger/id`, 'UNKNOWN_OPERATION_REF', 'operation.id', diagnostics);
      } else if (transition.trigger.kind === 'event') {
        requireRefs([transition.trigger.id], events, `/stateModel/transitions/${index}/trigger/id`, 'UNKNOWN_EVENT_REF', 'event.id', diagnostics);
      }
    });
  }

  contract.invariants.forEach((invariant: CapabilityInvariant, index: number) => {
    requireRefs(invariant.operationIds, operations, `/invariants/${index}/operationIds`, 'UNKNOWN_OPERATION_REF', 'operation.id', diagnostics);
    requireRefs(invariant.stateIds, states, `/invariants/${index}/stateIds`, 'UNKNOWN_STATE_REF', 'state.id', diagnostics);
    requireRefs(invariant.eventIds, events, `/invariants/${index}/eventIds`, 'UNKNOWN_EVENT_REF', 'event.id', diagnostics);
    const missing = (invariant.scope === 'operation' && invariant.operationIds.length === 0)
      || (invariant.scope === 'state' && invariant.stateIds.length === 0)
      || (invariant.scope === 'event' && invariant.eventIds.length === 0);
    if (missing) {
      diagnostics.add(
        'INVARIANT_SCOPE_WITHOUT_TARGET',
        'error',
        `/invariants/${index}/scope`,
        `不变式 ${invariant.id} 的 scope=${invariant.scope} 但未声明对应范围目标。`,
        invariant.id,
      );
    }
  });

  contract.operations.forEach((operation: CapabilityOperation, index: number) => {
    if (operation.idempotency.mode !== 'none' || operation.effects.length === 0) return;
    const retryable = operation.errors.some((code: string) => {
      const error = contract.errors.find((item: CapabilityError) => item.code === code);
      return error !== undefined && error.retryable === true;
    });
    if (retryable) {
      diagnostics.add(
        'RETRYABLE_NON_IDEMPOTENT_EFFECT',
        'warning',
        `/operations/${index}/errors`,
        `operation ${operation.id} 声明非幂等（idempotency.mode=none）且带副作用，同时允许可重试错误；重试可能重复副作用。`,
        operation.id,
      );
    }
  });

  if (contract.portability.level === 'portable' && contract.portability.deterministic) {
    const nonDeterministic = contract.effects.filter((effect: CapabilityEffect) => effect.kind === 'clock' || effect.kind === 'random');
    if (nonDeterministic.length > 0) {
      diagnostics.add(
        'PORTABILITY_DETERMINISM_CONFLICT',
        'error',
        '/portability/deterministic',
        `portability.level=portable 且声明 deterministic=true，但契约声明了非确定性副作用：${nonDeterministic.map((effect: CapabilityEffect) => effect.id).sort(compareText).join(', ')}。`,
      );
    }
  }

  const sorted = sortDiagnostics(diagnostics.items);
  if (sorted.some((item) => item.severity === 'error')) {
    return { ok: false, diagnostics: sorted };
  }

  return {
    ok: true,
    value: deepFreeze({
      capabilityId: contract.capabilityId,
      contractVersion: contract.contractVersion,
      types: [...types].sort(compareText),
      operations: [...operations].sort(compareText),
      events: [...events].sort(compareText),
      errors: [...errors].sort(compareText),
      effects: [...effects].sort(compareText),
      ports: [...ports].sort(compareText),
      states: [...states].sort(compareText),
      transitions: [...transitions].sort(compareText),
      invariants: [...invariants].sort(compareText),
    } satisfies CapabilityContractIndex),
    diagnostics: sorted,
  };
}
