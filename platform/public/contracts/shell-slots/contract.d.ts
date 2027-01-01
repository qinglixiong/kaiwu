export declare const SHELL_SLOTS_SCHEMA_ID: 'kaiwu.shell-slots/2';

export declare const SHELL_SLOT_GROUPS: readonly ['global', 'navigation', 'content'];
export type ShellSlotGroup = 'global' | 'navigation' | 'content';
export interface ShellSlotGroupDefinition {
  id: ShellSlotGroup;
  label: string;
  description: string;
}
export declare const SHELL_GROUP_DEFINITIONS: readonly ShellSlotGroupDefinition[];

export declare const SHELL_SLOT_IDS: readonly [
  'project-switcher',
  'brand',
  'notifications',
  'user-menu',
  'overlay',
  'primary-nav',
  'topbar',
  'tabs',
  'page-header',
  'main',
  'detail-panel',
  'footer',
];
export type ShellSlotId =
  | 'project-switcher'
  | 'brand'
  | 'notifications'
  | 'user-menu'
  | 'overlay'
  | 'primary-nav'
  | 'topbar'
  | 'tabs'
  | 'page-header'
  | 'main'
  | 'detail-panel'
  | 'footer';

export interface ShellSlotDefinition {
  id: ShellSlotId;
  group: ShellSlotGroup;
  label: string;
  description: string;
  baseline: boolean;
  order: number;
}
export declare const SHELL_SLOT_DEFINITIONS: readonly ShellSlotDefinition[];
export declare const BASELINE_SLOTS: readonly ShellSlotId[];
export declare function shellSlotDefinition(slot: ShellSlotId): ShellSlotDefinition;

export declare const SHELL_FEATURES: readonly [
  'rail-collapse',
  'drawer',
  'tabs',
  'project-switcher',
  'right-overlay',
  'bottom-status',
  'theme-toggle',
  'dock-bar',
  'flush-layout',
  'keyboard-shortcuts',
  'motion-reduce',
  'settings-center',
];
export type ShellFeatureId =
  | 'rail-collapse'
  | 'drawer'
  | 'tabs'
  | 'project-switcher'
  | 'right-overlay'
  | 'bottom-status'
  | 'theme-toggle'
  | 'dock-bar'
  | 'flush-layout'
  | 'keyboard-shortcuts'
  | 'motion-reduce'
  | 'settings-center';
export declare const BASELINE_FEATURES: readonly ShellFeatureId[];

export declare const SHELL_CAPABILITY_STATES: readonly ['provided', 'degraded', 'unsupported'];
export type ShellCapabilityState = 'provided' | 'degraded' | 'unsupported';

export declare const SHELL_BREAKPOINTS: readonly ['desktop', 'tablet', 'mobile'];
export type ShellBreakpoint = 'desktop' | 'tablet' | 'mobile';

export declare const SHELL_REGION_ROLES: readonly ['side', 'header', 'tabs', 'content', 'footer', 'overlay', 'drawer', 'custom'];
export type ShellRegionRole = 'side' | 'header' | 'tabs' | 'content' | 'footer' | 'overlay' | 'drawer' | 'custom';

export interface ShellRegionRolePlacement {
  layer: 'inline' | 'floating';
  axis?: 'column' | 'row';
  edge: 'start' | 'end';
}

export declare const SHELL_REGION_ROLE_PLACEMENT: Readonly<Record<ShellRegionRole, ShellRegionRolePlacement>>;

export declare const SHELL_ADAPTER_KINDS: readonly ['native', 'web-component', 'iframe'];
export type ShellAdapterKind = 'native' | 'web-component' | 'iframe';

export interface ShellRegionDefinition {
  id: string;
  label: string;
  role: ShellRegionRole;
  description?: string;
}
export declare const SHELL_SLOT_ANCHOR_ATTRIBUTE: 'data-kw-slot';
export declare function slotAnchorSelector(slotId: string): string;
export interface ShellSlotPlacement {
  region: string;
  presentation: string;
  order?: number;
  anchor?: string;
}
export interface ShellSlotBinding {
  default: ShellSlotPlacement;
  desktop?: ShellSlotPlacement;
  tablet?: ShellSlotPlacement;
  mobile?: ShellSlotPlacement;
}
export type ShellDegradationMode = 'inline' | 'replace';
export interface ShellDegradation {
  target: string;
  mode: ShellDegradationMode;
}
export interface ShellSlotCapability {
  state: ShellCapabilityState;
  degradation?: ShellDegradation;
  binding?: ShellSlotBinding;
}
export interface ShellFeatureCapability {
  state: ShellCapabilityState;
  degradation?: ShellDegradation;
}
export interface ShellLayoutDeclaration {
  schema: 'kaiwu.shell-slots/2';
  layout: string;
  version: string;
  title: string;
  description?: string;
  adapter?: ShellAdapterKind;
  regions: readonly ShellRegionDefinition[];
  slots: Readonly<Record<ShellSlotId, ShellSlotCapability>>;
  features: Readonly<Record<ShellFeatureId, ShellFeatureCapability>>;
}
export interface ShellContractValidationResult {
  ok: boolean;
  errors: readonly string[];
}
export declare function validateShellLayout(value: unknown): ShellContractValidationResult;

export interface ResolvedShellSlot {
  slot: ShellSlotId;
  state: ShellCapabilityState;
  resolvedSlot: ShellSlotId | null;
  chain: readonly ShellSlotId[];
}
export declare function resolveShellSlot(layout: ShellLayoutDeclaration, slot: ShellSlotId): ResolvedShellSlot;
export declare function placementFor(layout: ShellLayoutDeclaration, slot: ShellSlotId, breakpoint?: ShellBreakpoint): ShellSlotPlacement | null;
export interface ShellRegionSlotEntry {
  slot: ShellSlotId;
  resolvedSlot: ShellSlotId;
  region: string;
  presentation: string;
  order: number;
}
export declare function slotsInRegion(layout: ShellLayoutDeclaration, regionId: string, breakpoint?: ShellBreakpoint): ShellRegionSlotEntry[];

export interface ResolvedShellFeature {
  feature: ShellFeatureId;
  state: ShellCapabilityState;
  resolvedBy: string | null;
  targetKind: 'feature' | 'slot' | null;
  chain: readonly string[];
}

export interface ShellPageRequirement {
  id: string;
  title?: string;
  requires?: readonly ShellSlotId[];
  requiresFeatures?: readonly string[];
}
export interface ShellProjectProfile {
  id?: string;
  layout: string;
  pages: readonly ShellPageRequirement[];
}
export interface ShellPreflightDiagnostic {
  code: 'unknown-slot' | 'unsupported-slot' | 'unknown-feature' | 'unsupported-feature' | 'invalid-profile';
  pageId?: string;
  item: string;
  message: string;
}
export interface ShellPreflightWarning {
  code: 'degraded-slot' | 'degraded-feature';
  pageId?: string;
  item: string;
  target: string;
  message: string;
}
export interface ShellPreflightResult {
  ok: boolean;
  layout: string;
  diagnostics: readonly ShellPreflightDiagnostic[];
  warnings: readonly ShellPreflightWarning[];
}
export declare function preflightShellSwitch(target: ShellLayoutDeclaration, profile: ShellProjectProfile): ShellPreflightResult;