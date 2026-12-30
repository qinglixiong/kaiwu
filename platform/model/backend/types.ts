/** 后端与数据领域模型契约与投影输入（纯类型）。 */
import type { ModelStatus } from '../shared/index.ts';

export interface PortInput {
  readonly portId: string;
  readonly status: ModelStatus;
  readonly version: string | null;
  readonly methods: readonly string[];
  readonly sourcePath: string;
  readonly sourceSelector?: string;
}

export interface StorageAdapterInput {
  readonly adapterId: string;
  readonly version: string;
  readonly manifestPath: string;
  readonly contractSurface: string;
  readonly publicSurface: readonly string[];
  readonly dependencies: readonly string[];
  readonly mechanism: 'sqlite' | 'filesystem' | 'web-storage';
  readonly portId: string;
  readonly runtime: string;
}

export interface HttpRouteFact {
  readonly method: string;
  readonly path: string;
}

export interface HttpApiInput {
  readonly hostId: string;
  readonly version: string;
  readonly sourcePath: string;
  readonly routes: readonly HttpRouteFact[];
}

export interface AccessControlInput {
  readonly id: string;
  readonly status: ModelStatus;
  readonly mode: string;
  readonly authenticated: boolean;
  readonly roles: readonly string[];
  readonly sourcePath: string;
  readonly summary: string;
}

export interface HostCapabilityInput {
  readonly id: string;
  readonly capabilityKeys: readonly string[];
  readonly constraintCount: number;
  readonly sourcePath: string;
}

export interface CapabilityContractFormatInput {
  readonly id: string;
  readonly schemaProperties: readonly string[];
  readonly sourcePath: string;
}

export interface BackendSourceData {
  readonly ports: readonly PortInput[];
  readonly storageAdapters: readonly StorageAdapterInput[];
  readonly httpApis: readonly HttpApiInput[];
  readonly accessControls: readonly AccessControlInput[];
  readonly hostCapabilities: readonly HostCapabilityInput[];
  readonly capabilityFormat: CapabilityContractFormatInput;
}

export interface PortModel {
  readonly portId: string;
  readonly version: string | null;
  readonly methods: readonly string[];
}

export interface StorageAdapterModel {
  readonly adapterId: string;
  readonly version: string;
  readonly portId: string;
  readonly mechanism: StorageAdapterInput['mechanism'];
  readonly runtime: string;
  readonly survivesProcessExit: boolean;
  readonly publicSurface: readonly string[];
}

export interface HttpApiModel {
  readonly hostId: string;
  readonly version: string;
  readonly routes: readonly HttpRouteFact[];
}

export interface AccessControlModel {
  readonly accessMode: string;
  readonly authenticated: boolean;
  readonly roles: readonly string[];
}

export interface HostCapabilityModel {
  readonly capabilityKeys: readonly string[];
  readonly constraintCount: number;
}

export interface CapabilityContractFormatModel {
  readonly schemaProperties: readonly string[];
}
