import fs from 'node:fs/promises';
import path from 'node:path';
import type { Diagnostic, Result } from '../../../shared/types/index.js';
import type { ProjectManifest } from '../../types/index.js';
import { validateProjectManifest } from '../core/validate.ts';
import { validateProjectReferences } from '../core/semantic.ts';
import { compilePortableGlob, type PortableGlob } from '../core/location-glob.ts';
import {
  walkProjectLocation,
  type LocationWalkBudget,
  type LocationWalkCounters,
  type ResolvedLocation,
} from './location-walk.ts';
import { isPathWithin, parseProjectRelativePath } from './location-path.ts';
import { createBudgetUsage, isBudgetUsageValid, type BudgetUsage } from '../core/budget.ts';
import { resolveSourcePolicy, validateModuleEntrypoints, type ResolvedSourceFile } from './source-policy.ts';

export type LocationResolutionBudget = LocationWalkBudget;

export interface ProjectLocationResolutionOptions {
  /** Absolute Project roots already declared by the containing Workspace; aliases are normalized with realpath. */
  readonly excludedProjectRoots?: readonly string[];
  /**
   * Usage accounting shared with other resolvers of the same logical resolution run. Passing one
   * instance makes nested or repeated resolutions consume a single quota instead of a fresh one.
   */
  readonly usage?: BudgetUsage;
}

export interface ResolvedLocations {
  readonly projectRoot: string;
  readonly locations: readonly ResolvedLocation[];
  readonly sourceFiles: readonly ResolvedSourceFile[];
}

export type { ResolvedLocation, ResolvedLocationFile } from './location-walk.ts';
export type { ResolvedSourceFile } from './source-policy.ts';

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sortDiagnostics(diagnostics: Diagnostic[]): Diagnostic[] {
  return diagnostics.sort((a, b) =>
    compareText(a.pointer ?? '', b.pointer ?? '')
    || compareText(a.code, b.code)
    || compareText(a.message, b.message)
    || compareText(a.subjectRef ?? '', b.subjectRef ?? ''));
}

function failure<T>(code: string, message: string): Result<T> {
  return {
    ok: false,
    diagnostics: [{ code, severity: 'error', message }],
  };
}

