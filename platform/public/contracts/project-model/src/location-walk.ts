import fs from 'node:fs/promises';
import path from 'node:path';
import type { Diagnostic } from '../../shared/types/index.js';
import type { ProjectManifest } from '../types/index.js';
import { matchesLocationPatterns, type PortableGlob } from './location-glob.ts';
import {
  caseFoldPathSegment,
  isPathWithin,
  parseProjectRelativePath,
  toNativePath,
} from './location-path.ts';

type Location = ProjectManifest['locations'][number];

export interface LocationWalkBudget {
  maxFiles: number;
  maxEntries: number;
  maxDepth: number;
  maxBytes: number;
}

export interface LocationWalkCounters {
  files: number;
  entries: number;
  bytes: number;
}

export interface ResolvedLocationFile {
  readonly relativePath: string;
  readonly absolutePath: string;
  readonly realPath: string;
  readonly sizeBytes: number;
}

export interface ResolvedLocation {
  readonly locationId: string;
  readonly kind: Location['kind'];
  readonly required: boolean;
  readonly path: string;
  readonly absolutePath: string;
  readonly realPath?: string;
  readonly entryType?: 'file' | 'directory';
  readonly status: 'resolved' | 'missing' | 'unavailable';
  readonly files: readonly ResolvedLocationFile[];
}

class WalkFailure extends Error {
  readonly diagnostic: Diagnostic;

  constructor(diagnostic: Diagnostic) {
    super(diagnostic.message);
    this.diagnostic = diagnostic;
  }
}


function diagnostic(
  code: string,
  severity: Diagnostic['severity'],
  pointer: string,
  message: string,
  subjectRef: string,
): Diagnostic {
  return { code, severity, pointer, message, subjectRef };
}

function errorCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined;
}

async function readDirectoryNames(
  directoryPath: string,
  location: Location,
  pointer: string,
  budget: LocationWalkBudget,
  counters: LocationWalkCounters,
): Promise<string[]> {
  let directory: Awaited<ReturnType<typeof fs.opendir>>;
  try {
    directory = await fs.opendir(directoryPath);
  } catch {
    throw makeFailure('LOCATION_READ_FAILED', pointer, '无法读取 Location 目录。', location);
  }
  const names: string[] = [];
  try {
    for await (const entry of directory) {
      counters.entries += 1;
      if (counters.entries > budget.maxEntries) {
        throw makeFailure('LOCATION_RESOLUTION_BUDGET_EXCEEDED', pointer, 'Location 解析超过调用者提供的目录项预算。', location);
      }
      names.push(entry.name);
    }
  } catch (error) {
    if (error instanceof WalkFailure) throw error;
    throw makeFailure('LOCATION_READ_FAILED', pointer, '无法完整枚举 Location 目录。', location);
  }
  const collision = caseCollision(names);
  if (collision !== undefined) {
    throw makeFailure('LOCATION_CASE_COLLISION', pointer, '同一目录中存在仅大小写不同的名称。', location);
  }
  names.sort();
  return names;
}

function caseCollision(names: readonly string[]): string | undefined {
  const seen = new Map<string, string>();
  for (const name of names) {
    const folded = caseFoldPathSegment(name);
    const previous = seen.get(folded);
    if (previous !== undefined && previous !== name) return name;
    seen.set(folded, name);
  }
  return undefined;
}

function posixJoin(base: string, child: string): string {
  if (base === '.') return child;
  return base.length === 0 ? child : base + '/' + child;
}

function makeFailure(
  code: string,
  pointer: string,
  message: string,
  location: Location,
): WalkFailure {
  return new WalkFailure(diagnostic(code, 'error', pointer, message, location.locationId));
}

