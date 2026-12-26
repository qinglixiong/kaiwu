import path from 'node:path';
import type { Diagnostic } from '../../../shared/types/index.js';
import type { ProjectManifest } from '../../types/index.js';
import { compilePortableGlob, matchesLocationPatterns, type PortableGlob } from '../core/location-glob.ts';
import type { ResolvedLocation } from './location-walk.ts';
import { parseProjectRelativePath } from './location-path.ts';

export interface ResolvedSourceFile {
  readonly relativePath: string;
  readonly languageRefId: string;
  readonly language: string;
  readonly extension: string;
}

function addDiagnostic(
  diagnostics: Diagnostic[],
  code: string,
  severity: Diagnostic['severity'],
  pointer: string,
  message: string,
  subjectRef: string,
): void {
  diagnostics.push({ code, severity, pointer, message, subjectRef });
}

function locationRelativePath(locationPath: string, entrypoint: string): string | undefined {
  if (locationPath === '.') return entrypoint;
  if (entrypoint === locationPath) return path.posix.basename(entrypoint);
  if (entrypoint.startsWith(locationPath + '/')) return entrypoint.slice(locationPath.length + 1);
  return undefined;
}

export function resolveSourcePolicy(
  manifest: ProjectManifest,
  locations: readonly ResolvedLocation[],
): { sourceFiles: ResolvedSourceFile[]; diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = [];
  const byLocationId = new Map(locations.map((location) => [location.locationId, location]));
  const manifestLocations = new Map(manifest.locations.map((location) => [location.locationId, location]));
  const mappings = new Map<string, Array<{ languageRefId: string; language: string; extension: string }>>();

  manifest.sourcePolicy.languages.forEach((language, languageIndex) => {
    language.locationIds.forEach((locationId, locationPosition) => {
      const pointer = '/sourcePolicy/languages/' + languageIndex + '/locationIds/' + locationPosition;
      const declared = manifestLocations.get(locationId);
      if (declared === undefined) return;
      if (declared.kind !== 'source') {
        addDiagnostic(diagnostics, 'SOURCE_POLICY_LOCATION_KIND_MISMATCH', 'error', pointer, 'SourcePolicy 只能映射 kind=source 的 Location。', locationId);
        return;
      }
      const resolved = byLocationId.get(locationId);
      if (resolved?.status !== 'resolved') return;
      for (const file of resolved.files) {
        const basename = path.posix.basename(file.relativePath);
        const extension = path.posix.extname(basename);
        const matches = (language.extensions.includes(extension) && extension.length > 0)
          || (extension.length === 0 && (language.extensionlessFileNames ?? []).includes(basename));
        if (!matches) continue;
        const existing = mappings.get(file.relativePath) ?? [];
        existing.push({
          languageRefId: language.languageRefId,
          language: language.language,
          extension,
        });
        mappings.set(file.relativePath, existing);
      }
    });
  });

  const sourceLocations = locations.filter((location) => location.kind === 'source' && location.status === 'resolved');
  const sourceFiles: ResolvedSourceFile[] = [];
  const seen = new Set<string>();
  if (manifest.sourcePolicy.languages.length > 0) {
    for (const location of sourceLocations) {
      for (const file of location.files) {
        if (seen.has(file.relativePath)) continue;
        seen.add(file.relativePath);
        const candidates = mappings.get(file.relativePath) ?? [];
        const distinct = new Map(candidates.map((candidate) => [candidate.languageRefId, candidate]));
        if (distinct.size > 1) {
          addDiagnostic(diagnostics, 'AMBIGUOUS_SOURCE_LANGUAGE', 'error', '/sourcePolicy/languages', '同一 Source 文件匹配多个不同语言声明。', file.relativePath);
        } else if (distinct.size === 0) {
          addDiagnostic(diagnostics, 'UNCLASSIFIED_SOURCE_FILE', 'warning', '/sourcePolicy/languages', 'Source Location 中的文件未匹配任何语言扩展名声明。', file.relativePath);
        } else {
          const match = [...distinct.values()][0]!;
          sourceFiles.push({
            relativePath: file.relativePath,
            languageRefId: match.languageRefId,
            language: match.language,
            extension: match.extension,
          });
        }
      }
    }
  }
  sourceFiles.sort((a, b) => a.relativePath < b.relativePath ? -1 : a.relativePath > b.relativePath ? 1 : 0);
  return { sourceFiles, diagnostics };
}

export function validateModuleEntrypoints(
  manifest: ProjectManifest,
  locations: readonly ResolvedLocation[],
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const resolvedById = new Map(locations.map((location) => [location.locationId, location]));
  const declaredById = new Map(manifest.locations.map((location) => [location.locationId, location]));

  manifest.modules.forEach((module, moduleIndex) => {
    module.entrypoints.forEach((entrypoint, entrypointIndex) => {
      const pointer = '/modules/' + moduleIndex + '/entrypoints/' + entrypointIndex;
      if (parseProjectRelativePath(entrypoint, false) === undefined) {
        addDiagnostic(diagnostics, 'INVALID_LOCATION_PATH', 'error', pointer, 'Module entrypoint 必须是规范化的 POSIX 相对文件路径。', module.moduleId);
        return;
      }
      const ownedLocations = module.locationIds
        .map((id) => declaredById.get(id))
        .filter((location): location is ProjectManifest['locations'][number] => location !== undefined);
      if (ownedLocations.length === 0) {
        addDiagnostic(diagnostics, 'ENTRYPOINT_OUTSIDE_MODULE_LOCATIONS', 'error', pointer, 'Module entrypoint 未被任何 Module Location 声明覆盖。', module.moduleId);
        return;
      }

      let isWithinDeclaredLocation = false;
      let isSelected = false;
      let isExcluded = false;
      for (const declared of ownedLocations) {
        const relative = locationRelativePath(declared.path, entrypoint);
        if (relative === undefined) continue;
        isWithinDeclaredLocation = true;
        const include = declared.include.map(compilePortableGlob);
        const exclude = declared.exclude.map(compilePortableGlob);
        if (include.some((pattern) => pattern === undefined) || exclude.some((pattern) => pattern === undefined)) continue;
        const validInclude = include.filter((pattern): pattern is PortableGlob => pattern !== undefined);
        const validExclude = exclude.filter((pattern): pattern is PortableGlob => pattern !== undefined);
        if (!matchesLocationPatterns(relative, validInclude, validExclude)) {
          isExcluded = true;
          continue;
        }
        const resolved = resolvedById.get(declared.locationId);
        if (resolved?.status === 'resolved' && resolved.files.some((file) => file.relativePath === entrypoint)) {
          isSelected = true;
          break;
        }
      }
      if (isSelected) return;
      if (!isWithinDeclaredLocation) {
        addDiagnostic(diagnostics, 'ENTRYPOINT_OUTSIDE_MODULE_LOCATIONS', 'error', pointer, 'Module entrypoint 必须位于该 Module 声明的 Location 内。', module.moduleId);
      } else if (isExcluded) {
        addDiagnostic(diagnostics, 'ENTRYPOINT_EXCLUDED', 'error', pointer, 'Module entrypoint 被 Location include/exclude 规则排除。', module.moduleId);
      } else {
        addDiagnostic(diagnostics, 'ENTRYPOINT_NOT_FOUND', 'error', pointer, 'Module entrypoint 不存在或未能解析为普通文件。', module.moduleId);
      }
    });
  });
  return diagnostics;
}
