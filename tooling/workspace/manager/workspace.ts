import fs from 'node:fs/promises';
import path from 'node:path';
import { managerPorts } from './ports/index.ts';
import type { ProjectManifest, WorkspaceManifest } from './ports/index.ts';
import { gitTopLevel } from './git.ts';
import { conflictError, failure, isErrno } from './errors.ts';
import {
  LOCAL_DESCRIPTOR_RELATIVE_PATH,
  LOCAL_DESCRIPTOR_SCHEMA,
  readJsonFile,
  removeFileIfExists,
  validateLocalDescriptor,
  writeJsonAtomic,
} from './manifests.ts';
import type { ExternalMemberKind, LocalExternalMember, LocalWorkspaceDescriptor } from './manifests.ts';
import {
  LOCAL_DESCRIPTOR_FILE,
  PROJECT_MANIFEST_FILE,
  WORKSPACE_MANIFEST_FILE,
  isWithin,
  pathEntryExists,
  realpathOrUndefined,
  relativePosix,
  resolveMemberPath,
  slugify,
  validateMemberId,
  validateSlug,
} from './paths.ts';

export type MemberScope = 'workspace' | 'external';
export type MemberKind = 'project' | 'engineering-package' | 'repository';

export interface EffectiveMember {
  readonly memberId: string;
  readonly scope: MemberScope;
  readonly kind: MemberKind;
  readonly projectId?: string;
  readonly packageId?: string;
  readonly path: string;
  readonly absolutePath: string;
  readonly description?: string;
}

export interface LoadedWorkspace {
  readonly workspaceId: string;
  readonly name: string;
  readonly rootPath: string;
  readonly sharedManifestPath: string;
  readonly localDescriptorPath: string;
  readonly shared: WorkspaceManifest | null;
  readonly local: LocalWorkspaceDescriptor;
  readonly members: readonly EffectiveMember[];
}

export interface InitializeWorkspaceOptions {
  readonly dir?: string;
  readonly name?: string;
  readonly cwd?: string;
  readonly dryRun?: boolean;
}

export interface InitializeWorkspaceResult {
  readonly workspaceId: string;
  readonly name: string;
  readonly rootPath: string;
  readonly sharedManifestPath: string;
  readonly localDescriptorPath: string;
  readonly created: boolean;
  readonly dryRun: boolean;
  readonly createdDirectories: readonly string[];
}

function sharedPath(root: string): string {
  return path.join(root, WORKSPACE_MANIFEST_FILE);
}

