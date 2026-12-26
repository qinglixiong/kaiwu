import fs from 'node:fs/promises';
import path from 'node:path';
import type { Diagnostic, Result } from '../../../shared/types/index.js';
import type { ProjectManifest, WorkspaceManifest } from '../../types/index.js';
import { analyzeProjectManifest } from '../core/analyze.ts';
import { parseProjectManifest } from '../core/parse.ts';
import { validateProjectManifest } from '../core/validate.ts';
import {
  analyzeWorkspaceManifest,
  parseWorkspaceManifest,
  validateWorkspaceManifest,
  type WorkspaceProjectMembership,
} from '../core/workspace-manifest.ts';
import {
  resolveWorkspaceMemberPath,
  WorkspacePathFailure,
} from './workspace-path.ts';
import { buildWorkspaceGraph, type WorkspaceGraph } from '../core/workspace-graph.ts';
import type { ProjectGraph } from '../core/graph.ts';
import { isPathWithin } from './location-path.ts';
import {
  consumeBudget,
  createBudgetUsage,
  isBudgetUsageValid,
  type BudgetUsage,
  type WorkspaceResolutionBudget,
} from '../core/budget.ts';

export type { WorkspaceResolutionBudget } from '../core/budget.ts';

export interface ResolvedWorkspaceMember {
  readonly memberId: string;
  readonly kind: 'project' | 'engineering-package';
  readonly projectId: string;
  readonly packageId?: string;
  readonly projectRootRelativePath: string;
  readonly projectIndex: number;
}

export interface ResolvedWorkspaceProject {
  readonly projectId: string;
  readonly name: string;
  readonly kind: ProjectManifest['kind'];
  readonly rootPath: string;
  readonly rootRelativePath: string;
  readonly repositoryPin?: NonNullable<WorkspaceProjectMembership['repository']>;
  readonly manifest: ProjectManifest;
  readonly graph: ProjectGraph;
}

export interface ResolvedWorkspace {
  readonly workspaceId: string;
  readonly name: string;
  readonly workspaceRoot: string;
  readonly members: readonly ResolvedWorkspaceMember[];
  readonly projects: readonly ResolvedWorkspaceProject[];
  readonly graph: WorkspaceGraph;
}


function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function memberIndex(pointer: string | undefined): number | undefined {
  if (!pointer?.startsWith('/members/')) return undefined;
  const segment = pointer.slice('/members/'.length).split('/', 1)[0] ?? '';
  if (segment.length === 0 || !segment.split('').every((character) => character >= '0' && character <= '9')) {
    return undefined;
  }
  const index = Number(segment);
  return Number.isSafeInteger(index) ? index : undefined;
}

function sortDiagnostics(diagnostics: Diagnostic[]): Diagnostic[] {
  return diagnostics.sort((a, b) => {
    const aIndex = memberIndex(a.pointer);
    const bIndex = memberIndex(b.pointer);
    const memberOrder = aIndex !== undefined && bIndex !== undefined ? aIndex - bIndex : 0;
    return memberOrder
      || compareText(a.pointer ?? '', b.pointer ?? '')
      || compareText(a.code, b.code)
      || compareText(a.message, b.message)
      || compareText(a.subjectRef ?? '', b.subjectRef ?? '');
  });
}

function deepFreeze<T>(value: T): T {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return value;
  for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  return Object.freeze(value);
}

function validBudget(budget: WorkspaceResolutionBudget): boolean {
  return Number.isSafeInteger(budget.maxMembers) && budget.maxMembers > 0
    && Number.isSafeInteger(budget.maxProjects) && budget.maxProjects > 0
    && Number.isSafeInteger(budget.maxPathEntries) && budget.maxPathEntries > 0
    && Number.isSafeInteger(budget.maxManifestBytes) && budget.maxManifestBytes > 0;
}

function addDiagnostic(
  diagnostics: Diagnostic[],
  code: string,
  severity: 'error' | 'warning',
  message: string,
  pointer?: string,
  subjectRef?: string,
): void {
  diagnostics.push({
    code,
    severity,
    message,
    ...(pointer === undefined ? {} : { pointer }),
    ...(subjectRef === undefined ? {} : { subjectRef }),
  });
}

