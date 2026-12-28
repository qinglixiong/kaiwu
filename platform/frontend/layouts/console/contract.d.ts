export type ShellRegion = 'rail' | 'topbar' | 'tabstrip' | 'content' | 'bottom';
export type ShellOverlaySlot = 'right-overlay';
export type ShellMode = 'local' | 'hosted' | 'hybrid';
export type ShellSlot = 'rail' | 'rail-footer' | 'topbar' | 'tabstrip' | 'content' | 'bottom' | 'overlay';

export interface ShellStateOptions {
  viewportWidth?: number; viewportHeight?: number; railCollapsed?: boolean;
  rightOpen?: boolean; railPreferred?: number; rightRatio?: number;
}
export interface ShellState {
  mode: 'docked' | 'drawer';
  regions: readonly ShellRegion[];
  railWidth: number;
  grid: { columns: string; rows: string; areas: string };
  rightBox: { top: number; bottom: number; left: number | null; right: number | null; width: number | null } | null;
}
export declare const REGIONS: readonly ShellRegion[];
export declare const OVERLAY_SLOTS: readonly ShellOverlaySlot[];
export declare const GEOMETRY: Readonly<Record<string, unknown>>;
export declare const GEOMETRY_VARS: Readonly<Record<string, readonly string[]>>;
export declare function geometryValue(path: readonly string[]): unknown;
export declare function isDrawer(viewportWidth: number, breakpoint?: number): boolean;
export declare function isOverlaySlot(id: string): boolean;
export declare function railWidth(collapsed: boolean, preferred?: number): number;
export declare function gridTemplate(opts?: { collapsed?: boolean; drawer?: boolean }): { columns: string; rows: string; areas: string };
export declare function rightOverlayBox(opts: { viewportWidth: number; viewportHeight: number; ratio?: number; drawer?: boolean }): { top: number; bottom: number; left: number | null; right: number | null; width: number | null };
export declare function createShellState(opts?: ShellStateOptions): ShellState;

// ---- Right Overlay Host（SHELL-06）----
export type OverlayKind = 'assistant' | 'inspector' | 'detail' | 'task' | 'activity' | 'help';
export type OverlayMode = 'overlay' | 'drawer' | 'fullscreen';
export type OverlayCloseReason = 'escape' | 'button' | 'backdrop' | 'route' | 'programmatic';
export interface OverlayPolicy { modal: boolean; closeOnBackdrop: boolean; minWidth: number; maxWidth: number; }
export declare const OVERLAY_POLICIES: Readonly<Record<OverlayKind, OverlayPolicy>>;
export interface OverlayRequest { kind: OverlayKind; resourceId: string; context?: Readonly<Record<string, string>>; mode?: OverlayMode; dirty?: boolean; triggerId?: string | null; }
export interface OverlayEntry { id: string; kind: OverlayKind; resourceId: string; context: Readonly<Record<string, string>>; mode: OverlayMode; modal: boolean; closeOnBackdrop: boolean; dirty: boolean; triggerId: string | null; }
export interface OverlayState { primary: OverlayEntry | null; stack: readonly OverlayEntry[]; sequence: number; }
export interface OverlayCloseResult { state: OverlayState; closed: boolean; blocked: boolean; focusTarget: string | null; }
export declare const EMPTY_OVERLAY_STATE: OverlayState;
export declare function openOverlay(state: OverlayState, request: OverlayRequest): OverlayState;
export declare function pushOverlay(state: OverlayState, request: OverlayRequest): OverlayState;
export declare function topOverlay(state: OverlayState): OverlayEntry | null;
export declare function closeOverlay(state: OverlayState, reason?: OverlayCloseReason): OverlayCloseResult;
export declare function clearOverlays(state: OverlayState): OverlayState;
export interface OverlayWidth { minWidth: number; maxWidth: number; width: number | null; }
export declare function overlayWidthFor(kind: OverlayKind, viewportWidth: number, opts?: { drawer?: boolean; mode?: OverlayMode }): OverlayWidth;

