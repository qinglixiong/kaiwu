export declare const SHELL_SLOTS_SCHEMA_ID: 'kaiwu.shell-slots/5';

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

export declare const SHELL_CONTAINER_GEOMETRIES: readonly ['main', 'horizontal', 'vertical', 'square'];
export type ShellContainerGeometry = 'main' | 'horizontal' | 'vertical' | 'square';

/** 宽高比阈值：W/H >= T 横带，W/H <= 1/T 竖条，其余是非法的 square。实测反推值，见 src。 */
export declare const SHELL_GEOMETRY_RATIO_T: 1.5;

/** 声明走向 → 应得的形状：row 横带、column 竖条。 */
export declare const SHELL_AXIS_GEOMETRY: Readonly<Record<'row' | 'column', 'horizontal' | 'vertical'>>;

/** 按宽高比给容器分类；主内容区不参与（它由布局的 mainContainer 声明），所以结果里没有 main。 */
export declare function containerGeometryOf(size: { readonly width: number; readonly height: number }): 'horizontal' | 'vertical' | 'square';

export declare const SHELL_REGION_AXES: readonly ['row', 'column'];
/** 区的物理走向：row 是横带、column 是竖条。外壳不说自己是侧栏还是顶栏，只说自己什么形状。 */
export type ShellRegionAxis = 'row' | 'column';

export declare const SHELL_REGION_STICKY_EDGES: readonly ['top', 'bottom'];
/** 整页滚时钉上沿还是下沿；不声明就随内容滚走。 */
export type ShellRegionStickyEdge = 'top' | 'bottom';

export declare const SHELL_ADAPTER_KINDS: readonly ['native', 'web-component', 'iframe'];
export type ShellAdapterKind = 'native' | 'web-component' | 'iframe';

export interface ShellRegionDefinition {
  id: string;
  label: string;
  /** 区只声明物理事实：走向、谁滚、钉哪条边、让不让安全区。不声明「这是侧栏」。 */
  axis: ShellRegionAxis;
  scroll?: ShellRegionScroll;
  sticky?: ShellRegionStickyEdge;
  safeArea?: boolean;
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
/** 落区只有一份：断点不改落区，所以没有 desktop/tablet/mobile 覆盖。 */
export interface ShellSlotBinding {
  default: ShellSlotPlacement;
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
  schema: 'kaiwu.shell-slots/5';
  layout: string;
  version: string;
  title: string;
  description?: string;
  adapter?: ShellAdapterKind;
  regions: readonly ShellRegionDefinition[];
  slots: Readonly<Record<ShellSlotId, ShellSlotCapability>>;
  features: Readonly<Record<ShellFeatureId, ShellFeatureCapability>>;
  /** 并列的布局算法 id（同目录 `layouts/<id>.json`），顺序即资产总览的展示顺序。 */
  layouts: readonly string[];
  /** 这个入口默认用哪套算法，必须是 layouts 之一。 */
  defaultLayout: string;
  /** 承载位：窄档把哪些区收进抽屉 / 浮层。不占常驻面积，不算容器。 */
  surfaces?: Readonly<Partial<Record<ShellSurface, readonly string[]>>>;
}

/** 磁盘上的外壳声明（`form.json`）：有哪几个容器、能力上允许哪些槽位；落区在布局档里。 */
export interface ShellFormDeclaration extends Omit<ShellLayoutDeclaration, 'slots'> {
  slots: Readonly<Partial<Record<ShellSlotId, { state: ShellCapabilityState }>>>;
}

/** 一套布局档里跟落区有关的那部分（结构上等同布局算法的 `containers` / `degraded`）。 */
export interface ShellPlacementSource {
  readonly containers?: Readonly<Record<string, readonly {
    readonly slot: string;
    readonly anchor?: string;
    readonly presentation?: string;
    readonly section?: ShellSlotSection;
  }[]>>;
  readonly degraded?: Readonly<Record<string, { readonly target: string; readonly mode?: ShellDegradationMode }>>;
}

export declare function placementsFrom(source: ShellPlacementSource): Readonly<Record<ShellSlotId, ShellSlotCapability>>;
export declare function withLayoutPlacements(declaration: ShellFormDeclaration, source: ShellPlacementSource): ShellLayoutDeclaration;
export interface ShellContractValidationResult {
  ok: boolean;
  errors: readonly string[];
}
export declare function validateShellLayout(value: unknown): ShellContractValidationResult;
/** 磁盘形状的轻校验：容器、能力状态、登记关系；落区合法性由验证合并后的 `validateShellLayout` 判。 */
export declare function validateShellForm(value: unknown): ShellContractValidationResult;

export interface ResolvedShellSlot {
  slot: ShellSlotId;
  state: ShellCapabilityState;
  resolvedSlot: ShellSlotId | null;
  chain: readonly ShellSlotId[];
}
export declare function resolveShellSlot(layout: ShellLayoutDeclaration, slot: ShellSlotId): ResolvedShellSlot;
export declare function placementFor(layout: ShellLayoutDeclaration, slot: ShellSlotId): ShellSlotPlacement | null;
export interface ShellRegionSlotEntry {
  slot: ShellSlotId;
  resolvedSlot: ShellSlotId;
  region: string;
  presentation: string;
  order: number;
}
export declare function slotsInRegion(layout: ShellLayoutDeclaration, regionId: string): ShellRegionSlotEntry[];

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