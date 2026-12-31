export declare const PAGE_LAYOUT_SCHEMA_ID: 'kaiwu.page-layout/1';
export declare const PAGE_LAYOUT_IDS: readonly ['single', 'split-detail', 'two-column'];
export type PageLayoutId = 'single' | 'split-detail' | 'two-column';
export declare const PAGE_LAYOUT_REQUIREMENTS: readonly ['second-column', 'independent-scrolling', 'floating-layer'];
export type PageLayoutRequirement = 'second-column' | 'independent-scrolling' | 'floating-layer';
export declare const PAGE_REGION_ROLES: readonly ['primary', 'secondary', 'auxiliary'];
export type PageRegionRole = 'primary' | 'secondary' | 'auxiliary';
export declare const PAGE_REGION_WIDTHS: readonly ['narrow', 'medium', 'wide', 'fluid'];
export type PageRegionWidth = 'narrow' | 'medium' | 'wide' | 'fluid';
export declare const PAGE_SCROLL_OWNERS: readonly ['page', 'region'];
export type PageScrollOwner = 'page' | 'region';
export declare const PAGE_REGION_SCROLL: readonly ['scroll', 'fixed'];
export type PageRegionScroll = 'scroll' | 'fixed';
export declare const INSERTION_CONTENT_KINDS: readonly ['content', 'actions', 'detail', 'notice'];
export type InsertionContentKind = 'content' | 'actions' | 'detail' | 'notice';
export declare const PAGE_LAYOUT_BREAKPOINTS: readonly ['tablet', 'mobile'];
export type PageLayoutBreakpoint = 'tablet' | 'mobile';

export interface PageLayoutRegion {
  id: string;
  label: string;
  role: PageRegionRole;
  weight: number;
  minWidth: PageRegionWidth;
  collapsible: boolean;
}
export interface PageLayoutInsertionPoint {
  id: string;
  region: string;
  accepts: readonly InsertionContentKind[];
}
export interface PageLayoutScroll {
  owner: PageScrollOwner;
  regions?: Readonly<Record<string, PageRegionScroll>>;
}
export interface PageLayoutBreakpointAdjustment {
  breakpoint: PageLayoutBreakpoint;
  hiddenRegions?: readonly string[];
}
export interface PageLayoutDeclaration {
  schema: 'kaiwu.page-layout/1';
  id: PageLayoutId;
  title: string;
  description?: string;
  regions: readonly PageLayoutRegion[];
  scroll: PageLayoutScroll;
  insertionPoints: readonly PageLayoutInsertionPoint[];
  responsive: readonly PageLayoutBreakpointAdjustment[];
  requires: readonly PageLayoutRequirement[];
}
export declare const PAGE_LAYOUT_DECLARATIONS: Readonly<Record<PageLayoutId, PageLayoutDeclaration>>;

export interface PageLayoutValidationResult {
  ok: boolean;
  errors: readonly string[];
}
export declare function validatePageLayoutDeclaration(value: unknown): PageLayoutValidationResult;
export declare function validateDeclaredPageLayouts(): PageLayoutValidationResult;
export declare function visibleRegions(layout: PageLayoutDeclaration, breakpoint?: PageLayoutBreakpoint | 'desktop'): readonly PageLayoutRegion[];
export declare function regionScroll(layout: PageLayoutDeclaration, regionId: string, breakpoint?: PageLayoutBreakpoint | 'desktop'): PageRegionScroll;

export interface LayoutCompatibilityInput {
  provided: readonly PageLayoutRequirement[];
}
export interface LayoutCompatibilityResult {
  ok: boolean;
  code: 'incompatible-shell-layout' | null;
  missing: readonly PageLayoutRequirement[];
}
export declare function checkLayoutCompatibility(layout: PageLayoutDeclaration, shell: LayoutCompatibilityInput): LayoutCompatibilityResult;
export declare function pageLayoutById(id: PageLayoutId): PageLayoutDeclaration;

export declare const SHELL_LAYOUT_ANSWER_SCHEMA_ID: 'kaiwu.page-layout-answer/1';
export interface ShellLayoutCapabilityAnswer {
  requirement: PageLayoutRequirement;
  basis: string;
}
export interface ShellLayoutAnswer {
  schema: 'kaiwu.page-layout-answer/1';
  shell: string;
  answers: readonly ShellLayoutCapabilityAnswer[];
}
export declare function validateShellLayoutAnswer(value: unknown): PageLayoutValidationResult;
export declare function shellProvides(answer: ShellLayoutAnswer): readonly PageLayoutRequirement[];
export declare function checkShellLayoutAnswer(answer: ShellLayoutAnswer, layout: PageLayoutDeclaration): LayoutCompatibilityResult;

export declare const PAGE_LAYOUT_USAGE_SCHEMA_ID: 'kaiwu.page-layout-usage/1';
export interface PageInsertion {
  point: string;
  kind: InsertionContentKind;
}
export interface PageLayoutUsage {
  schema: 'kaiwu.page-layout-usage/1';
  page: string;
  layout: PageLayoutId;
  insertions: readonly PageInsertion[];
}
export interface PageLayoutUsageCheck {
  ok: boolean;
  code: 'unknown-insertion-point' | 'unaccepted-content-kind' | 'missing-content-insertion' | null;
  errors: readonly string[];
}
export declare function validatePageLayoutUsage(value: unknown): PageLayoutValidationResult;
export declare function checkPageLayoutUsage(usage: PageLayoutUsage, layout: PageLayoutDeclaration): PageLayoutUsageCheck;

export interface PageLayoutTracks {
  breakpoint: PageLayoutBreakpoint | 'desktop';
  regions: readonly { id: string; weight: number; track: string; scroll: PageRegionScroll }[];
  columns: string;
  hidden: readonly string[];
}
export declare function layoutTracks(layout: PageLayoutDeclaration, breakpoint?: PageLayoutBreakpoint | 'desktop'): PageLayoutTracks;
