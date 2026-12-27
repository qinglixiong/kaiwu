/** Public contract types and functions for the deploy-adapter-cloudflare asset. */

export type ArtifactKind = 'static-bundle' | 'worker-bundle';
export type PermissionId = 'cf.pages.deploy' | 'cf.worker.deploy' | 'cf.route.write' | 'cf.resource.delete';
export type ResourceKind = 'pages' | 'worker' | 'route';

export interface PermissionDefinition {
  readonly id: string;
  readonly destructive: boolean;
  readonly scope: string;
}

export interface CredentialRequirement {
  readonly name: string;
  readonly forPermissions: readonly string[];
}

export interface AdapterRef {
  readonly assetId: string;
  readonly version: string;
}

export interface AdapterDescriptor {
  readonly schema: 'kaiwu.deploy-adapter/1';
  readonly adapterId: string;
  readonly version: string;
  readonly hostKind: string;
  readonly hostCapabilityProfile: {
    readonly path: string;
    readonly schema: 'kaiwu.host-capability/1';
  };
  readonly acceptsArtifactKinds: readonly string[];
  readonly automation: readonly string[];
  readonly permissionCatalog: readonly PermissionDefinition[];
  readonly credentialRequirements: readonly CredentialRequirement[];
  readonly supportsDryRun: boolean;
  readonly supportsCancel: boolean;
}

export interface HostCapabilityProfileView {
  readonly schema: 'kaiwu.host-capability/1';
  readonly profileId: string;
  readonly hostKind: string;
  readonly adapter: AdapterRef;
  readonly profileDigest: string;
  readonly measuredAt?: string | null;
}

export interface DeploymentManifestView {
  readonly schema: 'kaiwu.deployment-manifest/1';
  readonly deploymentManifestId: string;
  readonly kind: 'deploy' | 'rollback';
  readonly environment: string;
  readonly adapter: AdapterRef & {
    readonly hostCapabilityProfileDigest: string;
  };
}

export interface AdapterEnvConfigPaths {
  readonly staticBundle?: string;
  readonly workerBundle?: string;
}

export interface AdapterEnvConfigProjects {
  readonly pagesProject?: string;
  readonly workerName?: string;
}

export interface AdapterEnvConfig {
  readonly artifactKinds: readonly ArtifactKind[];
  readonly routes?: readonly string[];
  readonly paths?: AdapterEnvConfigPaths;
  readonly projects?: AdapterEnvConfigProjects;
}

export interface AdapterDiagnostic {
  readonly code: string;
  readonly message: string;
  readonly pointer?: string;
}

export type AdapterResult<T> =
  | { readonly ok: true; readonly value: T; readonly diagnostics: readonly [] }
  | { readonly ok: false; readonly diagnostics: readonly AdapterDiagnostic[] };

export interface AdapterPlanStep {
  readonly stepId: string;
  readonly op: PermissionId;
  readonly resourceId?: string;
}

export interface PlannedResource {
  readonly resourceId: string;
  readonly kind: ResourceKind;
}

export interface AdapterPlan {
  readonly schema: 'kaiwu.cloudflare-adapter-plan/1';
  readonly adapter: AdapterRef;
  readonly mode: 'deploy' | 'rollback';
  readonly steps: readonly AdapterPlanStep[];
  readonly resources: readonly PlannedResource[];
  readonly permissions: readonly PermissionId[];
  readonly destructiveOps: readonly PermissionId[];
  readonly requiredCredentials: readonly string[];
  readonly dryRun: true;
}

export interface CleanupResourceInput {
  readonly resourceId: string;
  readonly kind: ResourceKind;
  readonly deploymentIdLabel: string;
}

export interface CleanupPlanStep {
  readonly stepId: string;
  readonly op: 'cf.resource.delete';
  readonly resourceId: string;
}

export interface CleanupPlanDraft {
  readonly schema: 'kaiwu.cloudflare-adapter-plan/1';
  readonly adapter: AdapterRef;
  readonly mode: 'cleanup';
  readonly steps: readonly CleanupPlanStep[];
  readonly resources: readonly CleanupResourceInput[];
  readonly permissions: readonly ['cf.resource.delete'];
  readonly destructiveOps: readonly ['cf.resource.delete'];
  readonly requiredCredentials: readonly string[];
  readonly dryRun: true;
}

