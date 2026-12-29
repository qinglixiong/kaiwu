import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { ManagerError, conflictError, failure, isErrno, usageError } from './errors.ts';
import { managerPorts } from './ports/index.ts';
import type { CreateProductResult, ProductProfileInfo } from './ports/index.ts';
import { gitInit, gitTopLevel, verifyGitRoot } from './git.ts';
import {
  PROJECT_MANIFEST_FILE,
  WORKSPACE_MANIFEST_FILE,
  isWithin,
  pathEntryExists,
  realpathOrUndefined,
  relativePosix,
  slugify,
  validateSlug,
} from './paths.ts';
import {
  loadWorkspace,
  resolveWorkspaceRoot,
  upsertWorkspaceMember,
} from './workspace.ts';
import type { LoadedWorkspace, MemberScope } from './workspace.ts';

export interface WorkspaceRegistration {
  readonly workspaceRoot: string;
  readonly workspaceId: string;
  readonly memberId: string;
  readonly scope: MemberScope;
  readonly sharedManifestPath: string;
}

export interface CreateProjectOptions {
  readonly name: string;
  readonly title?: string;
  readonly path?: string;
  readonly workspace?: string;
  readonly template?: string;
  readonly git?: boolean;
  readonly dryRun?: boolean;
  readonly cwd?: string;
  readonly allowNestedGit?: boolean;
}

export interface ProjectCreateResult {
  readonly projectId: string;
  readonly name: string;
  readonly title: string;
  readonly rootPath: string;
  readonly template: string;
  readonly templateId: string;
  readonly templateVersion: string;
  readonly projectKind: string;
  readonly gitInitialized: boolean;
  readonly files: readonly string[];
  readonly dryRun: boolean;
  readonly workspace?: WorkspaceRegistration;
}

export interface InitProjectOptions {
  readonly dir?: string;
  readonly name?: string;
  readonly title?: string;
  readonly workspace?: string;
  readonly template?: string;
  readonly git?: boolean;
  readonly dryRun?: boolean;
  readonly cwd?: string;
  readonly allowNestedGit?: boolean;
}

export interface CopyProjectOptions {
  readonly source: string;
  readonly name: string;
  readonly title?: string;
  readonly path?: string;
  readonly workspace?: string;
  readonly git?: boolean;
  readonly dryRun?: boolean;
  readonly cwd?: string;
  readonly allowNestedGit?: boolean;
}

export interface CopyProjectResult extends ProjectCreateResult {
  readonly copiedFiles: number;
  readonly skippedSymlinks: number;
  readonly skippedNonRegular: number;
  readonly sourceProjectId: string;
}

interface ResolvedWorkspaceTarget {
  readonly workspace: LoadedWorkspace | undefined;
  readonly target: string;
}

function cleanTitle(value: string): string {
  const title = value.trim();
  if (!title || /[\u0000-\u001f\u007f]/.test(title)) {
    throw new ManagerError('PROJECT_TITLE_INVALID', '项目标题必须是非空可读文本，不能包含控制字符', 2);
  }
  return title;
}

function profileFor(template: string): ProductProfileInfo {
  const profiles = managerPorts().templateCatalog.listProfiles();
  const profile = profiles.find((item) => item.kind === template);
  if (profile === undefined) {
    throw new ManagerError('TEMPLATE_UNKNOWN', `不支持的模板：${template}；可选：${profiles.map((item) => item.kind).join(' / ')}`, 2, {
      template,
      available: profiles.map((item) => item.kind),
    });
  }
  return profile;
}

async function optionalWorkspace(explicit: string | undefined, cwd: string): Promise<LoadedWorkspace | undefined> {
  if (explicit !== undefined) {
    const root = resolveWorkspaceRoot(explicit, cwd);
    return loadWorkspace(root);
  }
  // Running directly at a workspace root is an explicit-enough context to use that workspace.
  // Running inside a nested project directory never auto-registers; pass --workspace to be explicit.
  const localDescriptor = path.join(cwd, '.kaiwu', 'workspace.local.json');
  if (pathEntryExists(localDescriptor) || pathEntryExists(path.join(cwd, WORKSPACE_MANIFEST_FILE))) {
    return loadWorkspace(cwd);
  }
  return undefined;
}

