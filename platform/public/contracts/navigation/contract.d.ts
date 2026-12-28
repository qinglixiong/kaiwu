export declare const NAVIGATION_SCHEMA_ID: 'kaiwu.navigation/1';
export declare const NAVIGATION_LAYOUT_SCHEMA_ID: 'kaiwu.navigation-layout/1';

export type NavigationMode = 'local' | 'hosted' | 'hybrid';
export type NavigationTabPolicy = 'single' | 'multi' | 'none';
export type NavigationNodeKind = 'group' | 'page';
export type NavigationNodeState = 'default' | 'planned' | 'disabled';
export type NavigationSectionRole = 'primary' | 'utility';

export interface NavigationTarget {
  readonly routeId: string;
  readonly params?: Readonly<Record<string, string>>;
}

export interface RouteDef {
  readonly id: string;
  readonly path: string;
  readonly titleKey: string;
  readonly iconId?: string;
  readonly requiredPermission?: string;
  readonly requiredCapability?: string;
  readonly modes?: readonly NavigationMode[];
  readonly tab?: NavigationTabPolicy;
  readonly closable?: boolean;
  readonly localNav?: boolean;
}

export interface NavigationNodeDef {
  readonly id: string;
  readonly kind: NavigationNodeKind;
  readonly labelKey: string;
  readonly iconId?: string;
  readonly order: number;
  readonly target?: NavigationTarget;
  readonly children?: readonly NavigationNodeDef[];
  readonly state?: NavigationNodeState;
  readonly badge?: string;
  readonly subtitle?: string;
  readonly requiredPermission?: string;
  readonly requiredCapability?: string;
  readonly modes?: readonly NavigationMode[];
  readonly defaultExpanded?: boolean;
}

export interface NavigationSectionDef {
  readonly id: string;
  readonly labelKey?: string;
  readonly role: NavigationSectionRole;
  readonly order: number;
  readonly items: readonly NavigationNodeDef[];
}

export interface ModuleRegistration {
  readonly id: string;
  readonly titleKey: string;
  readonly routes: readonly RouteDef[];
  readonly navigation?: readonly NavigationSectionDef[];
  readonly slots?: readonly string[];
}

export interface NavigationRegistryOptions {
  knownSlots?: readonly string[];
}

export interface NavigationDiagnostic {
  readonly code:
    | 'duplicate-module'
    | 'duplicate-route'
    | 'duplicate-node'
    | 'unknown-route'
    | 'invalid-order'
    | 'invalid-node'
    | 'invalid-section'
    | 'invalid-slot';
  readonly moduleId: string;
  readonly itemId: string;
  readonly message: string;
}

export interface RegisteredRoute extends RouteDef {
  readonly moduleId: string;
}

export interface RegisteredNavigationNode extends NavigationNodeDef {
  readonly moduleId: string;
  readonly children?: readonly RegisteredNavigationNode[];
}

export interface RegisteredNavigationSection {
  readonly id: string;
  readonly labelKey?: string;
  readonly role: NavigationSectionRole;
  readonly order: number;
  readonly items: readonly RegisteredNavigationNode[];
}

export interface NavigationRegistry {
  readonly modules: readonly ModuleRegistration[];
  readonly routes: ReadonlyMap<string, RegisteredRoute>;
  readonly sections: readonly RegisteredNavigationSection[];
  readonly diagnostics: readonly NavigationDiagnostic[];
}

export interface NavigationFilterContext {
  readonly permissions: ReadonlySet<string> | readonly string[];
  readonly capabilities?: ReadonlySet<string> | readonly string[];
  readonly mode: NavigationMode;
}

export interface NavigationLocation {
  readonly routeId: string;
  readonly params?: Readonly<Record<string, string>>;
}

export interface ResolvedNavigationNode {
  readonly id: string;
  readonly kind: NavigationNodeKind;
  readonly labelKey: string;
  readonly iconId?: string;
  readonly target?: NavigationTarget;
  readonly state: NavigationNodeState;
  readonly badge?: string;
  readonly subtitle?: string;
  readonly active: boolean;
  readonly activeTrail: boolean;
  readonly expanded: boolean;
  readonly children?: readonly ResolvedNavigationNode[];
}

export interface ResolvedNavigationSection {
  readonly id: string;
  readonly labelKey?: string;
  readonly role: NavigationSectionRole;
  readonly order: number;
  readonly items: readonly ResolvedNavigationNode[];
}

export interface NavigationBreadcrumbItem {
  readonly id: string;
  readonly labelKey: string;
  readonly target?: NavigationTarget;
  readonly current: boolean;
}

export interface NavigationRoot {
  readonly mode: 'global' | 'local';
  readonly nodeId: string | null;
  readonly labelKey: string | null;
  readonly iconId?: string;
  readonly backTarget?: NavigationTarget;
}

export interface NavigationResolution {
  readonly schema: typeof NAVIGATION_SCHEMA_ID;
  readonly location: NavigationLocation;
  readonly root: NavigationRoot;
  readonly sections: readonly ResolvedNavigationSection[];
  readonly breadcrumb: readonly NavigationBreadcrumbItem[];
  readonly activeNodeId: string | null;
  readonly activeTrail: readonly string[];
  readonly activeRoute: RegisteredRoute | null;
  readonly diagnostics: readonly NavigationDiagnostic[];
}

export interface NavigationLayoutCapabilities {
  readonly schema: typeof NAVIGATION_LAYOUT_SCHEMA_ID;
  readonly layout: string;
  readonly primaryNav: {
    readonly presentation: string;
    readonly maxDepth: number | null;
    readonly localNav: {
      readonly state: 'provided' | 'degraded' | 'unsupported';
      readonly presentation?: string;
      readonly maxDepth: number | null;
    };
  };
}

export interface NavigationPreflightDiagnostic {
  readonly code: 'invalid-layout' | 'navigation-depth-exceeded' | 'local-nav-unsupported';
  readonly item: string;
  readonly message: string;
}

export interface NavigationPreflightResult {
  readonly ok: boolean;
  readonly layout: string;
  readonly diagnostics: readonly NavigationPreflightDiagnostic[];
  readonly warnings: readonly string[];
}

export declare function validateNavigationLayoutCapabilities(value: unknown): { ok: boolean; errors: readonly string[] };
export declare function preflightNavigation(capabilities: NavigationLayoutCapabilities, view: NavigationResolution): NavigationPreflightResult;
export declare function createNavigationRegistry(modules: readonly ModuleRegistration[], options?: NavigationRegistryOptions): NavigationRegistry;
export declare function canAccessRoute(registry: NavigationRegistry, routeId: string, ctx: NavigationFilterContext): boolean;
export declare function resolveNavigation(registry: NavigationRegistry, location: NavigationLocation, ctx: NavigationFilterContext): NavigationResolution;
export declare function defaultRouteId(registry: NavigationRegistry, ctx: NavigationFilterContext): string | null;

export interface ContextSwitchState {
  readonly dirty: boolean;
  readonly runningTaskCount: number;
}
export interface ContextSwitchDecision {
  readonly allowed: boolean;
  readonly requiresConfirm: boolean;
  readonly reason: 'clean' | 'dirty' | 'running' | 'dirty-and-running';
}
export declare function canSwitchContext(state: ContextSwitchState): ContextSwitchDecision;
export declare function navigationTargetSpec(target: NavigationTarget): string;
export declare function sameNavigationTarget(a: NavigationTarget | undefined, b: NavigationTarget | undefined): boolean;