function validBudget(budget: LocationResolutionBudget): boolean {
  return Number.isSafeInteger(budget.maxFiles) && budget.maxFiles > 0
    && Number.isSafeInteger(budget.maxEntries) && budget.maxEntries > 0
    && Number.isSafeInteger(budget.maxDepth) && budget.maxDepth >= 0
    && Number.isSafeInteger(budget.maxBytes) && budget.maxBytes > 0;
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

/** Resolve declared Project Locations without reading file contents or executing project commands. */
export async function resolveProjectLocations(
  projectRoot: string,
  manifest: ProjectManifest,
  budget: LocationResolutionBudget,
  options: ProjectLocationResolutionOptions = {},
): Promise<Result<ResolvedLocations>> {
  if (!path.isAbsolute(projectRoot)) {
    return failure('PROJECT_ROOT_NOT_ABSOLUTE', '项目根目录必须是绝对路径。');
  }
  if (typeof budget !== 'object' || budget === null) {
    return failure('LOCATION_RESOLUTION_BUDGET_INVALID', 'Location 解析预算必须是显式、有限且有效的整数。');
  }
  const budgetSnapshot = Object.freeze({ ...budget });
  if (!validBudget(budgetSnapshot)) {
    return failure('LOCATION_RESOLUTION_BUDGET_INVALID', 'Location 解析预算必须是显式、有限且有效的整数。');
  }
  if (typeof options !== 'object' || options === null) {
    return failure('LOCATION_EXCLUSION_INVALID', 'Project Location options 必须是对象。');
  }
  const requestedExclusions = options.excludedProjectRoots;
  if (requestedExclusions !== undefined && !Array.isArray(requestedExclusions)) {
    return failure('LOCATION_EXCLUSION_INVALID', 'Project exclusions 必须是绝对路径数组。');
  }
  const exclusionSnapshot = Object.freeze([...(requestedExclusions ?? [])]);
  const usage = options.usage ?? createBudgetUsage();
  if (!isBudgetUsageValid(usage)) {
    return failure('LOCATION_RESOLUTION_BUDGET_INVALID', '共享预算使用计数必须是非负安全整数。');
  }

  let manifestSnapshot: ProjectManifest;
  try {
    manifestSnapshot = structuredClone(manifest);
  } catch {
    return failure('INVALID_PROJECT_MANIFEST', 'Project Manifest 必须是可复制的 JSON 数据对象。');
  }

  let realProjectRoot: string;
  try {
    realProjectRoot = await fs.realpath(projectRoot);
    const rootStats = await fs.stat(realProjectRoot);
    if (!rootStats.isDirectory()) return failure('PROJECT_ROOT_NOT_FOUND', '指定的 Project root 不存在或不是目录。');
  } catch {
    return failure('PROJECT_ROOT_NOT_FOUND', '指定的 Project root 不存在或不可访问。');
  }

  const excludedProjectRoots = new Set<string>();
  for (const excludedRoot of exclusionSnapshot) {
    if (typeof excludedRoot !== 'string' || !path.isAbsolute(excludedRoot)) {
      return failure('LOCATION_EXCLUSION_INVALID', '每个 excluded Project root 都必须是绝对路径。');
    }
    let realExcludedRoot: string;
    try {
      realExcludedRoot = await fs.realpath(excludedRoot);
      const stats = await fs.stat(realExcludedRoot);
      if (!stats.isDirectory()) return failure('LOCATION_EXCLUSION_INVALID', 'excluded Project root 必须指向现存目录。');
    } catch {
      return failure('LOCATION_EXCLUSION_INVALID', 'excluded Project root 必须指向可访问的现存目录。');
    }
    if (realExcludedRoot === realProjectRoot) {
      return failure('LOCATION_EXCLUSION_INVALID', '不能把当前 Project root 声明为自己的 exclusion。');
    }
    if (isPathWithin(realProjectRoot, realExcludedRoot)) excludedProjectRoots.add(realExcludedRoot);
  }

  const structural = validateProjectManifest(manifestSnapshot);
  if (!structural.ok) return { ok: false, diagnostics: structural.diagnostics };
  const validatedManifest = structural.value;
  const semantic = validateProjectReferences(validatedManifest);
  if (semantic.diagnostics.some((item) => item.severity === 'error')) {
    return { ok: false, diagnostics: sortDiagnostics(semantic.diagnostics) };
  }

  const diagnostics: Diagnostic[] = [...semantic.diagnostics];
  const patterns = new Map<string, { include: PortableGlob[]; exclude: PortableGlob[] }>();
  validatedManifest.locations.forEach((location, index) => {
    const pointer = '/locations/' + index;
    const parsed = parseProjectRelativePath(location.path, location.kind === 'workspace-root');
    if (parsed === undefined || (location.path === '.' && location.kind !== 'workspace-root')) {
      diagnostics.push({
        code: 'INVALID_LOCATION_PATH',
        severity: 'error',
        pointer: pointer + '/path',
        subjectRef: location.locationId,
        message: 'Location.path 必须是规范化的 POSIX 相对路径；只有 workspace-root 可指向 Project root。',
      });
    }
    const include = location.include.map((pattern, position) => {
      const compiled = compilePortableGlob(pattern);
      if (compiled === undefined) diagnostics.push({
        code: 'INVALID_LOCATION_GLOB',
        severity: 'error',
        pointer: pointer + '/include/' + position,
        subjectRef: location.locationId,
        message: 'include pattern 不符合 Kaiwu portable Glob 子集。',
      });
      return compiled;
    });
    const exclude = location.exclude.map((pattern, position) => {
      const compiled = compilePortableGlob(pattern);
      if (compiled === undefined) diagnostics.push({
        code: 'INVALID_LOCATION_GLOB',
        severity: 'error',
        pointer: pointer + '/exclude/' + position,
        subjectRef: location.locationId,
        message: 'exclude pattern 不符合 Kaiwu portable Glob 子集。',
      });
      return compiled;
    });
    patterns.set(location.locationId, {
      include: include.filter((item): item is PortableGlob => item !== undefined),
      exclude: exclude.filter((item): item is PortableGlob => item !== undefined),
    });
  });

  if (diagnostics.some((item) => item.severity === 'error')) {
    return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
  }

  const counters: LocationWalkCounters = usage;
  const locations: ResolvedLocation[] = [];
  for (let index = 0; index < validatedManifest.locations.length; index += 1) {
    const location = validatedManifest.locations[index]!;
    const compiled = patterns.get(location.locationId)!;
    try {
      const result = await walkProjectLocation(
        realProjectRoot,
        location,
        index,
        budgetSnapshot,
        counters,
        compiled.include,
        compiled.exclude,
        [...excludedProjectRoots],
      );
      locations.push(result.location);
      diagnostics.push(...result.diagnostics);
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'diagnostic' in error) {
        diagnostics.push((error as { diagnostic: Diagnostic }).diagnostic);
      } else {
        diagnostics.push({
          code: 'LOCATION_READ_FAILED',
          severity: 'error',
          pointer: '/locations/' + index,
          subjectRef: location.locationId,
          message: 'Location 解析失败。',
        });
      }
      break;
    }
  }

  if (diagnostics.some((item) => item.severity === 'error')) {
    return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
  }

  diagnostics.push(...validateModuleEntrypoints(validatedManifest, locations));
  const sourcePolicy = resolveSourcePolicy(validatedManifest, locations);
  diagnostics.push(...sourcePolicy.diagnostics);
  if (diagnostics.some((item) => item.severity === 'error')) {
    return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
  }

  const value: ResolvedLocations = deepFreeze({
    projectRoot: realProjectRoot,
    locations: locations.sort((a, b) => compareText(a.locationId, b.locationId)),
    sourceFiles: sourcePolicy.sourceFiles,
  });
  return { ok: true, value, diagnostics: sortDiagnostics(diagnostics) };
}
