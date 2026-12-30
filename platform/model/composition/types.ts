/** 工程与组合领域模型契约（纯类型）。 */
import type { ModelStatus } from '../shared/index.ts';

export interface ProjectTemplateInput {
  readonly templateRoot: string;
  readonly templateVersion: string;
  readonly existsOnDisk: boolean;
}

export interface ProfileInput {
  readonly profileId: string;
  readonly version: string;
  readonly templateRoot: string;
  readonly projectKind: string;
  readonly kinds: readonly string[];
  readonly renderMode: string | null;
  readonly sourcePath: string;
}

export interface BuildPresetInput {
  readonly presetId: string;
  readonly version: string;
  readonly status: ModelStatus;
  readonly publicSurface: readonly string[];
  readonly manifestPath: string;
}

export interface AssetRegistryEntry {
  readonly assetId: string;
  readonly version: string;
  readonly bucket: string;
  readonly kind: string;
  readonly status: ModelStatus;
}

export interface CompositionSourceData {
  readonly templates: readonly ProjectTemplateInput[];
  readonly profiles: readonly ProfileInput[];
  readonly buildPresets: readonly BuildPresetInput[];
  readonly assets: readonly AssetRegistryEntry[];
}

export interface ProjectTemplateModel {
  readonly templateRoot: string;
  readonly templateVersion: string;
  readonly existsOnDisk: boolean;
}

export interface ProfileModel {
  readonly profileId: string;
  readonly version: string;
  readonly projectKind: string;
  readonly kinds: readonly string[];
  readonly renderMode: string | null;
}

export interface BuildPresetModel {
  readonly presetId: string;
  readonly publicSurface: readonly string[];
}

export interface AssetRegistryModel {
  readonly totalCount: number;
  readonly byBucket: Readonly<Record<string, number>>;
  readonly reservedCount: number;
  readonly entries: readonly AssetRegistryEntry[];
}

/** 用户（或 AI）选定的目标组合规格：所有选择与推导输入都收敛在这一份数据里。 */
export interface CompositionSpec {
  readonly name: string;
  readonly renderMode: string;
  readonly renderer: string;
  readonly themeId?: string;
  readonly shellId?: string;
  readonly storageAdapterId?: string;
  readonly deploymentTargetId?: string;
  readonly profileId?: string;
  readonly publicAccess?: boolean;
  readonly multiUserWrite?: boolean;
}

export type CompositionDiagnosticCode =
  | 'UNKNOWN_RENDER_MODE'
  | 'RENDERER_NOT_REGISTERED'
  | 'RENDERER_RESERVED'
  | 'CLIENT_RUNTIME_RESERVED'
  | 'CLIENT_RENDERER_MISMATCH'
  | 'STATIC_MULTI_USER_WRITE_CONFLICT'
  | 'STORAGE_ADAPTER_NOT_FOUND'
  | 'STORAGE_ADAPTER_RESERVED'
  | 'DEPLOYMENT_TARGET_NOT_FOUND'
  | 'DEPLOYMENT_TARGET_RESERVED'
  | 'PUBLIC_ACCESS_NETWORK_CONFIG';

export interface CompositionDiagnostic {
  readonly code: CompositionDiagnosticCode;
  readonly severity: 'error' | 'warning';
  readonly message: string;
}

export interface CompositionResult {
  readonly spec: CompositionSpec;
  readonly ok: boolean;
  readonly resolved: {
    readonly renderMode: string;
    readonly host: string;
    readonly client: string;
    readonly renderer: string;
  } | null;
  readonly hostLongRunning: boolean | null;
  readonly storageMechanism: string | null;
  readonly deploymentPublicByDefault: boolean | null;
  readonly diagnostics: readonly CompositionDiagnostic[];
  readonly replaceability: readonly string[];
}