/** Real roots of every declared Project, usable as the Step 2C Location isolation boundary. */
export function projectRootExclusions(
  resolved: ResolvedWorkspace,
  options: { readonly exceptProjectId?: string } = {},
): readonly string[] {
  return resolved.projects
    .filter((project) => project.projectId !== options.exceptProjectId)
    .map((project) => project.rootPath)
    .sort();
}

async function readManifestFile(
  candidate: string,
  boundaryRoot: string,
  usage: BudgetUsage,
  limits: WorkspaceResolutionBudget,
  codes: { missing: string; readFailed: string; pathEscape: string },
): Promise<string> {
  let realFile: string;
  let stats: Awaited<ReturnType<typeof fs.stat>>;
  try {
    realFile = await fs.realpath(candidate);
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
    if (code === 'ENOENT') throw new Error(codes.missing);
    throw new Error(codes.readFailed);
  }
  if (!isPathWithin(boundaryRoot, realFile)) throw new Error(codes.pathEscape);
  let handle: Awaited<ReturnType<typeof fs.open>>;
  try {
    handle = await fs.open(realFile, 'r');
  } catch {
    throw new Error(codes.readFailed);
  }
  try {
    stats = await handle.stat();
    if (!stats.isFile()) throw new Error(codes.readFailed);
    if (!Number.isSafeInteger(stats.size) || stats.size < 0
      || !consumeBudget(usage, 'manifestBytes', stats.size, limits.maxManifestBytes)) {
      throw new Error('WORKSPACE_RESOLUTION_BUDGET_EXCEEDED');
    }
    const bytes = Buffer.alloc(stats.size);
    let offset = 0;
    while (offset < bytes.length) {
      const read = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (read.bytesRead === 0) throw new Error(codes.readFailed);
      offset += read.bytesRead;
    }
    return bytes.toString('utf8');
  } catch (error) {
    if (error instanceof Error && (
      error.message === codes.readFailed
      || error.message === 'WORKSPACE_RESOLUTION_BUDGET_EXCEEDED'
    )) throw error;
    throw new Error(codes.readFailed);
  } finally {
    await handle.close().catch(() => undefined);
  }
}

interface WorkspaceMemberEntry {
  readonly member: WorkspaceManifest['members'][number];
  readonly index: number;
}

function membersForProject(manifest: WorkspaceManifest, projectId: string): WorkspaceMemberEntry[] {
  return manifest.members.flatMap((member, index) =>
    member.ref.projectId === projectId ? [{ member, index }] : []);
}

function addMemberDiagnostics(
  diagnostics: Diagnostic[],
  members: readonly WorkspaceMemberEntry[],
  code: string,
  severity: 'error' | 'warning',
  message: string,
  suffix: string,
): void {
  for (const { member, index } of members) {
    addDiagnostic(diagnostics, code, severity, message, '/members/' + index + suffix, member.memberId);
  }
}

function repositoryPinDiagnostics(
  pin: WorkspaceProjectMembership['repository'],
  manifest: ProjectManifest,
  pointer: string,
  subjectRef: string,
  diagnostics: Diagnostic[],
): void {
  if (pin === undefined) return;
  if (manifest.repository === undefined) {
    addDiagnostic(
      diagnostics,
      'WORKSPACE_REPOSITORY_PIN_UNVERIFIED',
      'warning',
      'Workspace 声明了 repository pin，但 Project Manifest 未声明 repository，无法进行声明一致性核对。',
      pointer,
      subjectRef,
    );
    return;
  }
  if (manifest.repository.canonicalUrl !== pin.canonicalUrl) {
    addDiagnostic(
      diagnostics,
      'WORKSPACE_REPOSITORY_PIN_MISMATCH',
      'error',
      'Workspace repository pin 与 Project Manifest 的 canonicalUrl 不一致。',
      pointer,
      subjectRef,
    );
    return;
  }
  if (manifest.repository.observedCommit === undefined) {
    addDiagnostic(
      diagnostics,
      'WORKSPACE_REPOSITORY_PIN_UNVERIFIED',
      'warning',
      'Project Manifest 未声明 observedCommit；本步骤不读取 Git checkout 状态。',
      pointer,
      subjectRef,
    );
  } else if (manifest.repository.observedCommit !== pin.commit) {
    addDiagnostic(
      diagnostics,
      'WORKSPACE_REPOSITORY_PIN_MISMATCH',
      'error',
      'Workspace repository pin 与 Project Manifest 的 observedCommit 不一致。',
      pointer,
      subjectRef,
    );
  }
}

