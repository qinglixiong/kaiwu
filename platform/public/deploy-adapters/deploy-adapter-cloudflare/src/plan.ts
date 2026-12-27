import {
  ACCEPTS_ARTIFACT_KINDS,
  ADAPTER_ID,
  ADAPTER_VERSION,
  HOST_KIND,
  PERMISSION_CATALOG,
  getAdapterRef,
  getCredentialNamesForPermission,
  getPermissionDefinition,
  isArtifactKind,
} from './catalog.ts';
import type {
  AdapterDiagnostic,
  AdapterEnvConfig,
  AdapterPlan,
  AdapterPlanStep,
  AdapterResult,
  ArtifactKind,
  CleanupPlanDraft,
  CleanupPlanStep,
  CleanupResourceInput,
  DeploymentManifestView,
  HostCapabilityProfileView,
  PermissionId,
  PlannedResource,
  ResourceKind,
} from './types.ts';

const RESOURCE_NAME_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;
const SHA256_DIGEST_RE = /^sha256:[0-9a-f]{64}$/;
const RESOURCE_ID_RE = /^(pages|worker|route):(.+)$/;
const RESOURCE_KINDS: readonly ResourceKind[] = ['pages', 'worker', 'route'];
const CLEANUP_ORDER: Readonly<Record<ResourceKind, number>> = { route: 0, worker: 1, pages: 2 };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function diagnostic(code: string, message: string, pointer?: string): AdapterDiagnostic {
  return pointer === undefined ? { code, message } : { code, message, pointer };
}

function ok<T>(value: T): AdapterResult<T> {
  return { ok: true, value, diagnostics: [] };
}

function fail<T>(diagnostics: AdapterDiagnostic[]): AdapterResult<T> {
  return { ok: false, diagnostics };
}

function isResourceKind(value: unknown): value is ResourceKind {
  return typeof value === 'string' && (RESOURCE_KINDS as readonly string[]).includes(value);
}

function isSafeRoutePattern(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && /^\S+$/.test(value);
}

function parseResourceId(resourceId: string): { kind: ResourceKind; name: string } | undefined {
  const match = RESOURCE_ID_RE.exec(resourceId);
  if (match === null) return undefined;
  const rawKind = match[1];
  const name = match[2];
  if (!isResourceKind(rawKind) || name === undefined || name.length === 0) return undefined;
  if (rawKind === 'route') {
    if (!isSafeRoutePattern(name)) return undefined;
  } else if (!RESOURCE_NAME_RE.test(name)) {
    return undefined;
  }
  return { kind: rawKind, name };
}

function credentialNamesForOps(ops: readonly PermissionId[]): string[] {
  const names: string[] = [];
  for (const op of ops) {
    for (const name of getCredentialNamesForPermission(op)) {
      if (!names.includes(name)) names.push(name);
    }
  }
  return names;
}

function destructiveOpsForOps(ops: readonly PermissionId[]): PermissionId[] {
  return ops.filter((op) => DESTRUCTIVE_OPERATION_IDS.includes(op));
}

const DESTRUCTIVE_OPERATION_IDS: readonly PermissionId[] = PERMISSION_CATALOG
  .filter((permission) => permission.destructive)
  .map((permission) => permission.id as PermissionId);

