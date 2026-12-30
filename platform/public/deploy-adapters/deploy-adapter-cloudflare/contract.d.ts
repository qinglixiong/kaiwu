/**
 * deploy-adapter-cloudflare 对外类型面与声明面。
 *
 * 类型只在 `src/types.ts` 写一次，这里原样转出；下面的 declare 是公开函数与常量的签名，
 * 实现细节留在 src。改类型只需改一处，公开面不会与实现漂移。
 */
export type * from './src/types.ts';
import type {
  AdapterDescriptor,
  AdapterEnvConfig,
  AdapterPlan,
  AdapterPlanStep,
  AdapterRef,
  AdapterResult,
  ArtifactKind,
  CleanupPlanDraft,
  CleanupResourceInput,
  CliIo,
  CredentialRequirement,
  DeploymentManifestView,
  ExecuteStepContext,
  HostCapabilityProfileView,
  PermissionDefinition,
  PermissionId,
  StepExecutionResult,
} from './src/types.ts';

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