function localPath(root: string): string {
  return path.join(root, LOCAL_DESCRIPTOR_RELATIVE_PATH);
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function validateWorkspaceName(name: string): string {
  const clean = name.trim();
  if (!clean || /[\u0000-\u001f\u007f]/.test(clean)) {
    throw failure('WORKSPACE_NAME_INVALID', '工作区名称必须是非空可读文本，不能包含控制字符');
  }
  return clean;
}

function normalizeSharedManifest(shared: WorkspaceManifest): WorkspaceManifest {
  const copy = cloneJson(shared);
  const validated = managerPorts().projectContract.validateWorkspaceManifest(copy);
  if (!validated.ok) {
    throw failure('WORKSPACE_MANIFEST_INVALID', '工作区 Manifest 未通过契约校验：' + validated.diagnostics.map((item) => item.code).join(', '));
  }
  const analyzed = managerPorts().projectContract.analyzeWorkspaceManifest(validated.value);
  if (!analyzed.ok) {
    throw failure('WORKSPACE_MANIFEST_INVALID', '工作区 Manifest 成员关系校验失败：' + analyzed.diagnostics.map((item) => item.code).join(', '));
  }
  return validated.value;
}

function normalizeLocalDescriptor(local: LocalWorkspaceDescriptor): LocalWorkspaceDescriptor {
  return validateLocalDescriptor({
    ...local,
    externalMembers: local.externalMembers.map((member) => ({ ...member })),
  });
}

/** Load the effective workspace: portable kaiwu.workspace/1 plus machine-local external overlay. */
export async function loadWorkspace(root: string): Promise<LoadedWorkspace> {
  const realRoot = realpathOrUndefined(path.resolve(root));
  if (!realRoot) throw failure('WORKSPACE_NOT_FOUND', `工作区目录不存在：${root}`);
  const stat = await fs.stat(realRoot).catch(() => undefined);
  if (!stat?.isDirectory()) throw failure('WORKSPACE_NOT_FOUND', `工作区路径不是目录：${root}`);

  const sharedFile = sharedPath(realRoot);
  const localFile = localPath(realRoot);
  const sharedRaw = await readJsonFile(sharedFile);
  const localRaw = await readJsonFile(localFile);
  if (sharedRaw === undefined && localRaw === undefined) {
    throw failure('WORKSPACE_NOT_FOUND', `目录不是已初始化的 Kaiwu 工作区：${realRoot}（缺少 ${WORKSPACE_MANIFEST_FILE} 或 .kaiwu/workspace.local.json）`);
  }

  let shared: WorkspaceManifest | null = null;
  if (sharedRaw !== undefined) {
    const parsed = managerPorts().projectContract.parseWorkspaceManifest(JSON.stringify(sharedRaw));
    if (!parsed.ok) throw failure('WORKSPACE_MANIFEST_INVALID', parsed.diagnostics.map((item) => item.message).join('；'));
    const validated = managerPorts().projectContract.validateWorkspaceManifest(parsed.value);
    if (!validated.ok) {
      throw failure('WORKSPACE_MANIFEST_INVALID', '工作区 Manifest 未通过契约校验：' + validated.diagnostics.map((item) => `${item.code}@${item.pointer ?? '/'}`).join(', '));
    }
    const analyzed = managerPorts().projectContract.analyzeWorkspaceManifest(validated.value);
    if (!analyzed.ok) {
      throw failure('WORKSPACE_MANIFEST_INVALID', '工作区 Manifest 成员关系校验失败：' + analyzed.diagnostics.map((item) => `${item.code}@${item.pointer ?? '/'}`).join(', '));
    }
    shared = validated.value;
  }

  let local: LocalWorkspaceDescriptor;
  if (localRaw !== undefined) {
    local = validateLocalDescriptor(localRaw);
  } else if (shared !== null) {
    local = { schema: LOCAL_DESCRIPTOR_SCHEMA, workspaceId: shared.workspaceId, name: shared.name, externalMembers: [] };
  } else {
    throw failure('WORKSPACE_LOCAL_DESCRIPTOR_INVALID', '缺少本地工作区描述文件');
  }

  if (shared !== null && shared.workspaceId !== local.workspaceId) {
    throw failure('WORKSPACE_IDENTITY_MISMATCH', 'kaiwu.workspace.json 与 .kaiwu/workspace.local.json 的 workspaceId 不一致');
  }
  const workspaceId = shared?.workspaceId ?? local.workspaceId;
  const name = shared?.name ?? local.name;

  const members: EffectiveMember[] = [];
  const memberIds = new Set<string>();
  const projectIds = new Set<string>();
  for (const member of shared?.members ?? []) {
    if (memberIds.has(member.memberId)) {
      throw failure('WORKSPACE_MEMBER_ID_DUPLICATE', `工作区 memberId 重复：${member.memberId}`);
    }
    memberIds.add(member.memberId);
    if (member.ref.kind === 'project') projectIds.add(member.ref.projectId);
    members.push({
      memberId: member.memberId,
      scope: 'workspace',
      kind: member.ref.kind,
      projectId: member.ref.projectId,
      ...(member.ref.kind === 'engineering-package' ? { packageId: member.ref.packageId } : {}),
      path: member.path,
      absolutePath: path.resolve(realRoot, member.path),
    });
  }
  for (const member of local.externalMembers) {
    if (memberIds.has(member.memberId)) {
      throw failure('WORKSPACE_MEMBER_ID_DUPLICATE', `本地工作区 memberId 与共享成员冲突：${member.memberId}`);
    }
    memberIds.add(member.memberId);
    const absolutePath = resolveMemberPath(realRoot, member.path);
    if (isWithin(realRoot, absolutePath)) {
      throw failure('WORKSPACE_EXTERNAL_MEMBER_INSIDE_ROOT', `外部成员必须位于工作区根目录之外：${member.memberId} → ${member.path}`);
    }
    if (member.kind === 'project' && member.projectId !== undefined) {
      if (projectIds.has(member.projectId)) {
        throw failure('WORKSPACE_PROJECT_DUPLICATE', `同一项目不能在工作区中登记多次：${member.projectId}`);
      }
      projectIds.add(member.projectId);
    }
    members.push({
      memberId: member.memberId,
      scope: 'external',
      kind: member.kind,
      ...(member.projectId === undefined ? {} : { projectId: member.projectId }),
      path: member.path,
      absolutePath,
      ...(member.description === undefined ? {} : { description: member.description }),
    });
  }

  return {
    workspaceId,
    name,
    rootPath: realRoot,
    sharedManifestPath: sharedFile,
    localDescriptorPath: localFile,
    shared,
    local: { ...local, workspaceId, name },
    members,
  };
}

export function findWorkspaceRoot(startDir: string): string | undefined {
  let current = realpathOrUndefined(path.resolve(startDir)) ?? path.resolve(startDir);
  for (;;) {
    if (pathEntryExists(path.join(current, LOCAL_DESCRIPTOR_RELATIVE_PATH)) || pathEntryExists(path.join(current, WORKSPACE_MANIFEST_FILE))) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

export function resolveWorkspaceRoot(explicit: string | undefined, cwd: string): string {
  const requested = explicit ?? (process.env.KAIWU_WORKSPACE?.trim() || undefined);
  if (requested !== undefined) {
    const resolved = path.resolve(cwd, requested);
    const real = realpathOrUndefined(resolved);
    if (!real) throw failure('WORKSPACE_NOT_FOUND', `工作区目录不存在：${resolved}`);
    if (!pathEntryExists(path.join(real, LOCAL_DESCRIPTOR_RELATIVE_PATH)) && !pathEntryExists(path.join(real, WORKSPACE_MANIFEST_FILE))) {
      throw failure('WORKSPACE_NOT_FOUND', `目录不是已初始化的 Kaiwu 工作区：${real}`);
    }
    return real;
  }
  const found = findWorkspaceRoot(cwd);
  if (!found) throw failure('WORKSPACE_NOT_FOUND', '当前目录不在任何 Kaiwu 工作区内，请使用 --workspace <path> 或先执行 kaiwu workspace init');
  return found;
}

export async function initializeWorkspace(options: InitializeWorkspaceOptions = {}): Promise<InitializeWorkspaceResult> {
  const cwd = options.cwd ?? process.cwd();
  const target = path.resolve(cwd, options.dir ?? '.');
  const platformRootPath = managerPorts().host.platformRepoRoot();
  const platformRoot = platformRootPath === undefined ? undefined : realpathOrUndefined(platformRootPath);
  if (platformRoot && isWithin(platformRoot, target)) {
    throw failure('WORKSPACE_INSIDE_PLATFORM_REPO', `用户工作区不能初始化在 Kaiwu 平台仓库内：${target}`);
  }
  const existingReal = realpathOrUndefined(target);
  if (existingReal) {
    const stat = await fs.stat(existingReal);
    if (!stat.isDirectory()) throw failure('PATH_NOT_DIRECTORY', `工作区目标不是目录：${target}`);
    if (pathEntryExists(path.join(existingReal, LOCAL_DESCRIPTOR_RELATIVE_PATH)) || pathEntryExists(path.join(existingReal, WORKSPACE_MANIFEST_FILE))) {
      throw conflictError('WORKSPACE_ALREADY_EXISTS', `目录已经是 Kaiwu 工作区：${existingReal}`);
    }
    const entries = (await fs.readdir(existingReal)).filter((entry) => entry !== '.DS_Store');
    if (entries.length > 0) {
      throw conflictError('WORKSPACE_DIRECTORY_NOT_EMPTY', `工作区只能初始化到不存在或为空的目录；当前目录已有 ${entries.length} 个条目：${target}`, { entries: entries.slice(0, 10) });
    }
  } else {
    let probe = path.dirname(target);
    while (!pathEntryExists(probe)) {
      const parent = path.dirname(probe);
      if (parent === probe) break;
      probe = parent;
    }
    const realProbe = realpathOrUndefined(probe);
    if (!realProbe) throw failure('PATH_INVALID', `工作区路径的上级目录不可用：${target}`);
    const probeStat = await fs.stat(realProbe).catch(() => undefined);
    if (!probeStat?.isDirectory()) throw failure('PATH_INVALID', `工作区路径的上级不是目录：${probe}`);
  }
  const workspaceCheckStart = existingReal ?? path.dirname(target);
  let workspaceCheckProbe = workspaceCheckStart;
  while (!pathEntryExists(workspaceCheckProbe)) {
    const parent = path.dirname(workspaceCheckProbe);
    if (parent === workspaceCheckProbe) break;
    workspaceCheckProbe = parent;
  }
  const parentWorkspace = findWorkspaceRoot(workspaceCheckProbe);
  if (parentWorkspace !== undefined) {
    throw conflictError('WORKSPACE_NESTED', `不能在已有工作区内部再初始化工作区：${target} 位于 ${parentWorkspace}`);
  }

  const name = validateWorkspaceName(options.name ?? path.basename(target) ?? 'workspace');
  const workspaceId = managerPorts().projectContract.generateUuidV7();
  let rootPath: string;
  const missingRootChain: string[] = [];
  if (existingReal) {
    rootPath = existingReal;
  } else {
    let probe = path.dirname(target);
    while (!pathEntryExists(probe)) {
      missingRootChain.push(probe);
      probe = path.dirname(probe);
    }
    const realProbe = realpathOrUndefined(probe) as string;
    const rel = path.relative(probe, target);
    rootPath = path.join(realProbe, rel);
    missingRootChain.push(rootPath);
    missingRootChain.reverse();
  }
  const local: LocalWorkspaceDescriptor = { schema: LOCAL_DESCRIPTOR_SCHEMA, workspaceId, name, externalMembers: [] };
  const createdDirectories: string[] = [];
  if (options.dryRun) {
    return {
      workspaceId,
      name,
      rootPath,
      sharedManifestPath: sharedPath(rootPath),
      localDescriptorPath: localPath(rootPath),
      created: false,
      dryRun: true,
      createdDirectories,
    };
  }

  try {
    if (!existingReal) {
      await fs.mkdir(rootPath, { recursive: true });
      createdDirectories.push(...missingRootChain);
    }
    for (const directory of [path.join(rootPath, '.kaiwu'), path.join(rootPath, 'projects')]) {
      if (!pathEntryExists(directory)) {
        await fs.mkdir(directory, { recursive: false });
        createdDirectories.push(directory);
      }
    }
    await writeJsonAtomic(localPath(rootPath), local);
  } catch (error) {
    for (const directory of [...createdDirectories].reverse()) {
      await fs.rm(directory, { recursive: true, force: true }).catch(() => undefined);
    }
    throw error;
  }
  return {
    workspaceId,
    name,
    rootPath,
    sharedManifestPath: sharedPath(rootPath),
    localDescriptorPath: localPath(rootPath),
    created: true,
    dryRun: false,
    createdDirectories,
  };
}

function memberStoredPath(workspaceRoot: string, absolutePath: string): string {
  const relative = relativePosix(workspaceRoot, absolutePath);
  return path.isAbsolute(relative) ? absolutePath : relative;
}

export interface UpsertMemberOptions {
  readonly workspaceRoot: string;
  readonly projectPath: string;
  readonly memberId?: string;
  readonly relocate?: boolean;
  readonly as?: 'project' | 'repository';
  readonly description?: string;
}

export interface MemberMutationResult {
  readonly workspaceRoot: string;
  readonly changed: boolean;
  readonly member: EffectiveMember;
  readonly scope: MemberScope;
  readonly sharedManifestPath: string;
  readonly sharedManifestRemoved: boolean;
}

function effectiveFromMember(workspace: LoadedWorkspace, memberId: string, scope: MemberScope, kind: MemberKind, projectId: string | undefined, storedPath: string, description?: string): EffectiveMember {
  return {
    memberId,
    scope,
    kind,
    ...(projectId === undefined ? {} : { projectId }),
    path: storedPath,
    absolutePath: resolveMemberPath(workspace.rootPath, storedPath),
    ...(description === undefined ? {} : { description }),
  };
}

export async function upsertWorkspaceMember(options: UpsertMemberOptions): Promise<MemberMutationResult> {
  const workspace = await loadWorkspace(options.workspaceRoot);
  const requested = path.resolve(options.projectPath);
  const realProject = realpathOrUndefined(requested);
  if (!realProject) throw failure('PROJECT_NOT_FOUND', `项目路径不存在：${requested}`);
  const stat = await fs.stat(realProject);
  if (!stat.isDirectory()) throw failure('PROJECT_NOT_FOUND', `项目路径不是目录：${requested}`);

  const as = options.as ?? 'project';
  const inside = isWithin(workspace.rootPath, realProject);
  if (as === 'repository' && inside) {
    throw failure('REPOSITORY_MEMBER_MUST_BE_EXTERNAL', '非 Kaiwu 仓库只能登记为工作区外部成员；工作区内成员必须是带 kaiwu.project.json 的项目');
  }

  let projectId: string | undefined;
  if (as === 'project') {
    const loaded = await managerPorts().projectContract.loadProjectManifest(realProject);
    if (!loaded.ok) {
      throw failure('PROJECT_MANIFEST_INVALID', '项目 Manifest 缺失或未通过契约校验：' + loaded.diagnostics.map((item) => `${item.code}: ${item.message}`).join('；'), {
        projectPath: realProject,
        diagnostics: loaded.diagnostics,
      });
    }
    projectId = loaded.value.projectId;
  }

  const existingByProject = projectId === undefined
    ? undefined
    : workspace.members.find((member) => member.kind === 'project' && member.projectId === projectId);
  if (existingByProject !== undefined && realpathOrUndefined(existingByProject.absolutePath) === realProject) {
    return {
      workspaceRoot: workspace.rootPath,
      changed: false,
      member: existingByProject,
      scope: existingByProject.scope,
      sharedManifestPath: workspace.sharedManifestPath,
      sharedManifestRemoved: false,
    };
  }
  if (existingByProject !== undefined && options.relocate !== true) {
    throw conflictError('PROJECT_ALREADY_MEMBER', `该项目已登记在工作区中：${existingByProject.memberId} → ${existingByProject.path}；移动后请使用 workspace relocate`, {
      existingMemberId: existingByProject.memberId,
      existingPath: existingByProject.path,
      newPath: realProject,
    });
  }
  if (existingByProject !== undefined && options.relocate === true && options.memberId !== undefined && options.memberId !== existingByProject.memberId) {
    throw conflictError('MEMBER_ID_CONFLICT', `relocate 不能更改 memberId：${existingByProject.memberId}`, { existingMemberId: existingByProject.memberId });
  }

  const requestedMemberId = options.memberId ?? existingByProject?.memberId ?? slugify(path.basename(realProject));
  validateMemberId(requestedMemberId);
  const existingById = workspace.members.find((member) => member.memberId === requestedMemberId);
  if (existingById !== undefined && existingByProject?.memberId !== existingById.memberId) {
    throw conflictError('MEMBER_ID_CONFLICT', `memberId 已被其他成员占用：${requestedMemberId}`, { existingMemberId: requestedMemberId, existingPath: existingById.path });
  }
  const existingByPath = workspace.members.find((member) => realpathOrUndefined(member.absolutePath) === realProject);
  if (existingByPath !== undefined && existingByPath.memberId !== requestedMemberId) {
    throw conflictError('MEMBER_PATH_CONFLICT', `该路径已登记为其他成员：${existingByPath.memberId}`, { existingMemberId: existingByPath.memberId });
  }

  const storedPath = memberStoredPath(workspace.rootPath, realProject);
  const shared = workspace.shared === null ? null : cloneJson(workspace.shared);
  const local = cloneJson(workspace.local);
  let sharedRemoved = false;

  // Remove the old registration first when relocating across scope or path.
  if (existingByProject !== undefined) {
    if (shared !== null) shared.members = shared.members.filter((member) => member.memberId !== existingByProject.memberId);
    local.externalMembers = local.externalMembers.filter((member) => member.memberId !== existingByProject.memberId);
  }

  if (inside) {
    if (projectId === undefined) throw failure('PROJECT_ID_REQUIRED', '共享工作区成员必须声明 projectId');
    const nextShared: WorkspaceManifest = shared ?? {
      schema: 'kaiwu.workspace/1',
      workspaceId: workspace.workspaceId,
      name: workspace.name,
      members: [],
    };
    const relative = relativePosix(workspace.rootPath, realProject);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw failure('MEMBER_PATH_ESCAPE', `工作区成员路径不能逃出工作区根目录：${relative}`);
    }
    nextShared.members.push({
      memberId: requestedMemberId,
      ref: { kind: 'project', projectId },
      path: relative,
    });
    const validated = normalizeSharedManifest(nextShared);
    if (existingByProject?.scope === 'external') {
      const validatedLocal = normalizeLocalDescriptor(local);
      await writeJsonAtomic(workspace.localDescriptorPath, validatedLocal);
    }
    await writeJsonAtomic(workspace.sharedManifestPath, validated);
  } else {
    const external: LocalExternalMember = {
      memberId: requestedMemberId,
      kind: as as ExternalMemberKind,
      ...(projectId === undefined ? {} : { projectId }),
      path: storedPath,
      ...(options.description === undefined ? {} : { description: options.description }),
    };
    local.externalMembers.push(external);
    const validatedLocal = normalizeLocalDescriptor(local);
    if (shared !== null) {
      if (shared.members.length === 0) {
        sharedRemoved = await removeFileIfExists(workspace.sharedManifestPath);
      } else {
        const validatedShared = normalizeSharedManifest(shared);
        await writeJsonAtomic(workspace.sharedManifestPath, validatedShared);
      }
    }
    await writeJsonAtomic(workspace.localDescriptorPath, validatedLocal);
  }

  const scope: MemberScope = inside ? 'workspace' : 'external';
  const member = effectiveFromMember(workspace, requestedMemberId, scope, as === 'repository' ? 'repository' : 'project', projectId, storedPath, options.description);
  return {
    workspaceRoot: workspace.rootPath,
    changed: true,
    member,
    scope,
    sharedManifestPath: workspace.sharedManifestPath,
    sharedManifestRemoved: sharedRemoved,
  };
}

export interface RelocateMemberOptions {
  readonly workspaceRoot: string;
  readonly memberId: string;
  readonly newPath: string;
}

export async function relocateWorkspaceMember(options: RelocateMemberOptions): Promise<MemberMutationResult> {
  const workspace = await loadWorkspace(options.workspaceRoot);
  const existing = workspace.members.find((member) => member.memberId === options.memberId);
  if (existing === undefined) throw failure('MEMBER_NOT_FOUND', `工作区中不存在成员：${options.memberId}`);
  const requested = path.resolve(options.newPath);
  const realNew = realpathOrUndefined(requested);
  if (!realNew) throw failure('PROJECT_NOT_FOUND', `新路径不存在：${requested}`);
  if (existing.kind === 'repository') {
    return upsertWorkspaceMember({
      workspaceRoot: workspace.rootPath,
      projectPath: realNew,
      memberId: existing.memberId,
      relocate: true,
      as: 'repository',
      ...(existing.description === undefined ? {} : { description: existing.description }),
    });
  }
  const loaded = await managerPorts().projectContract.loadProjectManifest(realNew);
  if (!loaded.ok) {
    throw failure('PROJECT_MANIFEST_INVALID', '新路径不是有效的 Kaiwu 项目：' + loaded.diagnostics.map((item) => `${item.code}: ${item.message}`).join('；'), {
      newPath: realNew,
    });
  }
  if (loaded.value.projectId !== existing.projectId) {
    throw conflictError('RELOCATE_PROJECT_ID_MISMATCH', '新路径的项目 projectId 与待迁移成员不一致；移动后请保持原项目 Manifest 不变', {
      memberId: existing.memberId,
      expectedProjectId: existing.projectId,
      actualProjectId: loaded.value.projectId,
    });
  }
  return upsertWorkspaceMember({
    workspaceRoot: workspace.rootPath,
    projectPath: realNew,
    memberId: existing.memberId,
    relocate: true,
    as: 'project',
    ...(existing.description === undefined ? {} : { description: existing.description }),
  });
}

export interface RemoveMemberOptions {
  readonly workspaceRoot: string;
  readonly memberId: string;
}

export interface RemoveMemberResult {
  readonly workspaceRoot: string;
  readonly memberId: string;
  readonly removed: boolean;
  readonly sharedManifestRemoved: boolean;
}

export async function removeWorkspaceMember(options: RemoveMemberOptions): Promise<RemoveMemberResult> {
  const workspace = await loadWorkspace(options.workspaceRoot);
  const existing = workspace.members.find((member) => member.memberId === options.memberId);
  if (existing === undefined) {
    return { workspaceRoot: workspace.rootPath, memberId: options.memberId, removed: false, sharedManifestRemoved: false };
  }
  let sharedManifestRemoved = false;
  if (existing.scope === 'workspace' && workspace.shared !== null) {
    const shared = cloneJson(workspace.shared);
    shared.members = shared.members.filter((member) => member.memberId !== options.memberId);
    if (shared.members.length === 0) {
      sharedManifestRemoved = await removeFileIfExists(workspace.sharedManifestPath);
    } else {
      await writeJsonAtomic(workspace.sharedManifestPath, normalizeSharedManifest(shared));
    }
  }
  if (existing.scope === 'external') {
    const local = cloneJson(workspace.local);
    local.externalMembers = local.externalMembers.filter((member) => member.memberId !== options.memberId);
    await writeJsonAtomic(workspace.localDescriptorPath, normalizeLocalDescriptor(local));
  }
  return { workspaceRoot: workspace.rootPath, memberId: options.memberId, removed: true, sharedManifestRemoved };
}

export interface MemberDiagnostic {
  readonly code: string;
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly memberId?: string;
}

export interface WorkspaceMemberStatus {
  readonly memberId: string;
  readonly scope: MemberScope;
  readonly kind: MemberKind;
  readonly path: string;
  readonly absolutePath: string;
  readonly exists: boolean;
  readonly projectId?: string;
  readonly projectName?: string;
  readonly projectKind?: ProjectManifest['kind'];
  readonly git: 'root' | 'nested' | 'none' | 'missing';
  readonly diagnostics: readonly MemberDiagnostic[];
}

export interface WorkspaceStatus {
  readonly ok: boolean;
  readonly workspaceId: string;
  readonly name: string;
  readonly rootPath: string;
  readonly members: readonly WorkspaceMemberStatus[];
  readonly diagnostics: readonly MemberDiagnostic[];
}

export async function getWorkspaceStatus(root: string): Promise<WorkspaceStatus> {
  const workspace = await loadWorkspace(root);
  const diagnostics: MemberDiagnostic[] = [];
  const members: WorkspaceMemberStatus[] = [];

  for (const member of workspace.members) {
    const memberDiagnostics: MemberDiagnostic[] = [];
    const add = (code: string, severity: 'error' | 'warning', message: string): void => {
      memberDiagnostics.push({ code, severity, message, memberId: member.memberId });
    };
    const realMember = realpathOrUndefined(member.absolutePath);
    let exists = false;
    if (realMember !== undefined) {
      const stat = await fs.stat(realMember).catch(() => undefined);
      exists = stat?.isDirectory() === true;
    }
    if (!exists) {
      add('MEMBER_PATH_MISSING', 'error', `成员路径不存在或不是目录：${member.absolutePath}`);
      members.push({
        memberId: member.memberId,
        scope: member.scope,
        kind: member.kind,
        path: member.path,
        absolutePath: member.absolutePath,
        exists: false,
        ...(member.projectId === undefined ? {} : { projectId: member.projectId }),
        git: 'missing',
        diagnostics: memberDiagnostics,
      });
      diagnostics.push(...memberDiagnostics);
      continue;
    }

    const canonical = realMember as string;
    if (member.scope === 'workspace' && !isWithin(workspace.rootPath, canonical)) {
      add('MEMBER_PATH_ESCAPE', 'error', '共享工作区成员路径经符号链接解析后逃出工作区根目录');
    }

    let projectName: string | undefined;
    let projectKind: ProjectManifest['kind'] | undefined;
    let projectId = member.projectId;
    if (member.kind === 'project' || member.kind === 'engineering-package') {
      const loaded = await managerPorts().projectContract.loadProjectManifest(canonical);
      if (!loaded.ok) {
        add('MEMBER_PROJECT_MANIFEST_INVALID', 'error', '成员缺少有效的 kaiwu.project.json：' + loaded.diagnostics.map((item) => `${item.code}: ${item.message}`).join('；'));
      } else {
        projectName = loaded.value.name;
        projectKind = loaded.value.kind;
        projectId = loaded.value.projectId;
        if (member.projectId !== undefined && loaded.value.projectId !== member.projectId) {
          add('MEMBER_PROJECT_ID_MISMATCH', 'error', `成员声明的 projectId 与项目 Manifest 不一致：${member.projectId} ≠ ${loaded.value.projectId}`);
        }
        if (member.kind === 'engineering-package' && member.packageId !== undefined
          && !loaded.value.packages.some((pkg) => pkg.packageId === member.packageId)) {
          add('MEMBER_PACKAGE_NOT_FOUND', 'error', `成员引用的 Package 不存在于项目 Manifest：${member.packageId}`);
        }
      }
    }

    const top = gitTopLevel(canonical);
    let git: WorkspaceMemberStatus['git'] = 'none';
    if (top === canonical) {
      git = 'root';
    } else if (top !== null) {
      git = 'nested';
      if (member.kind === 'repository') {
        add('MEMBER_IN_PARENT_GIT_REPOSITORY', 'warning', `仓库成员位于父仓库 ${top} 内（repository 成员不要求独立 Git 根）`);
      } else {
        add('MEMBER_NESTED_GIT_REPOSITORY', 'error', `成员不是独立 Git 仓库根，而是位于仓库 ${top} 内；项目必须拥有自己的 Git 边界`);
      }
    } else {
      add('MEMBER_NOT_GIT_REPOSITORY', 'warning', '成员目录尚未初始化为独立 Git 仓库');
    }

    members.push({
      memberId: member.memberId,
      scope: member.scope,
      kind: member.kind,
      path: member.path,
      absolutePath: member.absolutePath,
      exists: true,
      ...(projectId === undefined ? {} : { projectId }),
      ...(projectName === undefined ? {} : { projectName }),
      ...(projectKind === undefined ? {} : { projectKind }),
      git,
      diagnostics: memberDiagnostics,
    });
    diagnostics.push(...memberDiagnostics);
  }

  return {
    ok: diagnostics.every((item) => item.severity !== 'error'),
    workspaceId: workspace.workspaceId,
    name: workspace.name,
    rootPath: workspace.rootPath,
    members,
    diagnostics,
  };
}

export interface WorkspaceListEntry extends EffectiveMember {
  readonly exists: boolean;
  readonly sharedManifestPresent: boolean;
}

export async function listWorkspaceMembers(root: string): Promise<{ workspaceId: string; name: string; rootPath: string; members: readonly WorkspaceListEntry[] }> {
  const workspace = await loadWorkspace(root);
  return {
    workspaceId: workspace.workspaceId,
    name: workspace.name,
    rootPath: workspace.rootPath,
    members: workspace.members.map((member) => ({
      ...member,
      exists: pathEntryExists(member.absolutePath),
      sharedManifestPresent: workspace.shared !== null,
    })),
  };
}

export { PROJECT_MANIFEST_FILE, LOCAL_DESCRIPTOR_FILE, isErrno };