function validateManifestAndProfile(
  manifest: DeploymentManifestView,
  profile: HostCapabilityProfileView,
): AdapterDiagnostic[] {
  const diagnostics: AdapterDiagnostic[] = [];
  if (!isRecord(manifest)) {
    diagnostics.push(diagnostic('INVALID_DEPLOYMENT_MANIFEST', 'Deployment Manifest 必须是对象。', '/manifest'));
    return diagnostics;
  }
  const raw = manifest as unknown as Record<string, unknown>;
  if (raw.schema !== 'kaiwu.deployment-manifest/1') {
    diagnostics.push(diagnostic('INVALID_DEPLOYMENT_MANIFEST', 'Deployment Manifest schema 必须为 kaiwu.deployment-manifest/1。', '/manifest/schema'));
  }
  if (raw.kind !== 'deploy' && raw.kind !== 'rollback') {
    diagnostics.push(diagnostic('INVALID_DEPLOYMENT_MANIFEST', 'Deployment Manifest kind 只能为 deploy 或 rollback。', '/manifest/kind'));
  }
  if (!nonEmptyString(raw.deploymentManifestId)) {
    diagnostics.push(diagnostic('INVALID_DEPLOYMENT_MANIFEST', 'Deployment Manifest 缺少 deploymentManifestId。', '/manifest/deploymentManifestId'));
  }
  if (!nonEmptyString(raw.environment)) {
    diagnostics.push(diagnostic('INVALID_DEPLOYMENT_MANIFEST', 'Deployment Manifest 缺少 environment。', '/manifest/environment'));
  }
  const adapter = raw.adapter;
  if (!isRecord(adapter)) {
    diagnostics.push(diagnostic('INVALID_DEPLOYMENT_MANIFEST', 'Deployment Manifest 缺少 adapter 引用。', '/manifest/adapter'));
  } else {
    if (adapter.assetId !== ADAPTER_ID) {
      diagnostics.push(diagnostic('ADAPTER_MISMATCH', `Deployment Manifest 绑定的适配器不是 ${ADAPTER_ID}。`, '/manifest/adapter/assetId'));
    }
    if (adapter.version !== ADAPTER_VERSION) {
      diagnostics.push(diagnostic('ADAPTER_MISMATCH', `Deployment Manifest 适配器版本与 ${ADAPTER_VERSION} 不一致。`, '/manifest/adapter/version'));
    }
    if (typeof adapter.hostCapabilityProfileDigest !== 'string' || !SHA256_DIGEST_RE.test(adapter.hostCapabilityProfileDigest)) {
      diagnostics.push(diagnostic('INVALID_DEPLOYMENT_MANIFEST', 'adapter.hostCapabilityProfileDigest 必须是 sha256 摘要。', '/manifest/adapter/hostCapabilityProfileDigest'));
    }
  }

  if (!isRecord(profile)) {
    diagnostics.push(diagnostic('INVALID_HOST_PROFILE', 'Host Capability Profile 必须是对象。', '/profile'));
    return diagnostics;
  }
  const rawProfile = profile as unknown as Record<string, unknown>;
  if (rawProfile.schema !== 'kaiwu.host-capability/1') {
    diagnostics.push(diagnostic('INVALID_HOST_PROFILE', 'Host Capability Profile schema 必须为 kaiwu.host-capability/1。', '/profile/schema'));
  }
  if (!nonEmptyString(rawProfile.profileId)) {
    diagnostics.push(diagnostic('INVALID_HOST_PROFILE', 'Host Capability Profile 缺少 profileId。', '/profile/profileId'));
  }
  if (rawProfile.hostKind !== HOST_KIND) {
    diagnostics.push(diagnostic('HOST_KIND_MISMATCH', `Host Capability Profile 的 hostKind 不是 ${HOST_KIND}。`, '/profile/hostKind'));
  }
  if (typeof rawProfile.profileDigest !== 'string' || !SHA256_DIGEST_RE.test(rawProfile.profileDigest)) {
    diagnostics.push(diagnostic('INVALID_HOST_PROFILE', 'profileDigest 必须是 sha256 摘要。', '/profile/profileDigest'));
  }
  const profileAdapter = rawProfile.adapter;
  if (!isRecord(profileAdapter)) {
    diagnostics.push(diagnostic('INVALID_HOST_PROFILE', 'Host Capability Profile 缺少 adapter 引用。', '/profile/adapter'));
  } else {
    if (profileAdapter.assetId !== ADAPTER_ID) {
      diagnostics.push(diagnostic('ADAPTER_MISMATCH', `Host Capability Profile 的适配器不是 ${ADAPTER_ID}。`, '/profile/adapter/assetId'));
    }
    if (profileAdapter.version !== ADAPTER_VERSION) {
      diagnostics.push(diagnostic('ADAPTER_MISMATCH', `Host Capability Profile 的适配器版本与 ${ADAPTER_VERSION} 不一致。`, '/profile/adapter/version'));
    }
  }
  if (isRecord(adapter)
    && typeof adapter.hostCapabilityProfileDigest === 'string'
    && typeof rawProfile.profileDigest === 'string'
    && adapter.hostCapabilityProfileDigest !== rawProfile.profileDigest) {
    diagnostics.push(diagnostic('PROFILE_DIGEST_MISMATCH', 'manifest.adapter.hostCapabilityProfileDigest 与 profile.profileDigest 不一致。', '/manifest/adapter/hostCapabilityProfileDigest'));
  }
  return diagnostics;
}