export type CloudflareHostOperation =
  | {
    readonly kind: 'pages.deploy';
    readonly deploymentId: string;
    readonly projectName: string;
    readonly directory: string;
  }
  | {
    readonly kind: 'worker.deploy';
    readonly deploymentId: string;
    readonly workerName: string;
    readonly entryPath: string;
  }
  | {
    readonly kind: 'route.write';
    readonly deploymentId: string;
    readonly workerName: string;
    readonly pattern: string;
  }
  | {
    readonly kind: 'pages.delete';
    readonly deploymentId: string;
    readonly projectName: string;
  }
  | {
    readonly kind: 'worker.delete';
    readonly deploymentId: string;
    readonly workerName: string;
  }
  | {
    readonly kind: 'route.delete';
    readonly deploymentId: string;
    readonly workerName: string;
    readonly pattern: string;
  };

export interface CloudflareHostCallOptions {
  readonly credentials: Readonly<Record<string, string>>;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
}

export type CloudflareHostStatus = 'succeeded' | 'failed' | 'cancelled' | 'timed-out' | 'unknown';

export interface CloudflareHostResult {
  readonly status: CloudflareHostStatus;
  readonly retryable?: boolean;
  readonly externalId?: string;
  readonly message?: string;
}

export interface CloudflareHostPort {
  execute(operation: CloudflareHostOperation, options: CloudflareHostCallOptions): Promise<CloudflareHostResult>;
}

export interface ExecuteStepResource {
  readonly resourceId: string;
  readonly kind: ResourceKind;
  readonly deploymentIdLabel: string;
}

export interface ExecuteStepContext {
  readonly deploymentId: string;
  readonly envConfig?: AdapterEnvConfig;
  readonly credentials: Readonly<Record<string, string>>;
  readonly host: CloudflareHostPort;
  readonly resource?: ExecuteStepResource;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
}

export interface StepExecutionResult {
  readonly ok: boolean;
  readonly status: 'succeeded' | 'failed' | 'cancelled' | 'timed-out' | 'unknown';
  readonly stepId: string;
  readonly op?: string;
  readonly code?: string;
  readonly message?: string;
  readonly retryable?: boolean;
  readonly createdResource?: PlannedResource & { readonly deploymentIdLabel: string };
  readonly removedResourceId?: string;
  readonly externalId?: string;
}

export interface CliIo {
  stdout(text: string): void;
  stderr(text: string): void;
}

export declare const ADAPTER_ID: string;
export declare const ADAPTER_VERSION: string;
export declare const HOST_KIND: string;
export declare const ACCEPTS_ARTIFACT_KINDS: readonly ArtifactKind[];
export declare const PERMISSION_CATALOG: readonly PermissionDefinition[];
export declare const CREDENTIAL_REQUIREMENTS: readonly CredentialRequirement[];
export declare const DESTRUCTIVE_PERMISSIONS: readonly PermissionId[];
export declare function getAdapterRef(): AdapterRef;
export declare function getAdapterDescriptor(): AdapterDescriptor;
export declare function getPermissionDefinition(id: string): PermissionDefinition | undefined;
export declare function isArtifactKind(value: unknown): value is ArtifactKind;
export declare function getCredentialNamesForPermission(op: string): readonly string[];
export declare function plan(
  manifest: DeploymentManifestView,
  profile: HostCapabilityProfileView,
  envConfig: AdapterEnvConfig,
): AdapterResult<AdapterPlan>;
export declare const planDeployment: typeof plan;
export declare function planCleanup(resources: readonly CleanupResourceInput[]): AdapterResult<CleanupPlanDraft>;
export declare function executeStep(step: AdapterPlanStep, ctx: ExecuteStepContext): Promise<StepExecutionResult>;
export declare function cliMain(argv: readonly string[], io?: CliIo): number;