export declare const TEMPLATE_INSTANCE_SCHEMA_ID: 'kaiwu.template-instance/1';
export declare const TEMPLATE_SOURCE_KINDS: readonly ['local-fs', 'private-registry', 'hosted-catalog'];
export type TemplateSourceKind = 'local-fs' | 'private-registry' | 'hosted-catalog';
export declare const TEMPLATE_ENTITLEMENTS: readonly ['metadata', 'preview', 'export'];
export type TemplateEntitlement = 'metadata' | 'preview' | 'export';
export declare const TEMPLATE_THEME_MODES: readonly ['light', 'dark'];
export type TemplateThemeMode = 'light' | 'dark';
export declare const TEMPLATE_ENDS: readonly ['desktop', 'tablet', 'mobile'];
export type TemplateEnd = 'desktop' | 'tablet' | 'mobile';
export declare const TEMPLATE_PAGE_LAYOUTS: readonly ['single', 'split-detail', 'two-column'];
export type TemplatePageLayout = 'single' | 'split-detail' | 'two-column';
export declare const SUPPORTED_TEMPLATE_CONTRACTS: Readonly<{ shellSlots: 'kaiwu.shell-slots/1'; assetPreview: 'kaiwu.asset-preview/1' }>;

export interface TemplateCoordinates {
  shell: string;
  theme: string;
  themeMode: TemplateThemeMode;
  pageLayout: TemplatePageLayout;
  pageTemplate: string;
  ends: readonly TemplateEnd[];
}
export interface TemplateCase {
  id: string;
  title: string;
  values: Readonly<Record<string, string>>;
}
export interface TemplateProvenance {
  source: TemplateSourceKind;
  uri: string;
  hash?: string;
  license: { owner: string; entitlement: TemplateEntitlement; terms?: string };
}
export interface TemplateInstance {
  schema: 'kaiwu.template-instance/1';
  id: string;
  title: string;
  description?: string;
  coordinates: TemplateCoordinates;
  content: { defaultCase: string; cases: readonly TemplateCase[] };
  provenance: TemplateProvenance;
  contracts: { shellSlots: string; assetPreview: string };
}
export interface TemplateDimensions {
  shell: ReadonlySet<string>;
  theme: ReadonlySet<string>;
  themeMode: ReadonlySet<TemplateThemeMode>;
  pageLayout: ReadonlySet<TemplatePageLayout>;
  pageTemplate: ReadonlySet<string>;
  end: ReadonlySet<TemplateEnd>;
}
export interface TemplateValidationResult {
  ok: boolean;
  errors: readonly string[];
}

export declare function validateTemplateCoordinates(value: unknown, dimensions: TemplateDimensions): TemplateValidationResult;
export declare function validateTemplateInstance(value: unknown, dimensions: TemplateDimensions): TemplateValidationResult;
export declare function entitlementRank(level: TemplateEntitlement): number;
export declare function allowsEntitlement(granted: TemplateEntitlement, required: TemplateEntitlement): boolean;
export declare function templateViewKey(coordinates: TemplateCoordinates, caseId: string): string;
export declare function recomposeCoordinates(
  base: TemplateCoordinates,
  patch: Partial<TemplateCoordinates>,
  dimensions: TemplateDimensions,
): TemplateValidationResult & { coordinates?: TemplateCoordinates };