interface ValidatedEnvConfig {
  readonly artifactKinds: readonly ArtifactKind[];
  readonly routes: readonly string[];
  readonly staticBundle?: string;
  readonly workerBundle?: string;
  readonly pagesProject?: string;
  readonly workerName?: string;
}

function validateEnvConfig(envConfig: AdapterEnvConfig): AdapterResult<ValidatedEnvConfig> {
  const diagnostics: AdapterDiagnostic[] = [];
  if (!isRecord(envConfig)) {
    return fail([diagnostic('INVALID_ENV_CONFIG', 'envConfig 必须是对象。', '/envConfig')]);
  }
  const raw = envConfig as unknown as Record<string, unknown>;
  const rawKinds = raw.artifactKinds;
  if (!Array.isArray(rawKinds) || rawKinds.length === 0) {
    diagnostics.push(diagnostic('INVALID_ENV_CONFIG', 'envConfig.artifactKinds 必须是非空数组。', '/envConfig/artifactKinds'));
  }
  const artifactKinds: ArtifactKind[] = [];
  if (Array.isArray(rawKinds)) {
    rawKinds.forEach((item, index) => {
      if (!isArtifactKind(item)) {
        diagnostics.push(diagnostic('INVALID_ENV_CONFIG', 'artifactKinds 含适配器未声明支持的构建产物类型。', `/envConfig/artifactKinds/${index}`));
      } else if (artifactKinds.includes(item)) {
        diagnostics.push(diagnostic('INVALID_ENV_CONFIG', 'artifactKinds 不得包含重复项。', `/envConfig/artifactKinds/${index}`));
      } else {
        artifactKinds.push(item);
      }
    });
  }

  const rawPaths = raw.paths;
  const paths = isRecord(rawPaths) ? rawPaths : {};
  const rawProjects = raw.projects;
  const projects = isRecord(rawProjects) ? rawProjects : {};

  let staticBundle: string | undefined;
  let workerBundle: string | undefined;
  let pagesProject: string | undefined;
  let workerName: string | undefined;

  if (artifactKinds.includes('static-bundle')) {
    if (nonEmptyString(paths.staticBundle)) staticBundle = paths.staticBundle;
    else diagnostics.push(diagnostic('INVALID_ENV_CONFIG', 'static-bundle 需要 envConfig.paths.staticBundle。', '/envConfig/paths/staticBundle'));
    if (typeof projects.pagesProject === 'string' && RESOURCE_NAME_RE.test(projects.pagesProject)) {
      pagesProject = projects.pagesProject;
    } else {
      diagnostics.push(diagnostic('INVALID_ENV_CONFIG', 'static-bundle 需要合法的 envConfig.projects.pagesProject（小写字母/数字/连字符）。', '/envConfig/projects/pagesProject'));
    }
  }
  if (artifactKinds.includes('worker-bundle')) {
    if (nonEmptyString(paths.workerBundle)) workerBundle = paths.workerBundle;
    else diagnostics.push(diagnostic('INVALID_ENV_CONFIG', 'worker-bundle 需要 envConfig.paths.workerBundle。', '/envConfig/paths/workerBundle'));
    if (typeof projects.workerName === 'string' && RESOURCE_NAME_RE.test(projects.workerName)) {
      workerName = projects.workerName;
    } else {
      diagnostics.push(diagnostic('INVALID_ENV_CONFIG', 'worker-bundle 需要合法的 envConfig.projects.workerName（小写字母/数字/连字符）。', '/envConfig/projects/workerName'));
    }
  }

  const routes: string[] = [];
  const rawRoutes = raw.routes;
  if (rawRoutes !== undefined) {
    if (!Array.isArray(rawRoutes)) {
      diagnostics.push(diagnostic('INVALID_ENV_CONFIG', 'envConfig.routes 必须是数组。', '/envConfig/routes'));
    } else {
      rawRoutes.forEach((item, index) => {
        if (!isSafeRoutePattern(item)) {
          diagnostics.push(diagnostic('INVALID_ENV_CONFIG', 'routes 每一项必须是非空且不含空白字符的路由模式。', `/envConfig/routes/${index}`));
        } else if (routes.includes(item)) {
          diagnostics.push(diagnostic('INVALID_ENV_CONFIG', 'routes 不得包含重复项。', `/envConfig/routes/${index}`));
        } else {
          routes.push(item);
        }
      });
    }
  }
  if (routes.length > 0) {
    if (!artifactKinds.includes('worker-bundle')) {
      diagnostics.push(diagnostic('INVALID_ENV_CONFIG', 'routes 只能与 worker-bundle 一起规划；避免把路由写入未部署的 Worker。', '/envConfig/routes'));
    }
    if (workerName === undefined) {
      diagnostics.push(diagnostic('INVALID_ENV_CONFIG', 'routes 需要合法的 envConfig.projects.workerName。', '/envConfig/projects/workerName'));
    }
  }

  if (diagnostics.length > 0) return fail(diagnostics);
  return ok({
    artifactKinds,
    routes,
    ...(staticBundle !== undefined ? { staticBundle } : {}),
    ...(workerBundle !== undefined ? { workerBundle } : {}),
    ...(pagesProject !== undefined ? { pagesProject } : {}),
    ...(workerName !== undefined ? { workerName } : {}),
  });
}