async function exactPath(
  projectRoot: string,
  segments: readonly string[],
  location: Location,
  pointer: string,
  budget: LocationWalkBudget,
  counters: LocationWalkCounters,
): Promise<string> {
  let current = projectRoot;
  for (let index = 0; index < segments.length; index += 1) {
    const names = await readDirectoryNames(current, location, pointer, budget, counters);
    const segment = segments[index]!;
    if (!names.includes(segment)) {
      if (names.some((name) => caseFoldPathSegment(name) === caseFoldPathSegment(segment))) {
        throw makeFailure('LOCATION_PATH_CASE_MISMATCH', pointer, 'Manifest 路径与文件系统中的实际名称大小写不一致。', location);
      }
      const error = new Error('missing') as NodeJS.ErrnoException;
      error.code = 'ENOENT';
      throw error;
    }
    const candidate = path.join(current, segment);
    let stats: Awaited<ReturnType<typeof fs.lstat>>;
    try {
      stats = await fs.lstat(candidate);
    } catch {
      throw makeFailure('LOCATION_READ_FAILED', pointer, '无法检查 Location 路径。', location);
    }
    let real: string;
    try {
      real = await fs.realpath(candidate);
    } catch {
      throw makeFailure(stats.isSymbolicLink() ? 'LOCATION_BROKEN_SYMLINK' : 'LOCATION_READ_FAILED', pointer, '无法解析 Location 路径的真实位置。', location);
    }
    if (!isPathWithin(projectRoot, real)) {
      throw makeFailure('LOCATION_PATH_ESCAPE', pointer, 'Location 路径不能通过符号链接逃出 Project root。', location);
    }
    current = real;
    if (index < segments.length - 1) {
      let currentStats: Awaited<ReturnType<typeof fs.stat>>;
      try {
        currentStats = await fs.stat(current);
      } catch {
        throw makeFailure('LOCATION_READ_FAILED', pointer, '无法检查 Location 路径。', location);
      }
      if (!currentStats.isDirectory()) {
        throw makeFailure('LOCATION_PATH_NOT_FILE_OR_DIRECTORY', pointer, 'Location 路径的中间部分不是目录。', location);
      }
    }
  }
  return current;
}

