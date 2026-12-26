import type { Diagnostic, Result } from '../../../shared/types/index.js';
import type { ProjectManifest } from '../../types/index.js';
import { analyzeProjectManifest } from './analyze.ts';
import type { ProjectGraph } from './graph.ts';
import type { ResolvedLocations } from '../node/locations.ts';

export interface ProjectProjectionOptions {
  /** Source label recorded in provenance; defaults to the Project Manifest file name. */
  readonly sourceRef?: string;
  /** Caller-supplied digest or revision of the manifest. Never computed from the filesystem here. */
  readonly manifestDigest?: string;
  /** Caller-supplied RFC 3339 UTC observation time. The projection never reads the clock itself. */
  readonly observedAt?: string;
  /** Optional Step 2C resolution result whose `status` and file counts are merged into `locations`. */
  readonly locations?: ResolvedLocations;
}

export interface EngineeringFactsProject {
  readonly projectId: string;
  readonly name: string;
  readonly kind: string;
  readonly workspaceRef?: { readonly workspaceId: string };
  readonly repository?: { readonly canonicalUrl: string; readonly observedCommit?: string };
}

export interface EngineeringFactsProvenance {
  readonly sourceRef: string;
  readonly manifestDigest?: string;
  readonly observedAt?: string;
}

export interface EngineeringFactsSourcePolicy {
  readonly language: string;
  readonly languageRefId: string;
  readonly extensions: readonly string[];
  readonly locationIds: readonly string[];
}

export interface EngineeringFactsModule {
  readonly moduleId: string;
  readonly name: string;
  readonly kind: string;
  readonly locationIds: readonly string[];
  readonly provides: readonly string[];
  readonly consumes: readonly string[];
  readonly entrypoints: readonly string[];
}

export interface EngineeringFactsPackage {
  readonly packageId: string;
  readonly kind: string;
  readonly moduleIds: readonly string[];
  readonly manifestLocationId?: string;
}

export interface EngineeringFactsLocation {
  readonly locationId: string;
  readonly kind: string;
  readonly path: string;
  readonly required: boolean;
  readonly status?: string;
  readonly fileCount?: number;
}

export interface EngineeringFactsCapabilityRef {
  readonly refId: string;
  readonly capabilityId: string;
  readonly contractVersion: string;
  readonly role: 'provides' | 'consumes';
}

export interface EngineeringFactsCommand {
  readonly commandId: string;
  readonly purpose: string;
  readonly runnerId: string;
  readonly runnerVersion: string;
  readonly required: boolean;
}

export interface EngineeringFactsProjection {
  readonly schema: 'kaiwu.engineering-facts-projection/1';
  readonly project: EngineeringFactsProject;
  readonly provenance: EngineeringFactsProvenance;
  readonly sourcePolicy: readonly EngineeringFactsSourcePolicy[];
  readonly modules: readonly EngineeringFactsModule[];
  readonly packages: readonly EngineeringFactsPackage[];
  readonly locations: readonly EngineeringFactsLocation[];
  readonly capabilityRefs: readonly EngineeringFactsCapabilityRef[];
  readonly commandDeclarations: readonly EngineeringFactsCommand[];
  readonly dependencyGraph: ProjectGraph;
}