function repositoryPinsEqual(
  a: NonNullable<WorkspaceProjectMembership['repository']>,
  b: NonNullable<WorkspaceProjectMembership['repository']>,
): boolean {
  return a.canonicalUrl === b.canonicalUrl && a.commit === b.commit;
}

function validateDependencyPins(
  projects: readonly ResolvedWorkspaceProject[],
  diagnostics: Diagnostic[],
): void {
  const byId = new Map(projects.map((project) => [project.projectId, project]));
  for (const source of projects) {
    source.manifest.modules.forEach((module, moduleIndex) => {
      module.dependencies.forEach((dependency, dependencyIndex) => {
        if (dependency.target.kind !== 'project-module') return;
        const target = byId.get(dependency.target.projectId);
        if (target === undefined) return;
        const pointer = '/modules/' + moduleIndex + '/dependencies/' + dependencyIndex + '/target/repository';
        const pin = dependency.target.repository;
        if (target.repositoryPin !== undefined) {
          if (!repositoryPinsEqual(target.repositoryPin, pin)) {
            addDiagnostic(
              diagnostics,
              'WORKSPACE_REPOSITORY_PIN_MISMATCH',
              'error',
              '跨 Project dependency pin 与 Workspace member 的 repository pin 不一致。',
              pointer,
              target.projectId,
            );
          }
          return;
        }
        if (target.manifest.repository === undefined) {
          addDiagnostic(
            diagnostics,
            'WORKSPACE_REPOSITORY_PIN_UNVERIFIED',
            'warning',
            '跨 Project dependency 带有 repository pin，但 Workspace 目标 Project 未声明 repository。',
            pointer,
            target.projectId,
          );
          return;
        }
        if (target.manifest.repository.canonicalUrl !== pin.canonicalUrl) {
          addDiagnostic(
            diagnostics,
            'WORKSPACE_REPOSITORY_PIN_MISMATCH',
            'error',
            '跨 Project dependency repository pin 与目标 Project canonicalUrl 不一致。',
            pointer,
            target.projectId,
          );
          return;
        }
        if (target.manifest.repository.observedCommit === undefined) {
          addDiagnostic(
            diagnostics,
            'WORKSPACE_REPOSITORY_PIN_UNVERIFIED',
            'warning',
            '目标 Project 未声明 observedCommit；本步骤不读取 Git checkout 状态。',
            pointer,
            target.projectId,
          );
        } else if (target.manifest.repository.observedCommit !== pin.commit) {
          addDiagnostic(
            diagnostics,
            'WORKSPACE_REPOSITORY_PIN_MISMATCH',
            'error',
            '跨 Project dependency repository pin 与目标 Project observedCommit 不一致。',
            pointer,
            target.projectId,
          );
        }
      });
    });
  }
}

function workspaceFailure<T>(diagnostics: Diagnostic[]): Result<T> {
  return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
}

/** Load the fixed Workspace manifest and all unique Project manifests, then resolve the in-Workspace graph. */
/** Optional collaborators for one Workspace resolution run. */
export interface ResolveWorkspaceOptions {
  /** Usage accounting shared with other resolvers so no sub-process receives a fresh quota. */
  readonly usage?: BudgetUsage;
}

