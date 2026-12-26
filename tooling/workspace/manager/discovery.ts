import type { Dirent } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { loadProjectManifest } from '../../../platform/public/contracts/project-model/src/index.ts';
import type { ProjectManifest } from '../../../platform/public/contracts/project-model/types/index.ts';
import type { Diagnostic } from '../../../platform/public/contracts/shared/types/index.ts';
import { failure } from './errors.ts';
import { PROJECT_MANIFEST_FILE, isWithin, realpathOrUndefined, relativePosix } from './paths.ts';

const SKIPPED_DIRECTORY_NAMES = new Set([
  '.git',
  '.hg',
  '.svn',
  'node_modules',
  'dist',
  'build',
  'out',
  'coverage',
  '.next',
  '.nuxt',
  '.cache',
  '.turbo',
  '.venv',
  'venv',
  '.data',
]);

export interface DiscoverOptions {
  readonly maxDepth?: number;
  readonly maxEntries?: number;
  readonly followSymlinks?: boolean;
}

export interface DiscoveredProject {
  readonly projectId: string;
  readonly name: string;
  readonly kind: ProjectManifest['kind'];
  readonly rootPath: string;
  readonly relativePath: string;
  readonly manifest: ProjectManifest;
}

export interface InvalidProjectCandidate {
  readonly rootPath: string;
  readonly relativePath: string;
  readonly diagnostics: readonly Diagnostic[];
}

export interface DiscoveryResult {
  readonly rootPath: string;
  readonly projects: readonly DiscoveredProject[];
  readonly invalid: readonly InvalidProjectCandidate[];
  readonly skippedSymlinks: number;
  readonly visitedEntries: number;
  readonly truncated: boolean;
}

/**
 * Bounded, read-only project discovery.
 * - A directory containing kaiwu.project.json is a candidate and is never descended into.
 * - Symlinks are skipped by default; optional following stays inside the root and dedupes real paths.
 * - Discovery never registers members; membership remains an explicit workspace add operation.
 */
export async function discoverProjects(root: string, options: DiscoverOptions = {}): Promise<DiscoveryResult> {
  const realRoot = realpathOrUndefined(path.resolve(root));
  if (!realRoot) throw failure('DISCOVERY_ROOT_NOT_FOUND', `扫描根目录不存在：${root}`);
  const rootStat = await fs.stat(realRoot).catch(() => undefined);
  if (!rootStat?.isDirectory()) throw failure('DISCOVERY_ROOT_NOT_DIRECTORY', `扫描根路径不是目录：${root}`);

  const maxDepth = options.maxDepth ?? 4;
  const maxEntries = options.maxEntries ?? 20000;
  if (!Number.isSafeInteger(maxDepth) || maxDepth < 0 || maxDepth > 64) throw failure('USAGE_INVALID_ARGUMENT', 'maxDepth 必须是 0–64 的整数');
  if (!Number.isSafeInteger(maxEntries) || maxEntries < 1 || maxEntries > 1000000) throw failure('USAGE_INVALID_ARGUMENT', 'maxEntries 必须是 1–1000000 的整数');

  const projects: DiscoveredProject[] = [];
  const invalid: InvalidProjectCandidate[] = [];
  const visitedRealDirectories = new Set<string>([realRoot]);
  const queue: Array<{ dir: string; depth: number }> = [{ dir: realRoot, depth: 0 }];
  let skippedSymlinks = 0;
  let visitedEntries = 0;
  let truncated = false;

  while (queue.length > 0 && !truncated) {
    const current = queue.shift() as { dir: string; depth: number };
    let entries: Dirent[];
    try {
      entries = await fs.readdir(current.dir, { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

    for (const entry of entries) {
      if (visitedEntries >= maxEntries) {
        truncated = true;
        break;
      }
      visitedEntries += 1;
      const absolute = path.join(current.dir, entry.name);
      if (entry.isSymbolicLink()) {
        skippedSymlinks += 1;
        if (options.followSymlinks !== true) continue;
        const target = realpathOrUndefined(absolute);
        if (!target || !isWithin(realRoot, target)) continue;
        const stat = await fs.stat(target).catch(() => undefined);
        if (!stat?.isDirectory() || visitedRealDirectories.has(target)) continue;
        visitedRealDirectories.add(target);
        if (current.depth < maxDepth) queue.push({ dir: target, depth: current.depth + 1 });
        continue;
      }
      if (!entry.isDirectory()) continue;
      if (SKIPPED_DIRECTORY_NAMES.has(entry.name)) continue;

      const manifestPath = path.join(absolute, PROJECT_MANIFEST_FILE);
      let manifestStat: Awaited<ReturnType<typeof fs.lstat>> | undefined;
      try {
        manifestStat = await fs.lstat(manifestPath);
      } catch {
        manifestStat = undefined;
      }
      if (manifestStat !== undefined) {
        const relativePath = relativePosix(realRoot, absolute);
        if (!manifestStat.isFile()) {
          invalid.push({
            rootPath: absolute,
            relativePath,
            diagnostics: [{ code: 'PROJECT_MANIFEST_NOT_REGULAR_FILE', severity: 'error', message: 'kaiwu.project.json 必须是普通文件，不能是符号链接或其他类型。' }],
          });
          continue;
        }
        const loaded = await loadProjectManifest(absolute);
        if (!loaded.ok) {
          invalid.push({ rootPath: absolute, relativePath, diagnostics: loaded.diagnostics });
        } else {
          projects.push({
            projectId: loaded.value.projectId,
            name: loaded.value.name,
            kind: loaded.value.kind,
            rootPath: realpathOrUndefined(absolute) ?? absolute,
            relativePath,
            manifest: loaded.value,
          });
        }
        // Never descend into a project root: nested manifests belong to separate explicit roots.
        continue;
      }

      if (current.depth < maxDepth) {
        const real = realpathOrUndefined(absolute);
        if (real && !visitedRealDirectories.has(real)) {
          visitedRealDirectories.add(real);
          queue.push({ dir: real, depth: current.depth + 1 });
        }
      }
    }
  }

  projects.sort((a, b) => (a.relativePath < b.relativePath ? -1 : a.relativePath > b.relativePath ? 1 : 0));
  invalid.sort((a, b) => (a.relativePath < b.relativePath ? -1 : a.relativePath > b.relativePath ? 1 : 0));
  return {
    rootPath: realRoot,
    projects,
    invalid,
    skippedSymlinks,
    visitedEntries,
    truncated,
  };
}