function resolveTarget(cwd: string, name: string, pathOption: string | undefined, workspace: LoadedWorkspace | undefined): ResolvedWorkspaceTarget {
  if (pathOption !== undefined) {
    return { workspace, target: path.resolve(cwd, pathOption) };
  }
  if (workspace !== undefined) {
    return { workspace, target: path.join(workspace.rootPath, 'projects', name) };
  }
  return { workspace, target: path.join(cwd, name) };
}

async function preflightNewTarget(
  target: string,
  workspace: LoadedWorkspace | undefined,
  allowNestedGit: boolean,
): Promise<void> {
  const parent = path.dirname(target);
  if (pathEntryExists(target)) {
    throw conflictError('PROJECT_DIRECTORY_EXISTS', `目标目录已存在，拒绝覆盖：${target}`, { target });
  }

  let ancestor = parent;
  while (!pathEntryExists(ancestor)) {
    const next = path.dirname(ancestor);
    if (next === ancestor) break;
    ancestor = next;
  }
  const realAncestor = realpathOrUndefined(ancestor);
  if (!realAncestor) throw failure('PATH_INVALID', `目标路径的上级目录不可用：${ancestor}`);
  const ancestorStat = await fs.stat(realAncestor).catch(() => undefined);
  if (!ancestorStat?.isDirectory()) throw failure('PROJECT_PARENT_NOT_DIRECTORY', `目标路径的上级不是目录：${ancestor}`);
  const projected = path.join(realAncestor, path.relative(ancestor, target));
  const platformRootPath = managerPorts().host.platformRepoRoot();
  const platformRoot = platformRootPath === undefined ? undefined : realpathOrUndefined(platformRootPath);
  if (platformRoot && platformRootPath && (isWithin(platformRootPath, target) || isWithin(platformRoot, projected))) {
    throw failure('PROJECT_INSIDE_PLATFORM_REPO', `独立项目不能创建在 Kaiwu 平台仓库内：${target}`);
  }
  if (workspace !== undefined) {
    const realWorkspace = realpathOrUndefined(workspace.rootPath) as string;
    if (isWithin(workspace.rootPath, target) && !isWithin(realWorkspace, projected)) {
      throw failure('PROJECT_PATH_ESCAPE', `项目路径经符号链接解析后逃出工作区根目录：${target}`);
    }
  }
  const top = gitTopLevel(ancestor);
  const realWorkspace = workspace === undefined ? undefined : realpathOrUndefined(workspace.rootPath);
  if (top !== null && top !== realWorkspace && !allowNestedGit) {
    throw conflictError('NESTED_GIT_REPOSITORY', `目标位于另一个 Git 仓库内（${top}），会形成嵌套仓库；请换一个目录，或显式传入 --allow-nested-git`, {
      target,
      gitTopLevel: top,
    });
  }
}

function workspaceRef(workspace: LoadedWorkspace | undefined): { workspaceId: string } | undefined {
  return workspace === undefined ? undefined : { workspaceId: workspace.workspaceId };
}

function registrationOf(workspace: LoadedWorkspace | undefined, target: string, name: string): WorkspaceRegistration | undefined {
  if (workspace === undefined) return undefined;
  return {
    workspaceRoot: workspace.rootPath,
    workspaceId: workspace.workspaceId,
    memberId: name,
    scope: isWithin(workspace.rootPath, target) ? 'workspace' : 'external',
    sharedManifestPath: workspace.sharedManifestPath,
  };
}

function nearestExistingAncestor(candidate: string): string {
  let current = candidate;
  for (;;) {
    if (pathEntryExists(current)) return current;
    const next = path.dirname(current);
    if (next === current) return current;
    current = next;
  }
}

