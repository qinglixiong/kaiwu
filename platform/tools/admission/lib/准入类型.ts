/**
 * 准入与能力资产的共享类型定义（纯类型，编译后擦除）。
 * 仅供 legacy v1 回滚/历史审计；现行产品准入使用 public/test-suites/project-gate v0.2.0。
 */

/* ---------- 准入定义结构 ---------- */

export interface KindDefinition {
  zh?: string;
  is: string;
}

export interface BucketDefinition {
  side: string;
  is: string;
  kinds: Record<string, KindDefinition>;
}

export interface SlotDefinition {
  is: string;
  slot: string;
  path: string;
  inFormalBuckets?: boolean;
}

export interface CapabilityPackageDefinition {
  is?: string;
  descriptorFile: string;
  requiredFields: string[];
  versionFileNames?: string[];
  sourcePattern: string;
  contractSurfacePatterns: string[];
  packageNamePattern: string;
}

export interface PackageShapeDefinition {
  is: string;
  requiredFiles: string[];
  allowedRoleDirs: string[];
  requiredRoleDirs: string[];
  maxDirDepth: number;
  forbiddenPatterns?: string[];
  ignoreDirNames?: string[];
}

export interface ProjectSurfaceDefinition {
  is: string;
  faces: string[];
  forbiddenPatterns?: string[];
  maxDirDepth: number;
  ignoreDirNames?: string[];
}

export interface DepthDerivationDefinition {
  is?: string;
  base?: string;
  countFileNameAsSegment?: boolean;
  pathSegmentsIsDirDepthPlusOne?: boolean;
  scopeRoots?: string[];
  ignoreDirNames?: string[];
}

export interface DepthDefinition {
  is: string;
  maxDirDepthFromRepoRoot: number;
  maxPathSegmentsFromRepoRoot: number;
  derivation: DepthDerivationDefinition;
}

export interface LimitsDefinition {
  is?: string;
  maxFilesPerPackage: number;
  maxSourceFilesPerPackage: number;
  maxSourceLines: number;
  maxContractLines: number;
  contractFileName: string;
  sourceDirs: string[];
  sourceExtensions: string[];
  countedFileExcludeDirs?: string[];
  countedFileExcludeHidden?: boolean;
}

export interface StructureDefinition {
  is?: string;
  packageShape: PackageShapeDefinition;
  projectSurface: ProjectSurfaceDefinition;
  depth: DepthDefinition;
  limits: LimitsDefinition;
}

export interface AiFirstDefinition {
  is: string;
  minimalUnit: { is?: string; scopes: string[] };
  changeEqualsVerification: { is: string; scopeFields?: string[] };
  predictableCostUpperBound?: { is?: string };
  lightweightGateWithVisibleProgress?: { is?: string };
  guardrails: { is?: string; items: string[] };
}

export interface ContractsDefinition {
  is: string;
  dir: string;
  fixedNames: string[];
  patternNames: string[];
  allowedPatterns: string[];
  declarationsOnly?: boolean;
  forbiddenContentPatterns: string[];
}

export interface TopLevelDirsDefinition {
  is: string;
  allowed: string[];
  required: string[];
  forbidden: string[];
  allowedEntryFiles: string[];
  projectConfigFile: string;
  dataDirs: string[];
}

export interface AssetAdmissionDefinition {
  is: string;
  conditions?: Record<string, { is: string }>;
  allConditions: string[];
  requiredProvenanceFields: string[];
  provenanceFile: string;
  semverPattern: string;
  sha256Pattern: string;
  datePattern: string;
  unknownVersion: string;
  provenanceFormat: string;
}

export interface AdmissionDefinition {
  schema?: string;
  invariants: { directoryCount: number };
  project: {
    topLevelDirs: TopLevelDirsDefinition;
    contracts: ContractsDefinition;
    assetSideRule: {
      is: string;
      projectSideFields: string[];
      allowedAssetSidesByProjectSide: Record<string, string[]>;
      undeclaredSide?: { policy?: string; is?: string };
    };
  };
  platform: {
    bucketAliases?: Record<string, string>;
    buckets: Record<string, BucketDefinition>;
    experimental: SlotDefinition;
    inbox: SlotDefinition;
    capabilityPackage: CapabilityPackageDefinition;
  };
  structure: StructureDefinition;
  aiFirst: AiFirstDefinition;
  asset: { admission: AssetAdmissionDefinition };
  governance: { excluded: { is: string; paths: string[] } };
  definitions: Array<{ id: string; directory: string; is: string; source: string }>;
}

/* ---------- 派生视图 ---------- */

