import fs from 'node:fs/promises';
import path from 'node:path';
import { isPathWithin, parseProjectRelativePath, toNativePath } from './location-path.ts';

export type WorkspacePathFailureCode =
  | 'INVALID_WORKSPACE_MEMBER_PATH'
  | 'WORKSPACE_MEMBER_PATH_NOT_FOUND'
  | 'WORKSPACE_MEMBER_PATH_CASE_MISMATCH'
  | 'WORKSPACE_MEMBER_PATH_CASE_COLLISION'
  | 'WORKSPACE_MEMBER_PATH_ESCAPE'
  | 'WORKSPACE_MEMBER_PATH_NOT_DIRECTORY'
  | 'WORKSPACE_MEMBER_PATH_READ_FAILED'
  | 'WORKSPACE_RESOLUTION_BUDGET_EXCEEDED';

export class WorkspacePathFailure extends Error {
  readonly code: WorkspacePathFailureCode;

  constructor(code: WorkspacePathFailureCode) {
    super(code);
    this.code = code;
  }
}

function foldName(value: string): string {
  return value.normalize('NFC').toLocaleLowerCase('en-US');
}

async function directoryNames(
  directory: string,
  counters: { pathEntries: number },
  maxPathEntries: number,
): Promise<string[]> {
  let handle: Awaited<ReturnType<typeof fs.opendir>>;
  try {
    handle = await fs.opendir(directory);
  } catch {
    throw new WorkspacePathFailure('WORKSPACE_MEMBER_PATH_READ_FAILED');
  }
  const names: string[] = [];
  try {
    for await (const entry of handle) {
      counters.pathEntries += 1;
      if (counters.pathEntries > maxPathEntries) {
        throw new WorkspacePathFailure('WORKSPACE_RESOLUTION_BUDGET_EXCEEDED');
      }
      names.push(entry.name);
    }
  } catch (error) {
    if (error instanceof WorkspacePathFailure) throw error;
    throw new WorkspacePathFailure('WORKSPACE_MEMBER_PATH_READ_FAILED');
  }
  names.sort();
  const folded = new Set<string>();
  for (const name of names) {
    const key = foldName(name);
    if (folded.has(key)) throw new WorkspacePathFailure('WORKSPACE_MEMBER_PATH_CASE_COLLISION');
    folded.add(key);
  }
  return names;
}

/** Resolve a Project root from a Workspace-relative POSIX path without following links outside the Workspace. */
export async function resolveWorkspaceMemberPath(
  workspaceRoot: string,
  value: string,
  counters: { pathEntries: number },
  maxPathEntries: number,
): Promise<string> {
  const parsed = parseProjectRelativePath(value, true);
  if (parsed === undefined) throw new WorkspacePathFailure('INVALID_WORKSPACE_MEMBER_PATH');
  let current = workspaceRoot;
  for (let index = 0; index < parsed.segments.length; index += 1) {
    const segment = parsed.segments[index]!;
    const names = await directoryNames(current, counters, maxPathEntries);
    if (!names.includes(segment)) {
      if (names.some((name) => foldName(name) === foldName(segment))) {
        throw new WorkspacePathFailure('WORKSPACE_MEMBER_PATH_CASE_MISMATCH');
      }
      throw new WorkspacePathFailure('WORKSPACE_MEMBER_PATH_NOT_FOUND');
    }
    const candidate = path.join(current, segment);
    let real: string;
    let stats: Awaited<ReturnType<typeof fs.stat>>;
    try {
      real = await fs.realpath(candidate);
      if (!isPathWithin(workspaceRoot, real)) throw new WorkspacePathFailure('WORKSPACE_MEMBER_PATH_ESCAPE');
      stats = await fs.stat(real);
    } catch (error) {
      if (error instanceof WorkspacePathFailure) throw error;
      throw new WorkspacePathFailure('WORKSPACE_MEMBER_PATH_READ_FAILED');
    }
    if (!stats.isDirectory()) throw new WorkspacePathFailure('WORKSPACE_MEMBER_PATH_NOT_DIRECTORY');
    current = real;
  }
  if (!isPathWithin(workspaceRoot, current)) throw new WorkspacePathFailure('WORKSPACE_MEMBER_PATH_ESCAPE');
  return current;
}

export function workspaceMemberNativePath(workspaceRoot: string, value: string): string {
  const parsed = parseProjectRelativePath(value, true);
  if (parsed === undefined) throw new WorkspacePathFailure('INVALID_WORKSPACE_MEMBER_PATH');
  return toNativePath(workspaceRoot, parsed.segments);
}
