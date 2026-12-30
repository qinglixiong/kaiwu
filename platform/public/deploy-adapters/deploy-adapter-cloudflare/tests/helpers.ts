import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  computeBindingDigest,
  computeDeploymentManifestDigest,
  computeStepPlanDigest,
  digestJson,
} from '../../../contracts/deployment/src/index.ts';
import type {
  DeploymentAuthorization,
  DeploymentManifest,
  StepRef,
} from '../../../contracts/deployment/src/index.ts';
import type { HostCapabilityProfile } from '../../../contracts/host-capability/src/index.ts';
import { ADAPTER_VERSION } from '../src/catalog.ts';
import { executeStep } from '../src/execute.ts';
import type {
  AdapterEnvConfig,
  AdapterPlan,
  AdapterPlanStep,
  CloudflareHostCallOptions,
  CloudflareHostOperation,
  CloudflareHostPort,
  CloudflareHostResult,
  ExecuteStepContext,
  ExecuteStepResource,
  HostCapabilityProfileView,
  ResourceKind,
  StepExecutionResult,
} from '../src/index.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ASSET_ROOT = path.resolve(HERE, '..');
export const REPO_ROOT = path.resolve(ASSET_ROOT, '../../../..');

export interface PlanFixture {
  readonly manifest: DeploymentManifest;
  readonly envConfig: AdapterEnvConfig;
}

export function readJsonAsset<T>(relativePath: string): T {
  return JSON.parse(fs.readFileSync(path.join(ASSET_ROOT, relativePath), 'utf8')) as T;
}

export const profile = readJsonAsset<HostCapabilityProfile>('host-capability.json');
export const profileView: HostCapabilityProfileView = profile;
export const fullPlanFixture = readJsonAsset<PlanFixture>('fixtures/valid/plan-full.json');
export const cleanupResourcesFixture = readJsonAsset<ExecuteStepResource[]>('fixtures/valid/cleanup-resources.json');
export const credentials = { CLOUDFLARE_API_TOKEN: 'cf-secret-value-123', UNRELATED_TOKEN: 'should-not-be-forwarded' } as const;
export const DEPLOYMENT_ID = 'dep_cloudflare_1';

export const fullEnvConfig: AdapterEnvConfig = {
  artifactKinds: ['static-bundle', 'worker-bundle'],
  routes: ['app.example.com/*'],
  paths: { staticBundle: 'dist/static', workerBundle: 'dist/worker/index.js' },
  projects: { pagesProject: 'kaiwu-cockpit-static', workerName: 'kaiwu-cockpit-worker' },
};

export function makeManifest(options: {
  readonly kind?: 'deploy' | 'rollback';
  readonly deploymentId?: string;
  readonly environment?: string;
  readonly envConfig?: AdapterEnvConfig;
  readonly adapterId?: string;
  readonly adapterVersion?: string;
  readonly profileDigest?: string;
} = {}): DeploymentManifest {
  const envConfig = options.envConfig ?? fullEnvConfig;
  const base = {
    schema: 'kaiwu.deployment-manifest/1',
    deploymentManifestId: options.deploymentId ?? 'dman_t13_test_1',
    compiledAt: '2026-12-28T00:00:00.000Z',
    compilerVersion: 'kaiwu-delivery-compiler/0.1.0',
    kind: options.kind ?? 'deploy',
    release: {
      releaseId: 'rel_t13_test_1',
      releaseManifestDigest: digestJson({ release: 'rel_t13_test_1' }),
    },
    target: {
      targetRef: {
        refId: 'target-ref-cloudflare',
        profileRefId: 'profile-cloudflare',
        targetId: 'target-cloudflare',
        targetVersion: '1.0.0',
      },
      executionTargetId: 'exec-cloudflare-nonprod',
      region: 'global',
    },
    environment: options.environment ?? 'test-nonprod',
    envConfigDigest: digestJson(envConfig),
    sizing: { replicas: 1 },
    pools: [],
    adapter: {
      assetId: options.adapterId ?? 'deploy-adapter-cloudflare',
      version: options.adapterVersion ?? ADAPTER_VERSION,
      hostCapabilityProfileDigest: options.profileDigest ?? profile.profileDigest,
    },
    secretRefs: [{ name: 'CLOUDFLARE_API_TOKEN', purpose: 'adapter-execution' }],
  };
  return { ...base, deploymentManifestDigest: computeDeploymentManifestDigest(base) } as unknown as DeploymentManifest;
}

export function makeManifestWithOverrides(options: Parameters<typeof makeManifest>[0] = {}): DeploymentManifest {
  return makeManifest(options);
}

export function makeDeployAuthorization(
  manifest: DeploymentManifest,
  steps: readonly StepRef[],
  options: {
    readonly authorizationId?: string;
    readonly permissions?: readonly string[];
    readonly destructiveOps?: readonly string[];
    readonly expiresAt?: string;
    readonly grantedAt?: string;
  } = {},
): DeploymentAuthorization {
  const authorizationId = options.authorizationId ?? 'authz_t13_deploy_1';
  const expiresAt = options.expiresAt ?? '2026-12-28T12:00:00.000Z';
  const bindingBase = {
    kind: 'deploy',
    deploymentId: DEPLOYMENT_ID,
    releaseId: manifest.release.releaseId,
    releaseManifestDigest: manifest.release.releaseManifestDigest,
    deploymentManifestDigest: manifest.deploymentManifestDigest,
    stepPlanDigest: computeStepPlanDigest(steps),
    targetRef: manifest.target.targetRef,
    executionTargetId: manifest.target.executionTargetId,
    environment: manifest.environment,
    adapter: { assetId: manifest.adapter.assetId, version: manifest.adapter.version },
    permissions: [...(options.permissions ?? ['cf.pages.deploy', 'cf.worker.deploy', 'cf.route.write'])],
    destructiveOps: [...(options.destructiveOps ?? [])],
    cleanup: { onFailure: false },
    targetResourceScope: 'created-by-this-deployment',
    expiresAt,
  };
  const binding = { ...bindingBase, bindingDigest: computeBindingDigest(bindingBase) };
  return {
    schema: 'kaiwu.deployment-authorization/1',
    authorizationId,
    approval: {
      schema: 'kaiwu.authorization-record/1',
      authorizationId,
      action: 'production-deploy',
      actor: { kind: 'human', id: 'approver-1' },
      approvedBy: { id: 'owner-1', displayName: 'Owner' },
      scope: { resources: ['deployment'], actions: ['deploy'], environment: manifest.environment },
      grantedAt: options.grantedAt ?? '2026-12-28T00:00:00.000Z',
      expiresAt,
      reason: 'T13 fake-host authorization test',
    },
    binding,
  } as unknown as DeploymentAuthorization;
}

