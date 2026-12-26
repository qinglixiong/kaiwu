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
export interface GateDefinition {
  schema: string;
  projectManifestFile: string;
  productManifestSchema: string;
  assetManifestFile: string;
  sourcePolicy: { language: string; moduleSystem: string; nonTypeScriptExtensions: string[]; generatedDirectories: string[]; ignoredDirectories: string[] };
  security: { secretFilePatterns: string[]; privateKeyMarkers: string[] };
  capability: { provenanceFile: string; provenanceFormat: string; requiredProvenanceFields: string[]; semverPattern: string; sha256Pattern: string; datePattern: string; contractSurfacePatterns: string[] };
}
export interface GateManifestEntry {
  asset: string; version?: string; semver?: string; date?: string; source?: string; side?: string;
  contractSurface?: boolean; removable?: boolean;
}
export interface GateManifest { entries: GateManifestEntry[]; }
export interface CheckProjectDirOptions { policy?: GateDefinition; manifest?: GateManifest; }
export interface Provenance {
  provenanceFormat?: string; asset?: string; version?: string; date?: string; source?: string;
  sha256?: string; side?: string; admission?: { versioned?: boolean; contractSurface?: boolean; removable?: boolean };
  [key: string]: unknown;
}