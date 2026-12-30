/** 运行、云端与部署领域模型契约与投影输入（纯类型）。 */
import type { ModelStatus } from '../shared/index.ts';

export interface HostRuntimeInput {
  readonly runtime: string;
  readonly status: ModelStatus;
  readonly longRunning: boolean;
  readonly documentHost: string;
}

export interface DeploymentTargetInput {
  readonly adapterId: string;
  readonly targetId: string;
  readonly version: string;
  readonly status: ModelStatus;
  readonly hostKind: string;
  readonly profileId: string;
  readonly infrastructureClass: 'cloud-provider' | 'self-host-process' | 'other';
  readonly publicByDefault: boolean;
  readonly acceptsArtifactKinds: readonly string[];
  readonly supportsDryRun: boolean;
  readonly supportsCancel: boolean;
  readonly credentialNames: readonly string[];
  readonly permissionCount: number;
  readonly manifestPath: string;
}

export interface AppShapeInput {
  readonly name: string;
  readonly status: ModelStatus;
  readonly renderMode: string;
  readonly host: string;
  readonly client: string;
  readonly renderer: string;
}

export interface ReleaseInput {
  readonly version: string;
  readonly cliVersion: string;
  readonly assetCount: number;
  readonly profileCount: number;
  readonly resourceDigest: string;
}

export interface EnvironmentInput {
  readonly type: string;
  readonly openEnum: boolean;
  readonly examples: readonly string[];
}

export interface RuntimeSourceData {
  readonly hosts: readonly HostRuntimeInput[];
  readonly deploymentTargets: readonly DeploymentTargetInput[];
  readonly appShapes: readonly AppShapeInput[];
  readonly release: ReleaseInput;
  readonly environment: EnvironmentInput;
}

export interface HostRuntimeModel {
  readonly runtime: string;
  readonly longRunning: boolean;
  readonly documentHost: string;
}

export interface DeploymentTargetModel {
  readonly adapterId: string;
  readonly hostKind: string;
  readonly profileId: string;
  readonly infrastructureClass: DeploymentTargetInput['infrastructureClass'];
  readonly publicByDefault: boolean;
  readonly acceptsArtifactKinds: readonly string[];
  readonly supportsDryRun: boolean;
  readonly supportsCancel: boolean;
  readonly credentialNames: readonly string[];
  readonly permissionCount: number;
}

export interface AppShapeModel {
  readonly renderMode: string;
  readonly host: string;
  readonly client: string;
  readonly renderer: string;
}

export interface ReleaseModel {
  readonly version: string;
  readonly cliVersion: string;
  readonly assetCount: number;
  readonly profileCount: number;
  readonly resourceDigest: string;
}

export interface EnvironmentModel {
  readonly field: string;
  readonly type: string;
  readonly openEnum: boolean;
  readonly examples: readonly string[];
}
