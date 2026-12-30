/**
 * node-host 部署适配器对外类型面（保留位）。
 *
 * 一个适配器只回答「怎么把产物落到某类宿主」，plan 是纯函数、execute 才碰宿主。
 * schema 命名空间按适配器分开：本包的 plan 用 `kaiwu.node-host-adapter-plan/1`，
 * 与 `deploy-adapter-cloudflare` 的 `kaiwu.cloudflare-adapter-plan/1` 互不混用。
 */
export type PermissionId = string;
export type ArtifactKind = 'static-bundle' | 'worker-bundle';
export type ResourceKind = 'directory' | 'process' | 'route' | 'certificate';

export interface PermissionDefinition {
  readonly id: PermissionId;
  readonly destructive: boolean;
  readonly scope: string;
}

export interface CredentialRequirement {
  readonly name: string;
  readonly forPermissions: readonly PermissionId[];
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
  readonly acceptsArtifactKinds: readonly ArtifactKind[];
  readonly automation: readonly string[];
  readonly permissionCatalog: readonly PermissionDefinition[];
  readonly credentialRequirements: readonly CredentialRequirement[];
  readonly supportsDryRun: boolean;
  readonly supportsCancel: boolean;
}

export interface AdapterRef {
  readonly adapterId: string;
  readonly version: string;
}

export interface DeploymentManifestView {
  readonly schema: 'kaiwu.deployment-manifest/1';
  readonly deploymentManifestId: string;
  readonly kind: 'deploy' | 'rollback';
  readonly environment: string;
  readonly adapter: AdapterRef & { readonly hostCapabilityProfileDigest: string };
}

export interface AdapterEnvConfig {
  readonly artifactKinds: readonly ArtifactKind[];
  /** 产物落盘根目录，相对部署根。 */
  readonly deploymentRoot?: string;
  /** 监听端口；留空由宿主端口决定。 */
  readonly port?: number;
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
  readonly schema: 'kaiwu.node-host-adapter-plan/1';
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
}

export interface CleanupPlanStep {
  readonly stepId: string;
  readonly op: 'node.fs.delete';
  readonly resourceId: string;
}

export interface CleanupPlanDraft {
  readonly schema: 'kaiwu.node-host-adapter-plan/1';
  readonly adapter: AdapterRef;
  readonly mode: 'cleanup';
  readonly steps: readonly CleanupPlanStep[];
  readonly resources: readonly CleanupResourceInput[];
  readonly permissions: readonly ['node.fs.delete'];
  readonly destructiveOps: readonly ['node.fs.delete'];
  readonly requiredCredentials: readonly string[];
  readonly dryRun: true;
}

export interface ExecutionContext {
  readonly dryRun: boolean;
  readonly deploymentRoot: string;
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
  readonly createdResource?: PlannedResource;
  readonly removedResourceId?: string;
  readonly externalId?: string;
}

export interface CliIo {
  stdout(text: string): void;
  stderr(text: string): void;
}

export declare function getAdapterDescriptor(): AdapterDescriptor;
export declare function plan(
  manifest: DeploymentManifestView,
  profile: unknown,
  envConfig: AdapterEnvConfig,
): AdapterResult<AdapterPlan>;
export declare function planCleanup(resources: readonly CleanupResourceInput[]): AdapterResult<CleanupPlanDraft>;
export declare function executeStep(
  step: AdapterPlanStep,
  ctx: ExecutionContext,
): Promise<StepExecutionResult>;
export declare function cliMain(argv: readonly string[], io?: Partial<CliIo>): number;