// ---- 模块注册与导航/上下文（SHELL-03）----
export declare const SHELL_SLOTS: readonly ShellSlot[];
export interface RouteDef { id: string; path: string; titleKey: string; iconId?: string; requiredPermission?: string; requiredCapability?: string; modes?: readonly ShellMode[]; tab?: 'multi' | 'single' | 'hidden'; closable?: boolean; }
export interface NavItem { id: string; moduleId: string; routeId: string; labelKey: string; iconId: string; placement: 'rail' | 'rail-footer'; order: number; requiredPermission?: string; requiredCapability?: string; modes?: readonly ShellMode[]; }
export interface ModuleRegistration { id: string; titleKey: string; routes: readonly RouteDef[]; navItems: readonly NavItem[]; slots?: readonly string[]; }
export interface NavDiagnostic { code: 'duplicate-module' | 'duplicate-route' | 'duplicate-nav' | 'unknown-route' | 'invalid-slot' | 'invalid-order'; moduleId: string; itemId: string; message: string; }
export interface RegisteredRoute extends RouteDef { moduleId: string; }
export interface NavRegistry { modules: readonly ModuleRegistration[]; routes: ReadonlyMap<string, RegisteredRoute>; navItems: readonly NavItem[]; diagnostics: readonly NavDiagnostic[]; }
export declare function createNavRegistry(modules: readonly ModuleRegistration[]): NavRegistry;
export interface NavFilterContext { permissions: ReadonlySet<string> | readonly string[]; capabilities?: ReadonlySet<string> | readonly string[]; mode: ShellMode; }
export declare function visibleNavItems(registry: NavRegistry, ctx: NavFilterContext, placement?: 'rail' | 'rail-footer'): NavItem[];
export declare function canAccessRoute(registry: NavRegistry, routeId: string, ctx: NavFilterContext): boolean;
export interface ContextSwitchState { dirty: boolean; runningTaskCount: number; }
export interface ContextSwitchDecision { allowed: boolean; requiresConfirm: boolean; reason: 'clean' | 'dirty' | 'running' | 'dirty-and-running'; }
export declare function canSwitchContext(state: ContextSwitchState): ContextSwitchDecision;

// ---- Tabstrip 状态机（SHELL-04）----
export interface TabInput { viewId: string; title: string; contextKey: string; iconId?: string; dirty?: boolean; pinned?: boolean; closable?: boolean; activate?: boolean; }
export interface TabItem { id: string; viewId: string; title: string; contextKey: string; iconId?: string; dirty: boolean; pinned: boolean; closable: boolean; }
export interface TabState { tabs: readonly TabItem[]; activeId: string | null; }
export interface TabCloseOutcome { state: TabState; closed: boolean; blocked: boolean; closedIds: readonly string[]; }
export declare const EMPTY_TAB_STATE: TabState;
export declare function tabIdFor(viewId: string, contextKey: string): string;
export declare function openTab(state: TabState, input: TabInput): TabState;
export declare function activateTab(state: TabState, id: string): TabState;
export declare function setTabDirty(state: TabState, id: string, dirty: boolean): TabState;
export declare function togglePin(state: TabState, id: string): TabState;
export declare function closeTab(state: TabState, id: string, opts?: { force?: boolean }): TabCloseOutcome;
export declare function closeOtherTabs(state: TabState, keepId: string, opts?: { force?: boolean }): TabCloseOutcome;
export declare function closeRightTabs(state: TabState, id: string, opts?: { force?: boolean }): TabCloseOutcome;
export declare function retainContextTabs(state: TabState, contextKey: string): TabState;
export declare function overflowTabs(state: TabState, availableWidth: number, tabWidth: number): { visibleIds: readonly string[]; overflowIds: readonly string[] };

// ---- Bottom 全局状态聚合（SHELL-05）----
export type StatusLevel = 'normal' | 'attention' | 'warning' | 'critical';
export type RuntimeConnection = 'online' | 'connecting' | 'offline' | 'unknown';
export type SyncState = 'synced' | 'syncing' | 'queued' | 'conflict' | 'stale' | 'offline';
export interface RuntimeStatusInput { connection: RuntimeConnection; lastSeenAt?: string; }
export interface SyncStatusInput { state: SyncState; lastSyncedAt?: string; pendingChanges?: number; }
export interface TaskStatusInput { running: number; failed: number; pendingConfirmations: number; topTaskId?: string; }
export interface ServiceHealthInput { state: 'healthy' | 'degraded' | 'down'; }
export interface BottomStatusInput { mode: ShellMode; runtime: RuntimeStatusInput; sync: SyncStatusInput; tasks: TaskStatusInput; health?: ServiceHealthInput; securityEvent?: boolean; }
export type BottomStatusId = 'mode' | 'runtime' | 'sync' | 'tasks' | 'health' | 'security';
export interface BottomStatusItem { id: BottomStatusId; level: StatusLevel; iconId: string; label: string; detail: string; action: string | null; stale: boolean; }
export interface BottomStatusSummary { items: readonly BottomStatusItem[]; overall: StatusLevel; }
export declare function maxLevel(a: StatusLevel, b: StatusLevel): StatusLevel;
export declare function deriveBottomStatus(input: BottomStatusInput): BottomStatusSummary;