export interface RecordedHostCall {
  readonly operation: CloudflareHostOperation;
  readonly credentials: Readonly<Record<string, string>>;
  readonly timeoutMs: number | undefined;
  readonly signal: AbortSignal | undefined;
}

export type FakeHostOutcome =
  | CloudflareHostResult
  | Error
  | ((operation: CloudflareHostOperation, options: CloudflareHostCallOptions) => CloudflareHostResult | Promise<CloudflareHostResult>);

export function resourceIdOfOperation(operation: CloudflareHostOperation): { resourceId: string; kind: ResourceKind } | undefined {
  switch (operation.kind) {
    case 'pages.deploy':
    case 'pages.delete':
      return { resourceId: `pages:${operation.projectName}`, kind: 'pages' };
    case 'worker.deploy':
    case 'worker.delete':
      return { resourceId: `worker:${operation.workerName}`, kind: 'worker' };
    case 'route.write':
      return { resourceId: `route:${operation.pattern}`, kind: 'route' };
    case 'route.delete':
      return undefined;
    default:
      return undefined;
  }
}

export class FakeHost implements CloudflareHostPort {
  readonly calls: RecordedHostCall[] = [];
  readonly inventory = new Map<string, ExecuteStepResource>();
  outcomes: FakeHostOutcome[];

  constructor(outcomes: FakeHostOutcome[] = []) {
    this.outcomes = [...outcomes];
  }

  async execute(operation: CloudflareHostOperation, options: CloudflareHostCallOptions): Promise<CloudflareHostResult> {
    this.calls.push({
      operation,
      credentials: { ...options.credentials },
      timeoutMs: options.timeoutMs,
      signal: options.signal,
    });
    const outcome = this.outcomes.shift();
    if (outcome instanceof Error) throw outcome;
    if (typeof outcome === 'function') {
      return await outcome(operation, options);
    }
    const result: CloudflareHostResult = outcome ?? { status: 'succeeded', externalId: `ext:${operation.kind}` };
    if (result.status === 'succeeded') this.applySuccess(operation);
    return result;
  }

  private applySuccess(operation: CloudflareHostOperation): void {
    switch (operation.kind) {
      case 'pages.deploy':
      case 'worker.deploy':
      case 'route.write': {
        const resource = resourceIdOfOperation(operation);
        if (resource !== undefined) {
          this.inventory.set(resource.resourceId, {
            resourceId: resource.resourceId,
            kind: resource.kind,
            deploymentIdLabel: operation.deploymentId,
          });
        }
        break;
      }
      case 'pages.delete': {
        this.inventory.delete(`pages:${operation.projectName}`);
        break;
      }
      case 'worker.delete': {
        this.inventory.delete(`worker:${operation.workerName}`);
        break;
      }
      case 'route.delete': {
        this.inventory.delete(`route:${operation.pattern}`);
        break;
      }
      default:
        break;
    }
  }
}

export function makeExecuteContext(
  host: CloudflareHostPort,
  overrides: Partial<ExecuteStepContext> = {},
): ExecuteStepContext {
  return {
    deploymentId: DEPLOYMENT_ID,
    envConfig: fullEnvConfig,
    credentials,
    host,
    ...overrides,
  };
}

export interface PlanRunResult {
  readonly results: StepExecutionResult[];
  readonly createdResources: ExecuteStepResource[];
}

export async function executePlannedSteps(
  adapterPlan: AdapterPlan,
  options: {
    readonly host: CloudflareHostPort;
    readonly deploymentId?: string;
    readonly envConfig?: AdapterEnvConfig;
    readonly credentials?: Readonly<Record<string, string>>;
    readonly timeoutMs?: number;
    readonly signal?: AbortSignal;
    readonly resources?: Readonly<Record<string, ExecuteStepResource>>;
  },
): Promise<PlanRunResult> {
  const results: StepExecutionResult[] = [];
  const createdResources: ExecuteStepResource[] = [];
  for (const step of adapterPlan.steps) {
    const resourceId = step.resourceId;
    const resource = resourceId !== undefined ? options.resources?.[resourceId] : undefined;
    const result = await executeStep(step as AdapterPlanStep, {
      deploymentId: options.deploymentId ?? DEPLOYMENT_ID,
      envConfig: options.envConfig ?? fullEnvConfig,
      credentials: options.credentials ?? credentials,
      host: options.host,
      ...(resource !== undefined ? { resource } : {}),
      ...(options.timeoutMs !== undefined ? { timeoutMs: options.timeoutMs } : {}),
      ...(options.signal !== undefined ? { signal: options.signal } : {}),
    });
    results.push(result);
    if (result.createdResource !== undefined) createdResources.push(result.createdResource);
    if (!result.ok) break;
  }
  return { results, createdResources };
}