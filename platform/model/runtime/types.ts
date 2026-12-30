/**
 * 运行、网络与部署目标态规范模型类型（PIM / specification 层）与实现模型类型（PSM / realization 层）。
 * 用正交布尔/枚举特征取代写死的 3 行 AppShape 组合；网络可达性与托管地理位置严格解耦。
 */
import type { ModelStatus } from '../shared/index.ts';

export type HydrationMode = 'none' | 'full' | 'partial-islands';

/** 渲染管线规范（PIM）：首屏在哪渲染、是否构建期预渲染、是否流式、水合策略等正交维度自由组合。 */
export interface RenderPipelineSpec {
  readonly pipelineId: string;
  readonly serverRenderAtRequest: boolean;
  readonly prerenderAtBuild: boolean;
  readonly clientRender: boolean;
  readonly streaming: boolean;
  readonly hydration: HydrationMode;
  readonly requiresLongRunningServer: boolean;
  readonly seoIndexable: boolean;
  readonly businessMeaning: string;
  readonly useWhen: string;
}

export type ProcessModel = 'long-running' | 'on-demand' | 'build-time' | 'browser-only';
export type HostingLocation = 'user-device' | 'self-hosted-server' | 'cloud-provider';

/** 运行拓扑规范（PIM）：进程怎么跑（常驻进程 / 按需拉起 / 构建期跑完即退 / 纯浏览器）。 */
export interface RuntimeTopologySpec {
  readonly topologyId: string;
  readonly processModel: ProcessModel;
  readonly runtimeEnv: 'node' | 'worker' | 'browser' | 'static-files';
  readonly statePersistence: 'external-service' | 'ephemeral-memory' | 'embedded-file' | 'none';
  readonly businessMeaning: string;
  readonly useWhen: string;
}

/**
 * 网络暴露规范（PIM）：两个正交轴——
 * reachability（谁能访问到：本机回环 / 局域网 / 公网互联网）
 * hostingLocation（跑在哪台机器上：用户自己的设备 / 自有服务器 / 云厂商）
 * 开公网 ≠ 必须用云厂商；在自有服务器上开端口就是 public-internet + self-hosted-server。
 */
export interface NetworkExposureSpec {
  readonly exposureId: string;
  readonly reachability: 'loopback-only' | 'lan' | 'public-internet';
  readonly hostingLocation: HostingLocation | 'agnostic';
  readonly requiresTls: boolean;
  readonly requiresPublicAuthz: boolean;
  readonly businessMeaning: string;
  readonly useWhen: string;
}

/** 部署目标能力规范（PIM）：某类部署目标原生支持哪些进程模型、托管位置与制品类型。 */
export interface DeploymentTargetSpec {
  readonly targetKind: 'static-cdn-origin' | 'edge-worker-runtime' | 'vm-server-process';
  readonly supportsProcessModels: readonly ProcessModel[];
  readonly supportedHostingLocations: readonly HostingLocation[];
  readonly businessMeaning: string;
  readonly useWhen: string;
}

/* ---------- PSM / realization 层模型 ---------- */

export interface HostRuntimeRealization {
  readonly runtime: string;
  readonly longRunning: boolean;
  readonly documentHost: string;
  readonly status: ModelStatus;
}

export interface DeploymentTargetRealization {
  readonly adapterId: string;
  readonly targetId: string;
  readonly version: string;
  readonly hostKind: string;
  readonly maturityLevel: string;
  readonly knownGaps: readonly string[];
  readonly acceptsArtifactKinds: readonly string[];
  readonly supportedProcessModels: readonly ProcessModel[];
  readonly supportedHostingLocations: readonly HostingLocation[];
  readonly supportsDryRun: boolean;
  readonly supportsCancel: boolean;
  readonly credentialNames: readonly string[];
  readonly status: ModelStatus;
}

export interface ReleaseRealization {
  readonly releaseManifestPath: string;
  readonly assetCount: number;
  readonly profileCount: number;
  readonly status: ModelStatus;
}