const PROJECTION_SCHEMA = 'kaiwu.engineering-facts-projection/1';
const DEFAULT_SOURCE_REF = 'kaiwu.project.json';
const OBSERVED_AT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sorted(values: readonly string[]): readonly string[] {
  return [...values].sort(compareText);
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

function failure<T>(code: string, message: string, pointer?: string): Result<T> {
  const diagnostic: Diagnostic = {
    code,
    severity: 'error',
    message,
    ...(pointer === undefined ? {} : { pointer }),
  };
  return { ok: false, diagnostics: [diagnostic] };
}

/**
 * Derive the S03-M5 Engineering Facts Projection: a read-only, deterministic, deeply frozen view of
 * an already validated Project Manifest. It performs no IO, never reads the clock and never mutates
 * its input; provenance values other than the source label must be supplied by the caller.
 */
export function projectEngineeringFacts(
  manifest: ProjectManifest,
  options: ProjectProjectionOptions = {},
): Result<EngineeringFactsProjection> {
  const sourceRef = options.sourceRef ?? DEFAULT_SOURCE_REF;
  if (sourceRef.trim().length === 0) {
    return failure('INVALID_PROJECTION_OPTIONS', 'Projection sourceRef 不能是空字符串。');
  }
  if (options.manifestDigest !== undefined && options.manifestDigest.trim().length === 0) {
    return failure('INVALID_PROJECTION_OPTIONS', 'Projection manifestDigest 不能是空字符串。');
  }
  if (options.observedAt !== undefined && !OBSERVED_AT_PATTERN.test(options.observedAt)) {
    return failure(
      'INVALID_PROJECTION_OPTIONS',
      'Projection observedAt 必须是调用方显式传入的 RFC 3339 UTC 时间戳（例如 2026-12-27T00:00:00Z）。',
    );
  }

  const analysis = analyzeProjectManifest(manifest);
  if (!analysis.ok) return analysis;

  const resolvedByLocationId = new Map<string, { status: string; fileCount: number }>();
  if (options.locations !== undefined) {
    const declared = new Set(manifest.locations.map((item) => item.locationId));
    for (const resolved of options.locations.locations) {
      if (!declared.has(resolved.locationId)) {
        return failure(
          'PROJECTION_LOCATION_MISMATCH',
          `Resolved Locations 中的 ${resolved.locationId} 未在该 Project Manifest 中声明；无法确认解析结果属于同一 Project。`,
          '/locations',
        );
      }
      resolvedByLocationId.set(resolved.locationId, {
        status: resolved.status,
        fileCount: resolved.files.length,
      });
    }
  }

  const project: EngineeringFactsProject = {
    projectId: manifest.projectId,
    name: manifest.name,
    kind: manifest.kind,
    ...(manifest.workspaceRef === undefined
      ? {}
      : { workspaceRef: { workspaceId: manifest.workspaceRef.workspaceId } }),
    ...(manifest.repository === undefined
      ? {}
      : {
        repository: {
          canonicalUrl: manifest.repository.canonicalUrl,
          ...(manifest.repository.observedCommit === undefined
            ? {}
            : { observedCommit: manifest.repository.observedCommit }),
        },
      }),
  };

  const provenance: EngineeringFactsProvenance = {
    sourceRef,
    ...(options.manifestDigest === undefined ? {} : { manifestDigest: options.manifestDigest }),
    ...(options.observedAt === undefined ? {} : { observedAt: options.observedAt }),
  };

  const sourcePolicy: EngineeringFactsSourcePolicy[] = manifest.sourcePolicy.languages
    .map((language) => ({
      language: language.language,
      languageRefId: language.languageRefId,
      extensions: sorted(language.extensions),
      locationIds: sorted(language.locationIds),
    }))
    .sort((a, b) => compareText(a.languageRefId, b.languageRefId));

  const modules: EngineeringFactsModule[] = manifest.modules
    .map((module) => ({
      moduleId: module.moduleId,
      name: module.name,
      kind: module.kind,
      locationIds: sorted(module.locationIds),
      provides: sorted(module.provides),
      consumes: sorted(module.consumes),
      entrypoints: sorted(module.entrypoints),
    }))
    .sort((a, b) => compareText(a.moduleId, b.moduleId));

  const packages: EngineeringFactsPackage[] = manifest.packages
    .map((item) => ({
      packageId: item.packageId,
      kind: item.kind,
      moduleIds: sorted(item.moduleIds),
      ...(item.manifestLocationId === undefined ? {} : { manifestLocationId: item.manifestLocationId }),
    }))
    .sort((a, b) => compareText(a.packageId, b.packageId));

  const locations: EngineeringFactsLocation[] = manifest.locations
    .map((location) => {
      const resolved = resolvedByLocationId.get(location.locationId);
      return {
        locationId: location.locationId,
        kind: location.kind,
        path: location.path,
        required: location.required,
        ...(resolved === undefined ? {} : { status: resolved.status, fileCount: resolved.fileCount }),
      };
    })
    .sort((a, b) => compareText(a.locationId, b.locationId));

  const capabilityRefs: EngineeringFactsCapabilityRef[] = manifest.capabilityRefs
    .map((ref) => ({
      refId: ref.refId,
      capabilityId: ref.capabilityId,
      contractVersion: ref.contractVersion,
      role: ref.role,
    }))
    .sort((a, b) => compareText(a.refId, b.refId));

  const commandDeclarations: EngineeringFactsCommand[] = manifest.commands
    .map((command) => ({
      commandId: command.commandId,
      purpose: command.purpose,
      runnerId: command.runnerRef.runnerId,
      runnerVersion: command.runnerRef.runnerVersion,
      required: command.required,
    }))
    .sort((a, b) => compareText(a.commandId, b.commandId));

  return {
    ok: true,
    value: deepFreeze({
      schema: PROJECTION_SCHEMA,
      project,
      provenance,
      sourcePolicy,
      modules,
      packages,
      locations,
      capabilityRefs,
      commandDeclarations,
      dependencyGraph: analysis.value,
    } satisfies EngineeringFactsProjection),
    diagnostics: [],
  };
}
