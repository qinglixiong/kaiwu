/** Pure multi-implementation catalog & target-config resolver. Never silently falls back from reserved. */
import type { ModelRealizationEntry, RealizationsDocument, TargetConfig } from '../types/index.ts';
import { validateRealizationsDocument, validateTargetConfig } from './validate.ts';
import type { ValidationResult } from './validate.ts';

export const TARGET_CONFIG_DIMENSIONS = [
  'framework',
  'renderMode',
  'storage',
  'deployTarget',
  'host',
  'client',
  'shellAdapter',
  'buildPreset',
] as const;

export type TargetConfigDimension = (typeof TARGET_CONFIG_DIMENSIONS)[number];

export interface RealizationCatalogResult {
  readonly ok: boolean;
  readonly entries: readonly ModelRealizationEntry[];
  readonly errors: readonly string[];
}

/** Build a deterministic catalog sorted by (slot, id). Duplicate (slot, id) pairs are rejected. */
export function buildRealizationCatalog(documents: readonly unknown[]): RealizationCatalogResult {
  const errors: string[] = [];
  const all: ModelRealizationEntry[] = [];
  documents.forEach((doc, idx) => {
    const parsed = validateRealizationsDocument(doc);
    if (!parsed.ok) {
      for (const err of parsed.errors) errors.push(`document[${idx}]: ${err}`);
      return;
    }
    for (const entry of parsed.value.realizations) {
      all.push(entry);
    }
  });

  const sorted = [...all].sort((a, b) => (a.slot !== b.slot ? a.slot.localeCompare(b.slot) : a.id.localeCompare(b.id)));
  const seen = new Set<string>();
  for (const entry of sorted) {
    const key = `${entry.slot}::${entry.id}`;
    if (seen.has(key)) errors.push(`duplicate realization identity in slot "${entry.slot}": "${entry.id}"`);
    seen.add(key);
  }
  return { ok: errors.length === 0, entries: sorted, errors };
}

export interface TargetResolutionIssue {
  readonly code: 'TARGET_CONFIG_INVALID' | 'REALIZATION_UNKNOWN' | 'REALIZATION_RESERVED';
  readonly dimension?: string;
  readonly requested?: string;
  readonly message: string;
}

export type TargetResolution =
  | {
      readonly ok: true;
      readonly config: TargetConfig;
      readonly selected: Readonly<Record<string, ModelRealizationEntry>>;
    }
  | {
      readonly ok: false;
      readonly config?: TargetConfig;
      readonly selected: Readonly<Record<string, ModelRealizationEntry>>;
      readonly issues: readonly TargetResolutionIssue[];
    };

export interface TargetResolutionOptions {
  /** Optional cross-dimension compatibility rule (e.g. APP_SHAPES matrix supplied by caller). */
  readonly checkCombination?: (selected: Readonly<Record<string, ModelRealizationEntry>>, config: TargetConfig) => string | null;
}

/** Resolve target config against catalog. Reserved selection always fails explicitly; never falls back. */
export function resolveTargetConfig(
  configInput: unknown,
  catalog: readonly ModelRealizationEntry[],
  options: TargetResolutionOptions = {},
): TargetResolution {
  const parsed = validateTargetConfig(configInput);
  if (!parsed.ok) {
    return {
      ok: false,
      selected: {},
      issues: parsed.errors.map((message) => ({ code: 'TARGET_CONFIG_INVALID', message })),
    };
  }
  const config = parsed.value;
  const selected: Record<string, ModelRealizationEntry> = {};
  const issues: TargetResolutionIssue[] = [];

  for (const dim of TARGET_CONFIG_DIMENSIONS) {
    const wanted = config[dim];
    if (wanted === undefined) continue;
    const matches = catalog.filter((entry) => entry.slot === dim && entry.id === wanted);
    const first = matches[0];
    if (!first) {
      issues.push({
        code: 'REALIZATION_UNKNOWN',
        dimension: dim,
        requested: wanted,
        message: `No realization registered for dimension "${dim}" with id "${wanted}".`,
      });
      continue;
    }
    if (first.status === 'reserved') {
      issues.push({
        code: 'REALIZATION_RESERVED',
        dimension: dim,
        requested: wanted,
        message: `Realization "${dim}:${wanted}" is reserved (structure slot pre-allocated, implementation not available yet). Refusing to fall back silently.`,
      });
      continue;
    }
    selected[dim] = first;
  }

  if (issues.length === 0 && options.checkCombination) {
    const problem = options.checkCombination(selected, config);
    if (problem) {
      issues.push({ code: 'TARGET_CONFIG_INVALID', message: `Unsupported target combination: ${problem}` });
    }
  }

  if (issues.length > 0) {
    return { ok: false, config, selected, issues };
  }
  return { ok: true, config, selected };
}

/** Convenience guard for product-build steps that must not proceed without a resolved configuration. */
export function assertTargetResolved(resolution: TargetResolution): asserts resolution is Extract<TargetResolution, { ok: true }> {
  if (!resolution.ok) {
    throw new Error(
      'Target configuration resolution failed: ' +
        resolution.issues.map((i) => `[${i.code}] ${i.message}`).join('; '),
    );
  }
}
