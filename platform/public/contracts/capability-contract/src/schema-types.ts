import type { CapabilityContract, ConformanceSuite } from '../types/index.js';

/**
 * Schema-derived aliases used by the runtime semantic layer.
 *
 * They intentionally point at the normative generated types instead of restating the JSON Schema
 * shapes here, so there is only one source of truth: `schemas/*.schema.json` → `types/schema-literals.generated.ts`.
 */
export type CapabilityType = CapabilityContract['types'][number];
export type CapabilityOperation = CapabilityContract['operations'][number];
export type CapabilityEvent = CapabilityContract['events'][number];
export type CapabilityError = CapabilityContract['errors'][number];
export type CapabilityEffect = CapabilityContract['effects'][number];
export type CapabilityPort = CapabilityContract['ports'][number];
export type CapabilityInvariant = CapabilityContract['invariants'][number];
export type ConformanceCase = ConformanceSuite['cases'][number];

/*
 * The two view types below are the only hand-written shapes in this layer.
 *
 * Why: `#/$defs/state` and `#/$defs/transition` live in `common.schema.json` and reference further
 * definitions through the resource-local `#/$defs/...` pointer. The current contract type generator
 * (`platform/tools/generate-contract-types.ts`) projects those two entities as `never`, so a derived
 * alias would carry no member information at all.
 *
 * They therefore mirror `capability-contract-common.schema.json#/$defs/state` and
 * `.../#/$defs/transition` field by field, are read-only, and are never used as an input contract:
 * every value reaching them has already passed Ajv validation against the normative schema.
 */
export interface CapabilityState {
  readonly id: string;
  readonly terminal: boolean;
}

export interface CapabilityTransition {
  readonly id: string;
  readonly from: string;
  readonly trigger: {
    readonly kind: 'operation' | 'event' | 'external';
    readonly id: string;
  };
  readonly guardCaseIds: readonly string[];
  readonly to: string;
  readonly emittedEvents: readonly string[];
  readonly effects: readonly string[];
}

/** Discriminated finite-state branch of `CapabilityContract['stateModel']`. */
export interface FiniteStateModel {
  readonly kind: 'finite-state';
  readonly initial: string;
  readonly states: readonly CapabilityState[];
  readonly transitions: readonly CapabilityTransition[];
  readonly invalidTransition: 'reject' | 'ignore' | 'return-current';
}

/** Narrow a validated `stateModel` to its finite-state branch, or `undefined` when `kind` is `none`. */
export function finiteStateModel(stateModel: CapabilityContract['stateModel']): FiniteStateModel | undefined {
  return stateModel.kind === 'finite-state' ? stateModel : undefined;
}
