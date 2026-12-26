/**
 * Unified resolution limits for Project Model resolvers (Step 2C Locations and Step 2D Workspace).
 * Step 2C consumes the Location limits and Step 2D the Workspace limits. A caller can pass this
 * same superset object to both resolvers while sharing one BudgetUsage instance.
 */
export interface ResolutionBudget {
  readonly maxFiles: number;
  readonly maxEntries: number;
  readonly maxDepth: number;
  readonly maxBytes: number;
  readonly maxMembers: number;
  readonly maxProjects: number;
  readonly maxPathEntries: number;
  readonly maxManifestBytes: number;
}

export type LocationResolutionBudget = Pick<
  ResolutionBudget,
  'maxFiles' | 'maxEntries' | 'maxDepth' | 'maxBytes'
>;

export type WorkspaceResolutionBudget = Pick<
  ResolutionBudget,
  'maxMembers' | 'maxProjects' | 'maxPathEntries' | 'maxManifestBytes'
>;

/**
 * Mutable usage accounting shared by every resolver that participates in one resolution run.
 * Passing one instance downwards makes it impossible for a nested resolver to be granted a full
 * fresh quota; `bytes` counts Location file bytes while `manifestBytes` counts declaration bytes.
 */
export interface BudgetUsage {
  files: number;
  entries: number;
  bytes: number;
  members: number;
  projects: number;
  pathEntries: number;
  manifestBytes: number;
}

export function createBudgetUsage(): BudgetUsage {
  return {
    files: 0,
    entries: 0,
    bytes: 0,
    members: 0,
    projects: 0,
    pathEntries: 0,
    manifestBytes: 0,
  };
}

export function isBudgetUsageValid(value: unknown): value is BudgetUsage {
  if (typeof value !== 'object' || value === null) return false;
  const usage = value as Record<string, unknown>;
  return [
    'files',
    'entries',
    'bytes',
    'members',
    'projects',
    'pathEntries',
    'manifestBytes',
  ].every((field) => Number.isSafeInteger(usage[field]) && (usage[field] as number) >= 0);
}

export function canConsumeBudget<K extends keyof BudgetUsage>(
  usage: Pick<BudgetUsage, K>,
  field: K,
  amount: number,
  limit: number,
): boolean {
  const current = usage[field];
  return Number.isSafeInteger(current)
    && current >= 0
    && Number.isSafeInteger(amount)
    && amount >= 0
    && Number.isSafeInteger(limit)
    && limit >= 0
    && current <= limit - amount;
}

/** Consume only when the complete amount fits; failed attempts never push counters past limits. */
export function consumeBudget<K extends keyof BudgetUsage>(
  usage: Pick<BudgetUsage, K>,
  field: K,
  amount: number,
  limit: number,
): boolean {
  if (!canConsumeBudget(usage, field, amount, limit)) return false;
  usage[field] += amount;
  return true;
}

const POSITIVE_INTEGER_FIELDS = [
  'maxFiles',
  'maxEntries',
  'maxBytes',
  'maxMembers',
  'maxProjects',
  'maxPathEntries',
  'maxManifestBytes',
] as const;

/** Validate a full budget: every field must be a positive safe integer, `maxDepth` may be zero. */
export function isResolutionBudgetValid(budget: ResolutionBudget): boolean {
  if (typeof budget !== 'object' || budget === null) return false;
  for (const field of POSITIVE_INTEGER_FIELDS) {
    if (!Number.isSafeInteger(budget[field]) || budget[field] <= 0) return false;
  }
  return Number.isSafeInteger(budget.maxDepth) && budget.maxDepth >= 0;
}