// ---- 标准 HTML 装配器（SSR / 原生 HTML 宿主）----
export type ConsoleIconSize = 'xs' | 'sm' | 'md' | 'lg';
export type ConsoleIconRenderer = (iconId: string, options?: { size?: ConsoleIconSize; className?: string }) => string;
export type ConsoleNavState = 'default' | 'planned' | 'disabled';
export interface ConsoleNavButton { id: string; routeId: string; label: string; iconId: string; active?: boolean; subtitle?: string; badge?: string; state?: ConsoleNavState; children?: readonly ConsoleNavButton[]; expanded?: boolean; depth?: number; }
export interface ConsoleNavSection { id?: string; label?: string; system?: boolean; items: readonly ConsoleNavButton[]; }
export interface ConsoleTabView { id: string; viewId: string; title: string; iconId?: string; active: boolean; pinned?: boolean; }
export interface ConsoleStatusView { level: StatusLevel; stale?: boolean; iconId: string; label: string; detail: string; }
export interface ConsoleTopAction { id: string; label: string; iconId?: string; keep?: boolean; href?: string; pressed?: boolean; active?: boolean; }
export interface ConsoleRailSwitcher { label: string; iconId?: string; href?: string; items?: readonly { id: string; label: string; checked?: boolean; href?: string }[]; }
export interface ConsoleToolbarItem { id?: string; label: string; iconId?: string; href?: string; pressed?: boolean; }
export interface ConsoleViewToggleItem { id: string; label: string; active?: boolean; }
export interface ConsoleAccountMenuItem { id: string; label: string; href?: string; danger?: boolean; }
export interface ConsoleShellLabels { workspace: string; project: string; account: string; skipToContent: string; primaryNav: string; tabs: string; globalStatus: string; close: string; closeAllTabs: string; hideRail: string; toggleRail: string; overlay: string; moreActions: string; resizePanel: string; }
export interface ConsoleShellModel {
  appTitle: string;
  documentTitle?: string;
  workspaceName: string;
  projectCount: number;
  railTitle: string;
  railSwitcher?: ConsoleRailSwitcher;
  accountName: string;
  accountSubtitle: string;
  accountInitial: string;
  accountMenuItems?: readonly ConsoleAccountMenuItem[];
  navItems?: readonly ConsoleNavButton[];
  navSections?: readonly ConsoleNavSection[];
  footerNavItems?: readonly ConsoleNavButton[];
  topActions?: readonly ConsoleTopAction[];
  saveLabel?: string;
  toolbar?: readonly ConsoleToolbarItem[];
  viewToggle?: readonly ConsoleViewToggleItem[];
  pageTitle: string;
  pageHtml: string;
  tabs: readonly ConsoleTabView[];
  statuses: readonly ConsoleStatusView[];
  stylesheets: readonly string[];
  spriteHtml: string;
  appCss?: string;
  theme?: 'cockpit' | 'cockpit-dark';
  boot: unknown;
  clientScript: string;
  overlayTitle?: string;
  overlayHtml?: string;
  labels?: Partial<ConsoleShellLabels>;
}
export declare function renderConsoleNavButton(item: ConsoleNavButton, icon: ConsoleIconRenderer, depth?: number): string;
export declare function renderConsoleNav(items: readonly ConsoleNavButton[], icon: ConsoleIconRenderer): string;
export declare function renderConsoleNavSection(section: ConsoleNavSection, icon: ConsoleIconRenderer): string;
export declare function renderConsoleNavSections(sections: readonly ConsoleNavSection[], icon: ConsoleIconRenderer): string;
export declare function renderConsoleTopActions(items: readonly ConsoleTopAction[], icon: ConsoleIconRenderer, labels?: ConsoleShellLabels): string;
export declare function renderConsoleToolbar(items: readonly ConsoleToolbarItem[], icon: ConsoleIconRenderer): string;
export declare function renderConsoleViewToggle(items: readonly ConsoleViewToggleItem[]): string;
export declare function renderConsoleTabs(tabs: readonly ConsoleTabView[], icon: ConsoleIconRenderer): string;
export declare function renderConsoleStatuses(statuses: readonly ConsoleStatusView[], icon: ConsoleIconRenderer): string;
export declare function renderConsoleShell(model: ConsoleShellModel, icon: ConsoleIconRenderer): string;
export declare function consoleShellRuntimeScript(): string;
