/** 项目级质量门契约（只声明，无运行时逻辑）。 */

export interface GateAssetResult {
  asset: string;
  version: string | null;
  conditions: { versioned: boolean; contractSurface: boolean; removable: boolean };
  errors: string[];
  note: string;
}

export interface GateProjectResult {
  ok: boolean;
  dir: string;
  projectSide: string | null;
  assets: GateAssetResult[];
  notes: string[];
  errors: string[];
}

export interface GateProfile {
  allowedDirs: string[];
  requiredDirs: string[];
  forbiddenDirs: string[];
  allowedEntryFiles: string[];
  provenanceFields: string[];
  depthMaxDir: number;
  limits: { maxSourceLines: number; maxDirDepthFromRepoRoot: number };
  contractAllowedPatterns: string[];
}

/** 自包含检查单个项目目录的顶层准入、面内结构、契约声明集与复制资产凭证。 */
export declare function checkProjectDir(dir: string, options?: Record<string, unknown>): GateProjectResult;

/** 返回随包固定的准入词表与上限，供项目门禁生成摘要。 */
export declare function gateProfile(): GateProfile;

/** 读取随包固定的准入定义 / 资产版本清单（升级本包时一起显式同步）。 */
export declare function loadGateDefinition(): Record<string, unknown>;
export declare function loadGateManifest(): Record<string, unknown>;