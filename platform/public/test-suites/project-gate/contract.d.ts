/** 项目级质量门契约（只声明，无运行时逻辑）。project-gate 0.2.0：自适应项目声明 + 语义映射 + 能力副本 provenance。 */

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
  projectSides: string[];
  manifestSchema: string | null;
  assets: GateAssetResult[];
  notes: string[];
  errors: string[];
}

export interface GateProfile {
  manifestSchema: string;
  contextSchema: string;
  legacySchemas: string[];
  sourceLanguage: string;
  moduleSystem: string;
  nonTypeScriptExtensions: string[];
  ignoredDirectories: string[];
  provenanceFields: string[];
  commands: { required: string[]; allowed: string[] };
}

/** 校验产品目录：project.config.json（kaiwu.product/2，兼容旧 schema）、语义路径映射、argv 命令安全、模块依赖图、能力副本 provenance 与卸载证据。 */
export declare function checkProjectDir(dir: string, options?: Record<string, unknown>): GateProjectResult;

/** 返回随包冻结的 schema 与规则摘要。 */
export declare function gateProfile(): GateProfile;

/** 读取随包冻结的准入策略 / 资产版本清单 / 产品声明 Schema。 */
export declare function loadGateDefinition(): Record<string, unknown>;
export declare function loadGateManifest(): Record<string, unknown>;
export declare function loadProductSchema(): Record<string, unknown>;

/** 读取并校验项目上下文 kaiwu.project-context/1。 */
export declare function readProjectContext(root: string, relativePath: string): { path: string; value: unknown; validation: { ok: boolean; errors: string[]; entries: number; acceptance: number; evidence: number } };
export declare function validateProjectContext(value: unknown, expectedProjectId?: string): { ok: boolean; errors: string[]; entries: number; acceptance: number; evidence: number };
export declare const PROJECT_CONTEXT_SCHEMA_ID: 'kaiwu.project-context/1';