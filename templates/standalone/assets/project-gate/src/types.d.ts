// project-gate 内部共享类型声明（纯类型，无运行时代码；实现位于 admission.ts）
export interface GateDefinition {
  platform: {
    buckets: Record<string, { side: string; kinds?: Record<string, unknown> | undefined }>;
    experimental: { slot: string };
    inbox: { slot: string };
    capabilityPackage: { contractSurfacePatterns: string[] };
  };
  project: {
    topLevelDirs: {
      allowed: string[];
      required: string[];
      forbidden: string[];
      allowedEntryFiles: string[];
      projectConfigFile: string;
    };
    contracts: {
      dir: string;
      allowedPatterns: string[];
      forbiddenContentPatterns: string[];
    };
    assetSideRule: {
      projectSideFields: string[];
      allowedAssetSidesByProjectSide: Record<string, string[]>;
    };
  };
  structure: {
    projectSurface: {
      faces: string[];
      forbiddenPatterns: string[];
      ignoreDirNames?: string[] | undefined;
      maxDirDepth: number;
    };
    limits: {
      sourceExtensions: string[];
      countedFileExcludeDirs?: string[] | undefined;
      maxSourceLines: number;
    };
    depth: { maxDirDepthFromRepoRoot: number };
  };
  asset: {
    admission: {
      requiredProvenanceFields: string[];
      provenanceFile: string;
      provenanceFormat: string;
      unknownVersion: string;
      semverPattern: string;
      sha256Pattern: string;
      datePattern: string;
    };
  };
  definitions: unknown[];
  invariants: { directoryCount: number; [key: string]: unknown };
  [key: string]: unknown;
}

export interface GateManifestEntry {
  asset: string;
  version?: string | undefined;
  semver: string;
  date?: string | undefined;
  source: string;
  side?: string | undefined;
  contractSurface?: boolean | undefined;
  removable?: boolean | undefined;
}

export interface GateManifest {
  entries: GateManifestEntry[];
  [key: string]: unknown;
}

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

export interface CheckProjectDirOptions {
  def?: GateDefinition | undefined;
  manifest?: GateManifest | undefined;
  allowLegacyOutDir?: boolean | undefined;
}

export interface Provenance {
  provenanceFormat?: string | undefined;
  asset?: string | undefined;
  version?: string | undefined;
  date?: string | undefined;
  source?: string | undefined;
  sha256?: string | undefined;
  side?: string | undefined;
  admission?: { versioned?: boolean; contractSurface?: boolean; removable?: boolean } | undefined;
  [key: string]: unknown;
}

export interface GateDerived {
  allowedDirs: string[];
  requiredDirs: string[];
  forbiddenDirs: string[];
  allowedEntryFiles: string[];
  projectConfigFile: string;
  slotNames: string[];
  sides: string[];
  kinds: Set<string>;
  sideFields: string[];
  allowedAssetSidesByProjectSide: Record<string, string[]>;
  provenanceFields: string[];
  provenanceFile: string;
  provenanceFormat: string;
  unknownVersion: string;
  semverRe: RegExp;
  sha256Re: RegExp;
  dateRe: RegExp;
  contractRes: RegExp[];
  contractAllowedRe: RegExp[];
  contractForbiddenRe: RegExp[];
  contractsDir: string;
  surfaceFaces: string[];
  surfaceForbidden: RegExp[];
  surfaceIgnore: Set<string>;
  surfaceMaxDepth: number;
  sourceExtensions: string[];
  sourceExcludeDirs: Set<string>;
  maxSourceLines: number;
  depthMaxDir: number;
}

export interface ListedDir {
  rel: string;
  name: string;
  depth: number;
}

export interface ManifestEntryHit {
  entry?: GateManifestEntry | null;
  error?: string;
}
