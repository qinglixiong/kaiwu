/**
 * Unified resolution limits for Project Model resolvers (Step 2C Locations and Step 2D Workspace).
 * Step 2C consumes the first four, Step 2D the last four; the two narrow views stay structural
 * subsets so existing callers keep compiling without adaptation.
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

/** Narrow Step 2D view of the unified limits; `maxManifestBytes` maps to the historical field name. */
export interface WorkspaceBudgetView {
  readonly maxMembers: number;
  readonly maxProjects: number;
  readonly maxPathEntries: number;
  readonly maxTotalManifestBytes: number;
}

/** Project the unified limits onto the Step 2D narrow contract without re-validating them. */
export function toWorkspaceBudget(budget: ResolutionBudget): WorkspaceBudgetView {
  return {
    maxMembers: budget.maxMembers,
    maxProjects: budget.maxProjects,
    maxPathEntries: budget.maxPathEntries,
    maxTotalManifestBytes: budget.maxManifestBytes,
  };
}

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

export function createBudgetUsage(initial: Partial<BudgetUsage> = {}): BudgetUsage {
  return {
    files: 0,
    entries: 0,
    bytes: 0,
    members: 0,
    projects: 0,
    pathEntries: 0,
    manifestBytes: 0,
    ...initial,
  };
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
