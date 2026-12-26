import type { CapabilityContract, ConformanceSuite } from '../types/index.js';

/**
 * Schema-derived aliases used by the runtime semantic layer.
 *
 * Every alias is derived from the normative generated types, so `schemas/*.schema.json` stays the only
 * hand-authored source of truth. `platform/tools/generate-contract-types.ts` absolutizes resource-local
 * `$ref`s before type projection, which is why nested entities such as state and transition project as
 * real structures rather than collapsing to `never`.
 */
export type CapabilityType = CapabilityContract['types'][number];
export type CapabilityOperation = CapabilityContract['operations'][number];
export type CapabilityEvent = CapabilityContract['events'][number];
export type CapabilityError = CapabilityContract['errors'][number];
export type CapabilityEffect = CapabilityContract['effects'][number];
export type CapabilityPort = CapabilityContract['ports'][number];
export type CapabilityInvariant = CapabilityContract['invariants'][number];
export type ConformanceCase = ConformanceSuite['cases'][number];

/** Discriminated finite-state branch of `CapabilityContract['stateModel']`. */
export type FiniteStateModel = Extract<CapabilityContract['stateModel'], { kind: 'finite-state' }>;
export type CapabilityState = FiniteStateModel['states'][number];
export type CapabilityTransition = FiniteStateModel['transitions'][number];

/** Narrow a validated `stateModel` to its finite-state branch, or `undefined` when `kind` is `none`. */
export function finiteStateModel(stateModel: CapabilityContract['stateModel']): FiniteStateModel | undefined {
  return stateModel.kind === 'finite-state' ? stateModel : undefined;
}