export async function walkProjectLocation(
  projectRoot: string,
  location: Location,
  locationIndex: number,
  budget: LocationWalkBudget,
  counters: LocationWalkCounters,
  include: readonly PortableGlob[],
  exclude: readonly PortableGlob[],
  excludedProjectRoots: readonly string[],
): Promise<{ location: ResolvedLocation; diagnostics: Diagnostic[] }> {
  const pointer = '/locations/' + locationIndex;
  const parsed = parseProjectRelativePath(location.path, location.kind === 'workspace-root');
  if (parsed === undefined) {
    throw makeFailure('INVALID_LOCATION_PATH', pointer + '/path', 'Location.path 必须是规范化的 POSIX 相对路径。', location);
  }
  if (location.path === '.' && location.kind !== 'workspace-root') {
    throw makeFailure('INVALID_LOCATION_PATH', pointer + '/path', '只有 workspace-root Location 可以指向 Project root。', location);
  }

  const absolutePath = toNativePath(projectRoot, parsed.segments);
  let candidate: string;
  try {
    candidate = await exactPath(projectRoot, parsed.segments, location, pointer + '/path', budget, counters);
  } catch (error) {
    if (errorCode(error) === 'ENOENT') {
      const severity = location.required ? 'error' : 'warning';
      const code = location.required ? 'LOCATION_REQUIRED_MISSING' : 'LOCATION_OPTIONAL_MISSING';
      const item = diagnostic(code, severity, pointer + '/path', location.required
        ? '必需的 Location 路径不存在。'
        : '可选的 Location 路径不存在。', location.locationId);
      if (location.required) throw new WalkFailure(item);
      return {
        location: {
          locationId: location.locationId,
          kind: location.kind,
          required: location.required,
          path: location.path,
          absolutePath,
          status: 'missing',
          files: [],
        },
        diagnostics: [item],
      };
    }
    if (error instanceof WalkFailure && error.diagnostic.code === 'LOCATION_READ_FAILED' && !location.required) {
      const item = diagnostic('LOCATION_READ_FAILED', 'warning', pointer + '/path', '无法访问可选 Location 的父目录。', location.locationId);
      return {
        location: {
          locationId: location.locationId,
          kind: location.kind,
          required: location.required,
          path: location.path,
          absolutePath,
          status: 'unavailable',
          files: [],
        },
        diagnostics: [item],
      };
    }
    throw error;
  }

  let realRoot: string;
  let rootStats: Awaited<ReturnType<typeof fs.stat>>;
  try {
    realRoot = await fs.realpath(candidate);
    rootStats = await fs.stat(realRoot);
  } catch {
    const severity = location.required ? 'error' : 'warning';
    const item = diagnostic('LOCATION_READ_FAILED', severity, pointer + '/path', '无法访问 Location 路径。', location.locationId);
    if (location.required) throw new WalkFailure(item);
    return {
      location: {
        locationId: location.locationId,
        kind: location.kind,
        required: location.required,
        path: location.path,
        absolutePath,
        status: 'unavailable',
        files: [],
      },
      diagnostics: [item],
    };
  }
  if (!isPathWithin(projectRoot, realRoot)) {
    throw makeFailure('LOCATION_PATH_ESCAPE', pointer + '/path', 'Location 的真实路径必须位于 Project root 内。', location);
  }
  if (excludedProjectRoots.some((excludedRoot) => isPathWithin(excludedRoot, realRoot))) {
    throw makeFailure('LOCATION_EXCLUDED_ROOT', pointer + '/path', 'Location 根目录属于另一个已声明 Project，不能由当前 Project 扫描。', location);
  }
  if (!rootStats.isFile() && !rootStats.isDirectory()) {
    throw makeFailure('LOCATION_PATH_NOT_FILE_OR_DIRECTORY', pointer + '/path', 'Location 必须指向普通文件或目录。', location);
  }

  const files: ResolvedLocationFile[] = [];
  const diagnostics: Diagnostic[] = [];
  const visitedDirectories = new Set<string>();
  const ancestors = new Set<string>();
  if (rootStats.isDirectory()) {
    visitedDirectories.add(realRoot);
    ancestors.add(realRoot);
  }

  const addFile = async (logicalPath: string, matchPath: string, physicalPath: string, pointerForEntry: string): Promise<void> => {
    if (!matchesLocationPatterns(matchPath, include, exclude)) return;
    let realFile: string;
    let stats: Awaited<ReturnType<typeof fs.stat>>;
    try {
      realFile = await fs.realpath(physicalPath);
      if (excludedProjectRoots.some((excludedRoot) => isPathWithin(excludedRoot, realFile))) return;
      stats = await fs.stat(realFile);
    } catch {
      throw makeFailure('LOCATION_READ_FAILED', pointerForEntry, '无法检查已匹配的文件。', location);
    }
    if (!isPathWithin(projectRoot, realFile) || !isPathWithin(realRoot, realFile)) {
      throw makeFailure('LOCATION_SYMLINK_ESCAPE', pointerForEntry, '文件符号链接不能逃出 Project root 或所属 Location。', location);
    }
    if (!stats.isFile()) {
      throw makeFailure('LOCATION_PATH_NOT_FILE_OR_DIRECTORY', pointerForEntry, 'Glob 匹配项不是普通文件。', location);
    }
    counters.files += 1;
    counters.bytes += stats.size;
    if (counters.files > budget.maxFiles || counters.bytes > budget.maxBytes) {
      throw makeFailure('LOCATION_RESOLUTION_BUDGET_EXCEEDED', pointer, 'Location 解析超过调用者提供的文件数量或字节预算。', location);
    }
    const absolute = toNativePath(projectRoot, logicalPath.split('/'));
    files.push({
      relativePath: logicalPath,
      absolutePath: absolute,
      realPath: realFile,
      sizeBytes: stats.size,
    });
  };

  const visitDirectory = async (
    realDirectory: string,
    projectLogicalDirectory: string,
    locationRelativeDirectory: string,
    depth: number,
  ): Promise<void> => {
    const names = await readDirectoryNames(realDirectory, location, pointer, budget, counters);
    for (const name of names) {
      if (name.includes(String.fromCharCode(92)) || name.includes(String.fromCharCode(0))) {
        throw makeFailure('LOCATION_UNPORTABLE_ENTRY_NAME', pointer, '文件名包含不能安全表示为跨平台 POSIX 路径的字符。', location);
      }
      counters.entries += 1;
      if (counters.entries > budget.maxEntries) {
        throw makeFailure('LOCATION_RESOLUTION_BUDGET_EXCEEDED', pointer, 'Location 解析超过调用者提供的目录项预算。', location);
      }
      const childDepth = depth + 1;
      if (childDepth > budget.maxDepth) {
        throw makeFailure('LOCATION_RESOLUTION_BUDGET_EXCEEDED', pointer, 'Location 解析超过调用者提供的目录深度预算。', location);
      }
      const logicalPath = posixJoin(projectLogicalDirectory, name);
      const matchPath = posixJoin(locationRelativeDirectory, name);
      const physicalPath = path.join(realDirectory, name);
      let childStats: Awaited<ReturnType<typeof fs.lstat>>;
      try {
        childStats = await fs.lstat(physicalPath);
      } catch {
        throw makeFailure('LOCATION_READ_FAILED', pointer, '无法检查 Location 目录项。', location);
      }

      let realChild = physicalPath;
      const followedSymlink = childStats.isSymbolicLink();
      if (followedSymlink && exclude.some((pattern) => pattern.matches(matchPath))) {
        continue;
      }
      if (followedSymlink) {
        try {
          realChild = await fs.realpath(physicalPath);
        } catch {
          throw makeFailure('LOCATION_BROKEN_SYMLINK', pointer, 'Location 中存在断开的符号链接。', location);
        }
        if (excludedProjectRoots.some((excludedRoot) => isPathWithin(excludedRoot, realChild))) continue;
        if (!isPathWithin(projectRoot, realChild) || !isPathWithin(realRoot, realChild)) {
          throw makeFailure('LOCATION_SYMLINK_ESCAPE', pointer, '符号链接不能逃出 Project root 或所属 Location。', location);
        }
        try {
          childStats = await fs.stat(realChild);
        } catch {
          throw makeFailure('LOCATION_BROKEN_SYMLINK', pointer, 'Location 中存在无法解析的符号链接。', location);
        }
      }

      if (childStats.isDirectory()) {
        if (exclude.some((pattern) => pattern.matches(matchPath))) continue;
        if (!followedSymlink) {
          try {
            realChild = await fs.realpath(physicalPath);
          } catch {
            throw makeFailure('LOCATION_READ_FAILED', pointer, '无法解析目录的真实位置。', location);
          }
          if (excludedProjectRoots.some((excludedRoot) => isPathWithin(excludedRoot, realChild))) continue;
          if (!isPathWithin(projectRoot, realChild) || !isPathWithin(realRoot, realChild)) {
            throw makeFailure('LOCATION_SYMLINK_ESCAPE', pointer, '目录真实路径不能逃出 Project root 或所属 Location。', location);
          }
        }
        if (ancestors.has(realChild)) {
          throw makeFailure('LOCATION_SYMLINK_CYCLE', pointer, 'Location 目录中存在符号链接循环。', location);
        }
        if (visitedDirectories.has(realChild)) {
          diagnostics.push(diagnostic('LOCATION_SYMLINK_ALIAS', 'warning', pointer, '同一真实目录通过多个路径重复引用，已跳过重复遍历。', location.locationId));
          continue;
        }
        visitedDirectories.add(realChild);
        ancestors.add(realChild);
        await visitDirectory(realChild, logicalPath, matchPath, childDepth);
        ancestors.delete(realChild);
      } else if (childStats.isFile()) {
        await addFile(logicalPath, matchPath, realChild, pointer);
      } else {
        throw makeFailure('LOCATION_PATH_NOT_FILE_OR_DIRECTORY', pointer, 'Location 中包含非普通文件或目录的文件系统对象。', location);
      }
    }
  };

  try {
    if (rootStats.isFile()) {
      const basename = parsed.segments.at(-1) ?? path.basename(location.path);
      const matchPath = basename;
      if (matchesLocationPatterns(matchPath, include, exclude)) {
        await addFile(location.path, basename, realRoot, pointer + '/path');
      }
    } else {
      await visitDirectory(realRoot, location.path === '.' ? '' : location.path, '', 0);
    }
  } catch (error) {
    if (error instanceof WalkFailure && error.diagnostic.code !== 'LOCATION_READ_FAILED') throw error;
    const item = diagnostic('LOCATION_READ_FAILED', location.required ? 'error' : 'warning', pointer, 'Location 遍历未能完整完成。', location.locationId);
    if (location.required) throw new WalkFailure(item);
    return {
      location: {
        locationId: location.locationId,
        kind: location.kind,
        required: location.required,
        path: location.path,
        absolutePath,
        realPath: realRoot,
        entryType: rootStats.isFile() ? 'file' : 'directory',
        status: 'unavailable',
        files: [],
      },
      diagnostics: [...diagnostics, item],
    };
  }

  if (include.length > 0 && files.length === 0) {
    const severity = location.required ? 'error' : 'warning';
    const item = diagnostic('LOCATION_NO_MATCH', severity, pointer + '/include', 'Location 存在，但没有文件匹配 include 规则。', location.locationId);
    if (location.required) throw new WalkFailure(item);
    diagnostics.push(item);
  }

  files.sort((a, b) => a.relativePath < b.relativePath ? -1 : a.relativePath > b.relativePath ? 1 : 0);
  return {
    location: {
      locationId: location.locationId,
      kind: location.kind,
      required: location.required,
      path: location.path,
      absolutePath,
      realPath: realRoot,
      entryType: rootStats.isFile() ? 'file' : 'directory',
      status: 'resolved',
      files,
    },
    diagnostics,
  };
}