/**
 * Pure deployment/rollback step planner.
 * Requires the caller (delivery compiler/harness) to have validated the manifest and
 * host capability profile with the public deployment/host-capability contracts first.
 */
export function plan(
  manifest: DeploymentManifestView,
  profile: HostCapabilityProfileView,
  envConfig: AdapterEnvConfig,
): AdapterResult<AdapterPlan> {
  const diagnostics = validateManifestAndProfile(manifest, profile);
  if (diagnostics.length > 0) return fail(diagnostics);
  const envResult = validateEnvConfig(envConfig);
  if (!envResult.ok) return fail([...envResult.diagnostics]);
  const env = envResult.value;

  const steps: AdapterPlanStep[] = [];
  const resources: PlannedResource[] = [];

  if (env.artifactKinds.includes('static-bundle') && env.pagesProject !== undefined) {
    const resourceId = `pages:${env.pagesProject}`;
    steps.push({ stepId: 'deploy-pages', op: 'cf.pages.deploy', resourceId });
    resources.push({ resourceId, kind: 'pages' });
  }
  if (env.artifactKinds.includes('worker-bundle') && env.workerName !== undefined) {
    const resourceId = `worker:${env.workerName}`;
    steps.push({ stepId: 'deploy-worker', op: 'cf.worker.deploy', resourceId });
    resources.push({ resourceId, kind: 'worker' });
  }
  env.routes.forEach((pattern, index) => {
    const resourceId = `route:${pattern}`;
    steps.push({ stepId: `write-route-${index + 1}`, op: 'cf.route.write', resourceId });
    resources.push({ resourceId, kind: 'route' });
  });

  const permissions = [...new Set(steps.map((step) => step.op))];
  const destructiveOps = destructiveOpsForOps(permissions);
  const requiredCredentials = credentialNamesForOps(permissions);
  const kind = (manifest as unknown as Record<string, unknown>).kind === 'rollback' ? 'rollback' : 'deploy';
  return ok({
    schema: 'kaiwu.cloudflare-adapter-plan/1',
    adapter: getAdapterRef(),
    mode: kind,
    steps,
    resources,
    permissions,
    destructiveOps,
    requiredCredentials,
    dryRun: true,
  });
}