/** Create missing parent directories and return them deepest-first for rollback. */
async function ensureParentDirectories(parent: string): Promise<string[]> {
  const missing: string[] = [];
  let current = parent;
  while (!pathEntryExists(current)) {
    missing.push(current);
    const next = path.dirname(current);
    if (next === current) break;
    current = next;
  }
  if (missing.length > 0) {
    try {
      await fs.mkdir(parent, { recursive: true });
    } catch (error) {
      await removeCreatedParents(missing);
      throw failure('PROJECT_PARENT_CREATE_FAILED', `无法创建目标目录的上级目录：${parent}`, { cause: error instanceof Error ? error.message : String(error) });
    }
  }
  return missing;
}

async function removeCreatedParents(createdParents: readonly string[]): Promise<void> {
  for (const directory of createdParents) await fs.rmdir(directory).catch(() => undefined);
}

async function removeIfCreated(target: string, createdParents: readonly string[]): Promise<void> {
  await fs.rm(target, { recursive: true, force: true }).catch(() => undefined);
  await removeCreatedParents(createdParents);
}

export async function createManagedProject(options: CreateProjectOptions): Promise<ProjectCreateResult> {
  const cwd = options.cwd ?? process.cwd();
  const name = validateSlug(options.name);
  const title = cleanTitle(options.title ?? name);
  const template = options.template ?? 'node-service';
  const profile = profileFor(template);
  const workspace = await optionalWorkspace(options.workspace, cwd);
  const { target } = resolveTarget(cwd, name, options.path, workspace);
  await preflightNewTarget(target, workspace, options.allowNestedGit === true);
  const projectId = managerPorts().projectContract.generateUuidV7();
  const git = options.git !== false;
  const ref = workspaceRef(workspace);

  if (options.dryRun === true) {
    const ancestor = nearestExistingAncestor(path.dirname(target));
    const planOut = pathEntryExists(path.dirname(target)) ? target : path.join(ancestor, `.kaiwu-plan-${name}`);
    const plan = await managerPorts().templateCatalog.createProduct({
      id: name,
      title,
      out: planOut,
      kind: template,
      dryRun: true,
      projectId,
      ...(ref === undefined ? {} : { workspaceRef: ref }),
    });
    return {
      projectId,
      name,
      title,
      rootPath: target,
      template: plan.kind,
      templateId: plan.templateId,
      templateVersion: plan.templateVersion,
      projectKind: profile.projectKind,
      gitInitialized: false,
      files: plan.files,
      dryRun: true,
      ...(workspace === undefined ? {} : { workspace: registrationOf(workspace, target, name) as WorkspaceRegistration }),
    };
  }

  const createdParents = await ensureParentDirectories(path.dirname(target));
  try {
    const created: CreateProductResult = await managerPorts().templateCatalog.createProduct({
      id: name,
      title,
      out: target,
      kind: template,
      gitInit: git,
      projectId,
      ...(ref === undefined ? {} : { workspaceRef: ref }),
    });
    let registration: WorkspaceRegistration | undefined;
    if (workspace !== undefined) {
      await upsertWorkspaceMember({ workspaceRoot: workspace.rootPath, projectPath: target, memberId: name });
      registration = registrationOf(workspace, target, name);
    }
    return {
      projectId: created.projectId,
      name,
      title,
      rootPath: created.output,
      template: created.kind,
      templateId: created.templateId,
      templateVersion: created.templateVersion,
      projectKind: profile.projectKind,
      gitInitialized: created.gitInitialized === true,
      files: created.files,
      dryRun: false,
      ...(registration === undefined ? {} : { workspace: registration }),
    };
  } catch (error) {
    await removeIfCreated(target, createdParents);
    throw error;
  }
}