export interface Derived {
  bucketNames: string[];
  aliases: Record<string, string>;
  allKinds: Set<string>;
  canonicalBucket: (name: string) => string;
  sides: string[];
  kindsOf: (bucket: string) => string[];
  allowedDirs: string[];
  requiredDirs: string[];
  forbiddenDirs: string[];
  allowedEntryFiles: string[];
  sideFields: string[];
  allowedAssetSidesByProjectSide: Record<string, string[]>;
  provenanceFields: string[];
  provenanceFile: string;
  semverRe: RegExp;
  sha256Re: RegExp;
  dateRe: RegExp;
  nameRe: RegExp;
  sourceRe: RegExp;
  descriptorFile: string;
  descriptorFields: string[];
  contractRes: RegExp[];
  allConditions: string[];
  unknownVersion: string;
  provenanceFormat: string;
  unknownVersionNote: string;
  depthMaxDir: number;
  depthMaxPathSegments: number;
  limits: LimitsDefinition;
  contracts: ContractsDefinition;
  contractAllowedRe: RegExp[];
  contractForbiddenRe: RegExp[];
  slotNames: string[];
  slotPaths: string[];
  aiFirst: AiFirstDefinition;
  projectConfigFile: string;
  dataDirs: string[];
}

export interface DerivedStructure {
  shape: PackageShapeDefinition;
  surface: ProjectSurfaceDefinition;
  depth: DepthDefinition;
  limits: LimitsDefinition;
  contracts: ContractsDefinition;
  requiredFiles: string[];
  allowedRoleDirs: string[];
  requiredRoleDirs: string[];
  shapeMaxDepth: number;
  shapeForbidden: RegExp[];
  shapeIgnore: Set<string>;
  surfaceFaces: string[];
  surfaceForbidden: RegExp[];
  surfaceMaxDepth: number;
  surfaceIgnore: Set<string>;
  depthMaxDir: number;
  depthMaxPathSegments: number;
  depthIgnore: Set<string>;
  depthRootNames: string[];
  limitMaxFiles: number;
  limitMaxSourceFiles: number;
  limitMaxSourceLines: number;
  limitMaxContractLines: number;
  limitContractFile: string;
  limitSourceDirs: string[];
  limitSourceExtensions: Set<string>;
  limitExcludeDirs: Set<string>;
  limitExcludeHidden: boolean;
  contractAllowedRe: RegExp[];
  contractForbiddenRe: RegExp[];
}

/* ---------- 资产版本清单与出处凭证 ---------- */

export interface ManifestEntry {
  asset: string;
  version?: string;
  semver?: string;
  date?: string;
  source?: string;
  side?: string;
  contractSurface?: boolean;
  removable?: boolean;
  legacySource?: boolean;
}

export interface AssetManifest {
  resolution?: { unknownVersionNote?: string; keys?: string[] };
  entries: ManifestEntry[];
}

export interface ProvenanceAdmission {
  versioned: boolean;
  contractSurface: boolean;
  removable: boolean;
}

export interface Provenance {
  provenanceFormat: string;
  asset: string;
  version: string;
  date: string;
  source: string;
  sha256: string;
  side: string;
  bucket?: string;
  kind?: string;
  files: number;
  contractTests: string[];
  admission: ProvenanceAdmission;
  upgrade: string;
}

export interface CapabilityDescriptor {
  version?: string;
  source?: string;
  contractSurface?: boolean;
  removable?: boolean;
  bucket?: string;
  kind?: string;
  dependencies?: unknown[];
  publicSurface?: unknown[];
  [key: string]: unknown;
}

/* ---------- 判定结果 ---------- */

export interface AdmissionConditions {
  versioned: boolean;
  contractSurface: boolean;
  removable: boolean;
}

export interface AssetAdmissionResult {
  ok: boolean;
  asset: string;
  version: string | null;
  resolvedVersion: string | null;
  note: string;
  conditions: AdmissionConditions;
  errors: string[];
}

export interface ProjectCheckResult {
  ok: boolean;
  dir: string;
  projectSide: string | null;
  assets: AssetAdmissionResult[];
  notes: string[];
  errors: string[];
}

export interface BucketPackageResult {
  bucket: string;
  kind: string;
  capability: string;
  ok: boolean;
}

export interface BucketCheckResult {
  ok: boolean;
  dir: string;
  bucket: string | null;
  kinds: string[];
  packages: BucketPackageResult[];
  notes: string[];
  errors: string[];
}

export interface StructureCheckOptions {
  scopeRoot?: string | undefined;
}

export interface AdmissionOptions {
  def?: AdmissionDefinition | undefined;
  allowLegacyOutDir?: boolean | undefined;
  structureBaseline?: StructureCheckOptions | undefined;
}

export interface AdmissionSelfTestApi {
  derived: (def: AdmissionDefinition) => Derived;
  validateDefinition: (def: AdmissionDefinition) => { ok: boolean; errors: string[] };
  checkProjectDir: (dir: string, manifest: AssetManifest, options?: AdmissionOptions) => ProjectCheckResult;
  checkAssetAdmission: (assetDir: string, manifest: AssetManifest, options?: AdmissionOptions) => AssetAdmissionResult;
  checkPlatformBucket: (
    dir: string,
    manifest: AssetManifest,
    options?: { def?: AdmissionDefinition | undefined },
  ) => BucketCheckResult;
}