export const planDeployment = plan;

/**
 * Pure cleanup step planner. Only resources created by this adapter (namespaced resource IDs)
 * are accepted; output is sorted route -> worker -> pages and deterministic for any input order.
 */
export function planCleanup(resources: readonly CleanupResourceInput[]): AdapterResult<CleanupPlanDraft> {
  const diagnostics: AdapterDiagnostic[] = [];
  if (!Array.isArray(resources) || resources.length === 0) {
    return fail([diagnostic('INVALID_CLEANUP_RESOURCES', '清理资源列表必须是非空数组。', '/resources')]);
  }
  const seen = new Set<string>();
  const normalized: CleanupResourceInput[] = [];
  resources.forEach((item, index) => {
    const pointer = `/resources/${index}`;
    if (!isRecord(item)) {
      diagnostics.push(diagnostic('INVALID_CLEANUP_RESOURCES', '清理资源必须是对象。', pointer));
      return;
    }
    const raw = item as unknown as Record<string, unknown>;
    if (!nonEmptyString(raw.resourceId)) {
      diagnostics.push(diagnostic('INVALID_CLEANUP_RESOURCES', '清理资源缺少 resourceId。', `${pointer}/resourceId`));
      return;
    }
    if (!isResourceKind(raw.kind)) {
      diagnostics.push(diagnostic('INVALID_CLEANUP_RESOURCES', '清理资源 kind 不在适配器支持的 pages/worker/route 内。', `${pointer}/kind`));
      return;
    }
    if (!nonEmptyString(raw.deploymentIdLabel)) {
      diagnostics.push(diagnostic('INVALID_CLEANUP_RESOURCES', '清理资源缺少 deploymentIdLabel 归属标签。', `${pointer}/deploymentIdLabel`));
      return;
    }
    const parsed = parseResourceId(raw.resourceId);
    if (parsed === undefined || parsed.kind !== raw.kind) {
      diagnostics.push(diagnostic('INVALID_CLEANUP_RESOURCES', 'resourceId 必须为本适配器生成的 <kind>:<name> 形式且与 kind 一致。', `${pointer}/resourceId`));
      return;
    }
    if (seen.has(raw.resourceId)) {
      diagnostics.push(diagnostic('INVALID_CLEANUP_RESOURCES', '清理资源列表存在重复 resourceId。', `${pointer}/resourceId`));
      return;
    }
    seen.add(raw.resourceId);
    normalized.push({
      resourceId: raw.resourceId,
      kind: raw.kind,
      deploymentIdLabel: raw.deploymentIdLabel,
    });
  });
  if (diagnostics.length > 0) return fail(diagnostics);

  normalized.sort((a, b) => {
    const byKind = CLEANUP_ORDER[a.kind] - CLEANUP_ORDER[b.kind];
    if (byKind !== 0) return byKind;
    return a.resourceId < b.resourceId ? -1 : a.resourceId > b.resourceId ? 1 : 0;
  });
  const steps: CleanupPlanStep[] = normalized.map((resource, index) => ({
    stepId: `cleanup-${index + 1}`,
    op: 'cf.resource.delete',
    resourceId: resource.resourceId,
  }));
  return ok({
    schema: 'kaiwu.cloudflare-adapter-plan/1',
    adapter: getAdapterRef(),
    mode: 'cleanup',
    steps,
    resources: normalized,
    permissions: ['cf.resource.delete'],
    destructiveOps: ['cf.resource.delete'],
    requiredCredentials: credentialNamesForOps(['cf.resource.delete']),
    dryRun: true,
  });
}