export async function resolveWorkspace(
  workspaceRoot: string,
  budget: WorkspaceResolutionBudget,
  options: ResolveWorkspaceOptions = {},
): Promise<Result<ResolvedWorkspace>> {
  if (!path.isAbsolute(workspaceRoot)) {
    return {
      ok: false,
      diagnostics: [{ code: 'WORKSPACE_ROOT_NOT_ABSOLUTE', severity: 'error', message: 'Workspace root 必须是绝对路径。' }],
    };
  }
  if (typeof budget !== 'object' || budget === null) {
    return {
      ok: false,
      diagnostics: [{ code: 'WORKSPACE_RESOLUTION_BUDGET_INVALID', severity: 'error', message: 'Workspace 解析预算必须是显式、有限且有效的整数。' }],
    };
  }
  const limits = Object.freeze({ ...budget });
  if (!validBudget(limits)) {
    return {
      ok: false,
      diagnostics: [{ code: 'WORKSPACE_RESOLUTION_BUDGET_INVALID', severity: 'error', message: 'Workspace 解析预算必须是显式、有限且有效的整数。' }],
    };
  }
  if (typeof options !== 'object' || options === null) {
    return {
      ok: false,
      diagnostics: [{ code: 'WORKSPACE_RESOLUTION_BUDGET_INVALID', severity: 'error', message: 'Workspace resolution options 必须是对象。' }],
    };
  }
  const usage: BudgetUsage = options.usage ?? createBudgetUsage();
  if (!isBudgetUsageValid(usage)) {
    return {
      ok: false,
      diagnostics: [{ code: 'WORKSPACE_RESOLUTION_BUDGET_INVALID', severity: 'error', message: '共享预算使用计数必须是非负安全整数。' }],
    };
  }

  let realWorkspaceRoot: string;
  try {
    realWorkspaceRoot = await fs.realpath(workspaceRoot);
    const stats = await fs.stat(realWorkspaceRoot);
    if (!stats.isDirectory()) throw new Error('not-directory');
  } catch {
    return {
      ok: false,
      diagnostics: [{ code: 'WORKSPACE_ROOT_NOT_FOUND', severity: 'error', message: '指定的 Workspace root 不存在或不可访问。' }],
    };
  }

  const diagnostics: Diagnostic[] = [];
  let workspaceSource: string;
  try {
    workspaceSource = await readManifestFile(
      path.join(realWorkspaceRoot, 'kaiwu.workspace.json'),
      realWorkspaceRoot,
      usage,
      limits,
      {
        missing: 'WORKSPACE_MANIFEST_NOT_FOUND',
        readFailed: 'WORKSPACE_MANIFEST_READ_FAILED',
        pathEscape: 'WORKSPACE_MANIFEST_PATH_ESCAPE',
      },
    );
  } catch (error) {
    const code = error instanceof Error ? error.message : 'WORKSPACE_MANIFEST_READ_FAILED';
    return {
      ok: false,
      diagnostics: [{
        code,
        severity: 'error',
        message: code === 'WORKSPACE_MANIFEST_NOT_FOUND'
          ? 'Workspace root 中不存在 kaiwu.workspace.json。'
          : code === 'WORKSPACE_RESOLUTION_BUDGET_EXCEEDED'
            ? 'Workspace Manifest 与 Project Manifests 超过调用者提供的总字节预算。'
            : '无法安全读取 Workspace Manifest。',
      }],
    };
  }

  const parsedWorkspace = parseWorkspaceManifest(workspaceSource);
  if (!parsedWorkspace.ok) return parsedWorkspace;
  const validatedWorkspace = validateWorkspaceManifest(parsedWorkspace.value);
  if (!validatedWorkspace.ok) return validatedWorkspace;
  const workspace = validatedWorkspace.value;
  if (!consumeBudget(usage, 'members', workspace.members.length, limits.maxMembers)) {
    return {
      ok: false,
      diagnostics: [{ code: 'WORKSPACE_RESOLUTION_BUDGET_EXCEEDED', severity: 'error', pointer: '/members', message: 'Workspace members 超过调用者提供的数量预算。' }],
    };
  }

  const analyzedWorkspace = analyzeWorkspaceManifest(workspace);
  if (!analyzedWorkspace.ok) return analyzedWorkspace;
  const groups = analyzedWorkspace.value.projects;
  if (!consumeBudget(usage, 'projects', groups.length, limits.maxProjects)) {
    return {
      ok: false,
      diagnostics: [{ code: 'WORKSPACE_RESOLUTION_BUDGET_EXCEEDED', severity: 'error', pointer: '/members', message: 'Workspace unique Projects 超过调用者提供的数量预算。' }],
    };
  }

  const resolvedGroups: Array<{
    group: WorkspaceProjectMembership;
    members: readonly WorkspaceMemberEntry[];
    projectRoot: string;
  }> = [];
  const realRoots = new Map<string, string>();

  // Resolve every real Project root before reading any Project Manifest.
  for (const group of groups) {
    const memberEntries = membersForProject(workspace, group.projectId);
    let projectRoot: string;
    try {
      projectRoot = await resolveWorkspaceMemberPath(
        realWorkspaceRoot,
        group.path,
        usage,
        limits.maxPathEntries,
      );
    } catch (error) {
      const code = error instanceof WorkspacePathFailure ? error.code : 'WORKSPACE_MEMBER_PATH_READ_FAILED';
      addMemberDiagnostics(
        diagnostics,
        memberEntries,
        code,
        'error',
        code === 'WORKSPACE_MEMBER_PATH_NOT_FOUND'
          ? 'Workspace member 指向的 Project root 不存在。'
          : code === 'WORKSPACE_MEMBER_PATH_CASE_MISMATCH'
            ? 'Workspace member path 的大小写与文件系统实际名称不一致。'
            : code === 'WORKSPACE_MEMBER_PATH_ESCAPE'
              ? 'Workspace member path 不能通过符号链接逃出 Workspace root。'
              : code === 'WORKSPACE_RESOLUTION_BUDGET_EXCEEDED'
                ? 'Workspace path resolution 超过目录项预算。'
                : '无法安全解析 Workspace member path。',
        '/path',
      );
      break;
    }

    const previousProjectId = realRoots.get(projectRoot);
    if (previousProjectId !== undefined && previousProjectId !== group.projectId) {
      addMemberDiagnostics(
        diagnostics,
        memberEntries,
        'WORKSPACE_PROJECT_ROOT_ALIAS',
        'error',
        '不同 Project identity 不能指向同一个真实 Project root。',
        '/path',
      );
      break;
    }
    realRoots.set(projectRoot, group.projectId);
    resolvedGroups.push({ group, members: memberEntries, projectRoot });
  }

  if (diagnostics.some((item) => item.severity === 'error') || resolvedGroups.length !== groups.length) {
    return workspaceFailure<ResolvedWorkspace>(diagnostics);
  }

  const projects: ResolvedWorkspaceProject[] = [];
  for (const { group, members: memberEntries, projectRoot } of resolvedGroups) {
    let projectSource: string;
    try {
      projectSource = await readManifestFile(
        path.join(projectRoot, 'kaiwu.project.json'),
        projectRoot,
        usage,
        limits,
        {
          missing: 'WORKSPACE_PROJECT_MANIFEST_NOT_FOUND',
          readFailed: 'WORKSPACE_PROJECT_MANIFEST_READ_FAILED',
          pathEscape: 'WORKSPACE_PROJECT_MANIFEST_PATH_ESCAPE',
        },
      );
    } catch (error) {
      const code = error instanceof Error ? error.message : 'WORKSPACE_PROJECT_MANIFEST_READ_FAILED';
      addMemberDiagnostics(
        diagnostics,
        memberEntries,
        code,
        'error',
        code === 'WORKSPACE_RESOLUTION_BUDGET_EXCEEDED'
          ? 'Workspace 与 Project Manifests 超过调用者提供的总字节预算。'
          : code === 'WORKSPACE_PROJECT_MANIFEST_NOT_FOUND'
            ? 'Workspace member 的 Project root 中不存在 kaiwu.project.json。'
            : '无法安全读取 Project Manifest。',
        '/path',
      );
      break;
    }

    const parsedProject = parseProjectManifest(projectSource);
    if (!parsedProject.ok) {
      diagnostics.push(...parsedProject.diagnostics.map((item) => ({ ...item, subjectRef: group.projectId })));
      break;
    }
    const validatedProject = validateProjectManifest(parsedProject.value);
    if (!validatedProject.ok) {
      diagnostics.push(...validatedProject.diagnostics.map((item) => ({ ...item, subjectRef: group.projectId })));
      break;
    }
    const manifest = validatedProject.value;
    if (manifest.projectId !== group.projectId) {
      addMemberDiagnostics(
        diagnostics,
        memberEntries,
        'WORKSPACE_PROJECT_ID_MISMATCH',
        'error',
        'Workspace member ref.projectId 与实际 Project Manifest projectId 不一致。',
        '/ref/projectId',
      );
      break;
    }
    if (manifest.workspaceRef !== undefined && manifest.workspaceRef.workspaceId !== workspace.workspaceId) {
      addDiagnostic(
        diagnostics,
        'WORKSPACE_PROJECT_WORKSPACE_REF_MISMATCH',
        'error',
        'Project.workspaceRef.workspaceId 与当前 Workspace.workspaceId 不一致。',
        '/workspaceRef/workspaceId',
        group.projectId,
      );
      break;
    }

    for (const packageId of group.packageIds) {
      if (!manifest.packages.some((item) => item.packageId === packageId)) {
        const packageMembers = memberEntries.filter(({ member }) =>
          member.ref.kind === 'engineering-package' && member.ref.packageId === packageId);
        addMemberDiagnostics(
          diagnostics,
          packageMembers,
          'WORKSPACE_PACKAGE_NOT_FOUND',
          'error',
          'Workspace engineering-package member 引用的 Package 不存在于所属 Project。',
          '/ref/packageId',
        );
      }
    }

    for (const { member, index } of memberEntries) {
      if (member.ref.repository === undefined) continue;
      repositoryPinDiagnostics(
        member.ref.repository,
        manifest,
        '/members/' + index + '/ref/repository',
        member.memberId,
        diagnostics,
      );
    }

    const analyzedProject = analyzeProjectManifest(manifest);
    if (!analyzedProject.ok) {
      diagnostics.push(...analyzedProject.diagnostics.map((item) => ({ ...item, subjectRef: group.projectId })));
      break;
    }
    diagnostics.push(...analyzedProject.diagnostics.map((item) => ({ ...item, subjectRef: group.projectId })));

    projects.push({
      projectId: manifest.projectId,
      name: manifest.name,
      kind: manifest.kind,
      rootPath: projectRoot,
      rootRelativePath: group.path,
      ...(group.repository === undefined ? {} : { repositoryPin: group.repository }),
      manifest,
      graph: analyzedProject.value,
    });
  }

  if (diagnostics.some((item) => item.severity === 'error') || projects.length !== groups.length) {
    return workspaceFailure<ResolvedWorkspace>(diagnostics);
  }

  validateDependencyPins(projects, diagnostics);
  const graph = buildWorkspaceGraph(projects.map((project) => project.manifest));
  if (!graph.ok) diagnostics.push(...graph.diagnostics);
  else diagnostics.push(...graph.diagnostics);
  if (diagnostics.some((item) => item.severity === 'error') || !graph.ok) {
    return workspaceFailure<ResolvedWorkspace>(diagnostics);
  }

  const projectIndex = new Map(projects.map((project, index) => [project.projectId, index]));
  const members: ResolvedWorkspaceMember[] = workspace.members
    .map((member) => ({
      memberId: member.memberId,
      kind: member.ref.kind,
      projectId: member.ref.projectId,
      ...(member.ref.kind === 'engineering-package' ? { packageId: member.ref.packageId } : {}),
      projectRootRelativePath: member.path,
      projectIndex: projectIndex.get(member.ref.projectId)!,
    }))
    .sort((a, b) => compareText(a.memberId, b.memberId));

  const value: ResolvedWorkspace = deepFreeze({
    workspaceId: workspace.workspaceId,
    name: workspace.name,
    workspaceRoot: realWorkspaceRoot,
    members,
    projects,
    graph: graph.value,
  });
  return { ok: true, value, diagnostics: sortDiagnostics(diagnostics) };
}
