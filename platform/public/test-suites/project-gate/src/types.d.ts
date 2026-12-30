// project-gate 0.5.1 内部共享类型声明（纯类型，无运行时代码；实现位于 admission.ts / context.ts / schema.ts）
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

export interface CheckProjectDirOptions {
  policy?: Record<string, unknown>;
  manifest?: { entries?: Array<Record<string, unknown>> };
  productSchema?: Record<string, unknown>;
  allowLegacyOutDir?: boolean;
}

export interface CapabilityDecl {
  id: string;
  version: string;
  deliveryMode: 'vendored-copy' | 'dependency' | 'remote-adapter';
  contractVersion: string;
}

export interface ProductContextEntry {
  id: string;
  kind: 'user-requirement' | 'user-preference' | 'reference' | 'ai-suggestion' | 'approved-decision' | 'unknown' | 'assumption' | 'task';
  statement: string;
  status: 'open' | 'confirmed' | 'approved' | 'rejected' | 'superseded' | 'completed';
  source?: string;
  approvedBy?: string;
  affects?: string[];
}

export interface ProjectContext {
  schema: 'kaiwu.project-context/1';
  projectId: string;
  updatedAt: string;
  intent: string;
  entries: ProductContextEntry[];
  acceptance: Array<{ id: string; statement: string; status: 'pending' | 'passed' | 'failed'; verifiedBy?: string }>;
  evidence: Array<{ kind: 'test' | 'build' | 'run' | 'deploy' | 'review'; summary: string; result: 'pass' | 'fail' | 'not-run'; reference?: string; recordedAt?: string }>;
}