export async function initManagedProject(options: InitProjectOptions): Promise<ProjectCreateResult> {
  const cwd = options.cwd ?? process.cwd();
  const requested = path.resolve(cwd, options.dir ?? '.');
  const target = realpathOrUndefined(requested);
  if (!target) throw failure('PROJECT_DIRECTORY_NOT_FOUND', `要初始化的目录不存在：${requested}`);
  const stat = await fs.stat(target);
  if (!stat.isDirectory()) throw failure('PROJECT_DIRECTORY_NOT_FOUND', `要初始化的路径不是目录：${requested}`);
  const entries = await fs.readdir(target);
  if (entries.includes(PROJECT_MANIFEST_FILE)) {
    throw conflictError('PROJECT_ALREADY_INITIALIZED', `目录已经包含 kaiwu.project.json：${target}`);
  }
  const unexpected = entries.filter((entry) => entry !== '.git' && entry !== '.DS_Store');
  if (unexpected.length > 0) {
    throw conflictError('PROJECT_DIRECTORY_NOT_EMPTY', `只能在不含项目文件的空目录中初始化项目；当前已有 ${unexpected.length} 个条目：${target}`, {
      entries: unexpected.slice(0, 10),
    });
  }
  const name = validateSlug(options.name ?? slugify(path.basename(target)));
  const title = cleanTitle(options.title ?? name);
  const template = options.template ?? 'node-service';
  const profile = profileFor(template);
  const workspace = await optionalWorkspace(options.workspace, cwd);
  const git = options.git !== false;

  const platformRootPath = managerPorts().host.platformRepoRoot();
  const platformRoot = platformRootPath === undefined ? undefined : realpathOrUndefined(platformRootPath);
  if (platformRoot && isWithin(platformRoot, target)) {
    throw failure('PROJECT_INSIDE_PLATFORM_REPO', `独立项目不能初始化在 Kaiwu 平台仓库内：${target}`);
  }
  const hasGitEntry = pathEntryExists(path.join(target, '.git'));
  if (hasGitEntry) {
    verifyGitRoot(target);
  } else {
    const top = gitTopLevel(path.dirname(target));
    const realWorkspace = workspace === undefined ? undefined : realpathOrUndefined(workspace.rootPath);
    if (top !== null && top !== realWorkspace && options.allowNestedGit !== true) {
      throw conflictError('NESTED_GIT_REPOSITORY', `目标位于另一个 Git 仓库内（${top}）；请先移除嵌套关系或显式传入 --allow-nested-git`, {
        target,
        gitTopLevel: top,
      });
    }
  }

  const projectId = managerPorts().projectContract.generateUuidV7();
  const ref = workspaceRef(workspace);
  if (options.dryRun === true) {
    const sibling = path.join(path.dirname(target), `.kaiwu-init-plan-${randomBytes(4).toString('hex')}`);
    const plan = await managerPorts().templateCatalog.createProduct({
      id: name,
      title,
      out: sibling,
      kind: template,
      dryRun: true,
      projectId,
      ...(ref === undefined ? {} : { workspaceRef: ref }),
    });
    return {
      projectId,
      name,
      title,
      rootPath: target,
      template: plan.kind,
      templateId: plan.templateId,
      templateVersion: plan.templateVersion,
      projectKind: profile.projectKind,
      gitInitialized: false,
      files: plan.files,
      dryRun: true,
      ...(workspace === undefined ? {} : { workspace: registrationOf(workspace, target, name) as WorkspaceRegistration }),
    };
  }

  const temp = path.join(path.dirname(target), `.kaiwu-init-${randomBytes(6).toString('hex')}`);
  const moved: string[] = [];
  let gitCreated = false;
  try {
    const created = await managerPorts().templateCatalog.createProduct({
      id: name,
      title,
      out: temp,
      kind: template,
      gitInit: false,
      projectId,
      ...(ref === undefined ? {} : { workspaceRef: ref }),
    });
    const remaining = (await fs.readdir(target)).filter((entry) => entry !== '.git' && entry !== '.DS_Store');
    if (remaining.length > 0) throw conflictError('PROJECT_DIRECTORY_NOT_EMPTY', `初始化期间目录出现新文件，已中止：${target}`);
    for (const entry of (await fs.readdir(temp)).sort()) {
      const from = path.join(temp, entry);
      const to = path.join(target, entry);
      if (pathEntryExists(to)) throw conflictError('PROJECT_DIRECTORY_NOT_EMPTY', `初始化目标已存在同名文件：${entry}`);
      await fs.rename(from, to);
      moved.push(entry);
    }
    await fs.rmdir(temp);
    if (git && !hasGitEntry) {
      gitInit(target);
      gitCreated = true;
    }
    let registration: WorkspaceRegistration | undefined;
    if (workspace !== undefined) {
      await upsertWorkspaceMember({ workspaceRoot: workspace.rootPath, projectPath: target, memberId: name });
      registration = registrationOf(workspace, target, name);
    }
    return {
      projectId: created.projectId,
      name,
      title,
      rootPath: target,
      template: created.kind,
      templateId: created.templateId,
      templateVersion: created.templateVersion,
      projectKind: profile.projectKind,
      gitInitialized: gitCreated,
      files: created.files,
      dryRun: false,
      ...(registration === undefined ? {} : { workspace: registration }),
    };
  } catch (error) {
    for (const entry of moved) await fs.rm(path.join(target, entry), { recursive: true, force: true }).catch(() => undefined);
    if (gitCreated) await fs.rm(path.join(target, '.git'), { recursive: true, force: true }).catch(() => undefined);
    await fs.rm(temp, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

const COPY_EXCLUDED_DIRECTORIES = new Set([
  '.git', 'node_modules', 'dist', 'build', 'out', 'coverage', '.data', '.local', '.next', '.cache', '.turbo', '.venv', 'venv',
]);

function isExcludedCopyFile(name: string): boolean {
  if (name === '.DS_Store') return true;
  if (name === '.env') return true;
  if (name.startsWith('.env.') && name !== '.env.example') return true;
  return name.endsWith('.log');
}

interface CopyPlan {
  readonly files: readonly string[];
  readonly skippedSymlinks: number;
  readonly skippedNonRegular: number;
}

async function collectCopyPlan(sourceRoot: string): Promise<CopyPlan> {
  const files: string[] = [];
  let skippedSymlinks = 0;
  let skippedNonRegular = 0;
  const walk = async (directory: string, prefix: string): Promise<void> => {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const absolute = path.join(directory, entry.name);
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) {
        skippedSymlinks += 1;
        continue;
      }
      if (entry.isDirectory()) {
        if (COPY_EXCLUDED_DIRECTORIES.has(entry.name)) continue;
        await walk(absolute, relative);
      } else if (entry.isFile()) {
        if (isExcludedCopyFile(entry.name)) continue;
        files.push(relative);
      } else {
        skippedNonRegular += 1;
      }
    }
  };
  await walk(sourceRoot, '');
  return { files, skippedSymlinks, skippedNonRegular };
}

async function updateAuxiliaryJson(targetRoot: string, file: string, mutate: (value: Record<string, unknown>) => void): Promise<void> {
  const full = path.join(targetRoot, file);
  try {
    const raw = JSON.parse(await fs.readFile(full, 'utf8')) as unknown;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return;
    mutate(raw as Record<string, unknown>);
    await fs.writeFile(full, JSON.stringify(raw, null, 2) + '\n', 'utf8');
  } catch {
    // Auxiliary legacy metadata is optional; never fail an otherwise valid copy because of it.
  }
}

export async function copyManagedProject(options: CopyProjectOptions): Promise<CopyProjectResult> {
  const cwd = options.cwd ?? process.cwd();
  const sourceRequested = path.resolve(cwd, options.source);
  const sourceReal = realpathOrUndefined(sourceRequested);
  if (!sourceReal) throw failure('PROJECT_NOT_FOUND', `源项目目录不存在：${sourceRequested}`);
  const loadedSource = await managerPorts().projectContract.loadProjectManifest(sourceReal);
  if (!loadedSource.ok) {
    throw failure('PROJECT_MANIFEST_INVALID', '源目录不是有效的 Kaiwu 项目：' + loadedSource.diagnostics.map((item) => `${item.code}: ${item.message}`).join('；'));
  }
  const name = validateSlug(options.name);
  const title = cleanTitle(options.title ?? name);
  const workspace = await optionalWorkspace(options.workspace, cwd);
  const { target } = resolveTarget(cwd, name, options.path, workspace);
  await preflightNewTarget(target, workspace, options.allowNestedGit === true);
  const plan = await collectCopyPlan(sourceReal);
  const sourceProjectId = loadedSource.value.projectId;
  const projectId = managerPorts().projectContract.generateUuidV7();
  const git = options.git !== false;

  const profile: ProductProfileInfo = {
    kind: 'copy',
    templateId: 'copy',
    templateVersion: '1.0.0',
    projectKind: loadedSource.value.kind === 'platform' || loadedSource.value.kind === 'tooling' ? 'other' : loadedSource.value.kind,
    renderMode: 'ssr',
  };
  if (options.dryRun === true) {
    return {
      projectId,
      name,
      title,
      rootPath: target,
      template: 'copy',
      templateId: profile.templateId,
      templateVersion: profile.templateVersion,
      projectKind: profile.projectKind,
      gitInitialized: false,
      files: plan.files,
      dryRun: true,
      copiedFiles: plan.files.length,
      skippedSymlinks: plan.skippedSymlinks,
      skippedNonRegular: plan.skippedNonRegular,
      sourceProjectId,
      ...(workspace === undefined ? {} : { workspace: registrationOf(workspace, target, name) as WorkspaceRegistration }),
    };
  }

  const createdParents = await ensureParentDirectories(path.dirname(target));
  try {
    await fs.mkdir(target, { recursive: false });
    for (const relative of plan.files) {
      const from = path.join(sourceReal, relative);
      const to = path.join(target, relative);
      await fs.mkdir(path.dirname(to), { recursive: true });
      const data = await fs.readFile(from);
      await fs.writeFile(to, data, { flag: 'wx' });
    }
    const nextManifest = JSON.parse(JSON.stringify(loadedSource.value)) as Record<string, unknown>;
    nextManifest.projectId = projectId;
    nextManifest.name = title;
    delete nextManifest.repository;
    delete nextManifest.workspaceRef;
    if (workspace !== undefined) nextManifest.workspaceRef = { workspaceId: workspace.workspaceId };
    const validated = managerPorts().projectContract.validateProjectManifest(nextManifest);
    if (!validated.ok) {
      throw failure('PROJECT_MANIFEST_INVALID', '复制后的 Project Manifest 未通过契约校验：' + validated.diagnostics.map((item) => item.code).join(', '));
    }
    await fs.writeFile(path.join(target, PROJECT_MANIFEST_FILE), JSON.stringify(validated.value, null, 2) + '\n', 'utf8');
    await updateAuxiliaryJson(target, 'project.config.json', (value) => {
      if (typeof value.id === 'string') value.id = name;
      if (typeof value.name === 'string') value.name = title;
    });
    await updateAuxiliaryJson(target, 'project-context.json', (value) => {
      if (typeof value.projectId === 'string') value.projectId = name;
    });
    if (git) gitInit(target);
    let registration: WorkspaceRegistration | undefined;
    if (workspace !== undefined) {
      await upsertWorkspaceMember({ workspaceRoot: workspace.rootPath, projectPath: target, memberId: name });
      registration = registrationOf(workspace, target, name);
    }
    return {
      projectId,
      name,
      title,
      rootPath: target,
      template: 'copy',
      templateId: profile.templateId,
      templateVersion: profile.templateVersion,
      projectKind: profile.projectKind,
      gitInitialized: git,
      files: [...plan.files.filter((file) => file !== PROJECT_MANIFEST_FILE), PROJECT_MANIFEST_FILE],
      dryRun: false,
      copiedFiles: plan.files.length,
      skippedSymlinks: plan.skippedSymlinks,
      skippedNonRegular: plan.skippedNonRegular,
      sourceProjectId,
      ...(registration === undefined ? {} : { workspace: registration }),
    };
  } catch (error) {
    await removeIfCreated(target, createdParents);
    if (isErrno(error, 'EEXIST')) throw conflictError('PROJECT_DIRECTORY_EXISTS', `目标目录已存在，拒绝覆盖：${target}`);
    throw error;
  }
}

export function templateCatalog(): readonly ProductProfileInfo[] {
  return managerPorts().templateCatalog.listProfiles();
}
