/** 自包含产品准入契约：项目布局自适应，验证声明、运行目标、源码政策、安全边界与能力副本。 */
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
  manifestSchema: string;
  sourceLanguage: string;
  moduleSystem: string;
  generatedDirectories: string[];
  ignoredDirectories: string[];
  provenanceFields: string[];
}
export declare function checkProjectDir(dir: string, options?: Record<string, unknown>): GateProjectResult;
export declare function gateProfile(): GateProfile;
export declare function loadGateDefinition(): Record<string, unknown>;
export declare function loadGateManifest(): Record<string, unknown>;
export declare function listRelFiles(root: string, ignore?: Set<string>): string[];