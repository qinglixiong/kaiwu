/**
 * 标准导航契约（kaiwu.navigation/1）的纯模型、注册、解析与布局能力预检。
 *
 * 业务只声明一棵主导航树（分区 → 分组 → 页面项，允许分支页）；平台解析当前导航根、
 * 局部导航、激活路径、面包屑与路由可见性；布局只决定落入哪个物理区域与呈现形态。
 * 本包 runtime-agnostic，不依赖 DOM、Node、框架或任何布局/应用实现。
 */
export const NAVIGATION_SCHEMA_ID = 'kaiwu.navigation/1' as const;
export const NAVIGATION_LAYOUT_SCHEMA_ID = 'kaiwu.navigation-layout/1' as const;

export type NavigationMode = 'local' | 'hosted' | 'hybrid';
export type NavigationTabPolicy = 'single' | 'multi' | 'none';
export type NavigationNodeKind = 'group' | 'page';
export type NavigationNodeState = 'default' | 'planned' | 'disabled';
export type NavigationSectionRole = 'primary' | 'utility';

export interface NavigationTarget {
  /** 目标路由 id。 */
  readonly routeId: string;
  /** 同一路由下的稳定上下文参数（如资产中心的 asset/story）；参数子集匹配即视为命中。 */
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
  /** 标签策略：复用一签（single）/ 每上下文一签（multi）/ 不开签（none）。 */
  readonly tab?: NavigationTabPolicy;
  readonly closable?: boolean;
  /** 进入该路由时，若当前导航节点有子项，则以该节点为当前导航根呈现局部导航。 */
  readonly localNav?: boolean;
}

/**
 * 导航节点：
 * - kind=group：纯分组（可展开收起，自身不承载页面；planned/disabled 时允许空子项表示待建栏目）
 * - kind=page：页面项；可带 children 成为分支页（自身有落地页，同时拥有子导航）
 */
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
  /** 分组默认展开；激活路径上的分组始终展开。 */
  readonly defaultExpanded?: boolean;
}

export interface NavigationSectionDef {
  readonly id: string;
  readonly labelKey?: string;
  /** primary：主分区；utility：辅助分区（设置/帮助等，落点由布局决定，不等于某个物理底部）。 */
  readonly role: NavigationSectionRole;
  readonly order: number;
  readonly items: readonly NavigationNodeDef[];
}

export interface ModuleRegistration {
  readonly id: string;
  readonly titleKey: string;
  readonly routes: readonly RouteDef[];
  readonly navigation?: readonly NavigationSectionDef[];
  /** 模块声明自己贡献的语义槽位（如 primary-nav / main）；槽位词典由调用方注入。 */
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
  /** global：主导航根；local：当前以某个节点为根呈现局部导航。 */
  readonly mode: 'global' | 'local';
  readonly nodeId: string | null;
  readonly labelKey: string | null;
  readonly iconId?: string;
  /** 返回上一层导航根的目标（外层根为默认主导航页面）。 */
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

const SLUG = /^[a-z0-9][a-z0-9._-]*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteOrder(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNavigationMode(value: unknown): value is NavigationMode {
  return value === 'local' || value === 'hosted' || value === 'hybrid';
}

function has(list: ReadonlySet<string> | readonly string[] | undefined, value: string | undefined): boolean {
  if (value === undefined) return true;
  if (!list) return false;
  return Array.isArray(list) ? list.includes(value) : (list as ReadonlySet<string>).has(value);
}

function validateTarget(target: unknown, at: string, errors: string[]): void {
  if (!isRecord(target)) {
    errors.push(`${at} 必须是对象`);
    return;
  }
  for (const key of Object.keys(target)) {
    if (key !== 'routeId' && key !== 'params') errors.push(`${at}.${key} 不是允许的字段`);
  }
  if (typeof target.routeId !== 'string' || !SLUG.test(target.routeId)) errors.push(`${at}.routeId 必须是有效路由 id`);
  if (target.params !== undefined) {
    if (!isRecord(target.params)) {
      errors.push(`${at}.params 必须是字符串键值对象`);
    } else {
      for (const [key, value] of Object.entries(target.params)) {
        if (!SLUG.test(key)) errors.push(`${at}.params 的键 ${key} 必须是标识符`);
        if (typeof value !== 'string') errors.push(`${at}.params.${key} 必须是字符串`);
      }
    }
  }
}

function validateNodeShape(node: unknown, at: string, errors: string[]): void {
  if (!isRecord(node)) {
    errors.push(`${at} 必须是对象`);
    return;
  }
  for (const key of Object.keys(node)) {
    if (!['id', 'kind', 'labelKey', 'iconId', 'order', 'target', 'children', 'state', 'badge', 'subtitle', 'requiredPermission', 'requiredCapability', 'modes', 'defaultExpanded'].includes(key)) {
      errors.push(`${at}.${key} 不是允许的字段`);
    }
  }
  if (typeof node.id !== 'string' || !SLUG.test(node.id)) errors.push(`${at}.id 必须是有效标识符`);
  if (node.kind !== 'group' && node.kind !== 'page') errors.push(`${at}.kind 必须是 group 或 page`);
  if (typeof node.labelKey !== 'string' || node.labelKey.length === 0) errors.push(`${at}.labelKey 必须是非空字符串`);
  if (node.iconId !== undefined && typeof node.iconId !== 'string') errors.push(`${at}.iconId 必须是字符串`);
  if (!isFiniteOrder(node.order)) errors.push(`${at}.order 必须是有限数字`);
  if (node.state !== undefined && node.state !== 'default' && node.state !== 'planned' && node.state !== 'disabled') errors.push(`${at}.state 必须是 default/planned/disabled`);
  if (node.badge !== undefined && typeof node.badge !== 'string') errors.push(`${at}.badge 必须是字符串`);
  if (node.subtitle !== undefined && typeof node.subtitle !== 'string') errors.push(`${at}.subtitle 必须是字符串`);
  if (node.defaultExpanded !== undefined && typeof node.defaultExpanded !== 'boolean') errors.push(`${at}.defaultExpanded 必须是布尔值`);
  if (node.modes !== undefined) {
    if (!Array.isArray(node.modes) || node.modes.some((mode) => !isNavigationMode(mode))) errors.push(`${at}.modes 必须是模式数组`);
  }
  if (node.kind === 'group' && node.target !== undefined) errors.push(`${at}: 分组（group）不能声明 target，分支页请使用 kind=page 并保留 children`);
  if (node.kind === 'page' && node.target === undefined) errors.push(`${at}: 页面项（page）必须声明 target`);
  if (node.target !== undefined) validateTarget(node.target, `${at}.target`, errors);
  if (node.children !== undefined) {
    if (!Array.isArray(node.children)) errors.push(`${at}.children 必须是数组`);
    else {
      if (node.kind === 'group' && node.children.length === 0 && node.state !== 'planned' && node.state !== 'disabled') {
        errors.push(`${at}: 空分组必须声明 state=planned 或 disabled`);
      }
      node.children.forEach((child, index) => validateNodeShape(child, `${at}.children[${index}]`, errors));
    }
  }
}

/** 校验单份导航布局能力声明（appearance/navigation.json，kaiwu.navigation-layout/1）。 */
export function validateNavigationLayoutCapabilities(value: unknown): { ok: boolean; errors: readonly string[] } {
  const errors: string[] = [];
  if (!isRecord(value)) return { ok: false, errors: ['布局导航能力声明必须是对象'] };
  for (const key of Object.keys(value)) {
    if (key !== 'schema' && key !== 'layout' && key !== 'primaryNav') errors.push(`未知字段：${key}`);
  }
  if (value.schema !== NAVIGATION_LAYOUT_SCHEMA_ID) errors.push(`schema 必须是 ${NAVIGATION_LAYOUT_SCHEMA_ID}`);
  if (typeof value.layout !== 'string' || !SLUG.test(value.layout)) errors.push('layout 必须是有效布局标识');
  const primary = value.primaryNav;
  if (!isRecord(primary)) {
    errors.push('primaryNav 必须是对象');
    return { ok: errors.length === 0, errors };
  }
  for (const key of Object.keys(primary)) {
    if (key !== 'presentation' && key !== 'maxDepth' && key !== 'localNav') errors.push(`primaryNav.${key} 不是允许的字段`);
  }
  if (typeof primary.presentation !== 'string' || primary.presentation.length === 0) errors.push('primaryNav.presentation 必须是非空字符串');
  if (primary.maxDepth !== null && primary.maxDepth !== undefined && (!Number.isInteger(primary.maxDepth) || (primary.maxDepth as number) < 1)) {
    errors.push('primaryNav.maxDepth 必须是正整数或 null');
  }
  const local = primary.localNav;
  if (!isRecord(local)) {
    errors.push('primaryNav.localNav 必须是对象');
  } else {
    for (const key of Object.keys(local)) {
      if (key !== 'state' && key !== 'presentation' && key !== 'maxDepth') errors.push(`primaryNav.localNav.${key} 不是允许的字段`);
    }
    if (local.state !== 'provided' && local.state !== 'degraded' && local.state !== 'unsupported') {
      errors.push('primaryNav.localNav.state 必须是 provided/degraded/unsupported');
    }
    if (local.presentation !== undefined && (typeof local.presentation !== 'string' || local.presentation.length === 0)) {
      errors.push('primaryNav.localNav.presentation 必须是非空字符串');
    }
    if (local.state !== 'unsupported' && (typeof local.presentation !== 'string' || local.presentation.length === 0)) {
      errors.push('primaryNav.localNav 声明可用时必须提供 presentation');
    }
    if (local.maxDepth !== null && local.maxDepth !== undefined && (!Number.isInteger(local.maxDepth) || (local.maxDepth as number) < 1)) {
      errors.push('primaryNav.localNav.maxDepth 必须是正整数或 null');
    }
  }
  return { ok: errors.length === 0, errors };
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

function navigationDepth(nodes: readonly ResolvedNavigationNode[]): number {
  let depth = 0;
  for (const node of nodes) {
    const childDepth = node.children && node.children.length > 0 ? navigationDepth(node.children) : 0;
    depth = Math.max(depth, 1 + childDepth);
  }
  return depth;
}

/** 按目标布局的导航承载能力预检解析后的导航视图（深度与局部导航支持）。 */
export function preflightNavigation(capabilities: NavigationLayoutCapabilities, view: NavigationResolution): NavigationPreflightResult {
  const diagnostics: NavigationPreflightDiagnostic[] = [];
  const warnings: string[] = [];
  const local = capabilities.primaryNav.localNav;
  if (view.root.mode === 'local') {
    if (local.state === 'unsupported') {
      diagnostics.push({ code: 'local-nav-unsupported', item: view.root.nodeId ?? 'local-nav', message: `布局 ${capabilities.layout} 不支持局部导航，无法呈现根「${view.root.labelKey ?? ''}」` });
    } else {
      if (local.state === 'degraded') warnings.push(`布局 ${capabilities.layout} 的局部导航为降级呈现：${local.presentation ?? '未声明'}`);
      const maxDepth = local.maxDepth;
      const depth = navigationDepth(view.sections.flatMap((section) => section.items));
      if (maxDepth !== null && depth > maxDepth) {
        diagnostics.push({ code: 'navigation-depth-exceeded', item: view.root.nodeId ?? 'local-nav', message: `布局 ${capabilities.layout} 的局部导航最多承载 ${maxDepth} 层，当前为 ${depth} 层` });
      }
    }
  } else {
    const maxDepth = capabilities.primaryNav.maxDepth;
    const depth = navigationDepth(view.sections.flatMap((section) => section.items));
    if (maxDepth !== null && depth > maxDepth) {
      diagnostics.push({ code: 'navigation-depth-exceeded', item: 'primary-nav', message: `布局 ${capabilities.layout} 的主导航最多承载 ${maxDepth} 层，当前为 ${depth} 层` });
    }
  }
  return { ok: diagnostics.length === 0, layout: capabilities.layout, diagnostics, warnings };
}

/** 建立导航注册表：重复模块/路由/节点、未知路由、非法分区与非法槽位均隔离并记录诊断。 */
export function createNavigationRegistry(modules: readonly ModuleRegistration[], options: NavigationRegistryOptions = {}): NavigationRegistry {
  const knownSlots = options.knownSlots === undefined ? null : new Set(options.knownSlots);
  const diagnostics: NavigationDiagnostic[] = [];
  const acceptedModules: ModuleRegistration[] = [];
  const moduleIds = new Set<string>();
  const routes = new Map<string, RegisteredRoute>();
  const nodeIds = new Set<string>();
  const sectionMap = new Map<string, { id: string; labelKey?: string; role: NavigationSectionRole; order: number; items: RegisteredNavigationNode[] }>();

  function registerNode(node: NavigationNodeDef, moduleId: string): RegisteredNavigationNode | null {
    const errors: string[] = [];
    validateNodeShape(node, `导航节点 ${node.id}`, errors);
    if (errors.length > 0) {
      diagnostics.push({ code: 'invalid-node', moduleId, itemId: node.id, message: errors.join('；') });
      return null;
    }
    if (nodeIds.has(node.id)) {
      diagnostics.push({ code: 'duplicate-node', moduleId, itemId: node.id, message: `重复导航节点 ID：${node.id}` });
      return null;
    }
    if (node.target && !routes.has(node.target.routeId)) {
      diagnostics.push({ code: 'unknown-route', moduleId, itemId: node.id, message: `导航节点 ${node.id} 引用未知路由：${node.target.routeId}` });
      return null;
    }
    nodeIds.add(node.id);
    let children: RegisteredNavigationNode[] | undefined;
    if (node.children !== undefined) {
      const accepted: RegisteredNavigationNode[] = [];
      for (const child of node.children) {
        const registered = registerNode(child, moduleId);
        if (registered) accepted.push(registered);
      }
      children = accepted.sort((a, b) => (a.order - b.order) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    }
    const { children: _declaredChildren, ...base } = node;
    return {
      ...base,
      moduleId,
      ...(children === undefined ? {} : { children }),
    };
  }

  for (const mod of modules) {
    if (moduleIds.has(mod.id)) {
      diagnostics.push({ code: 'duplicate-module', moduleId: mod.id, itemId: mod.id, message: `重复模块 ID：${mod.id}` });
      continue;
    }
    moduleIds.add(mod.id);
    for (const slot of mod.slots ?? []) {
      if (knownSlots !== null && !knownSlots.has(slot)) {
        diagnostics.push({ code: 'invalid-slot', moduleId: mod.id, itemId: slot, message: `模块 ${mod.id} 声明了未知 Shell 槽位：${slot}` });
      }
    }
    acceptedModules.push(mod);
    for (const route of mod.routes) {
      if (routes.has(route.id)) {
        diagnostics.push({ code: 'duplicate-route', moduleId: mod.id, itemId: route.id, message: `重复路由 ID：${route.id}` });
        continue;
      }
      routes.set(route.id, { ...route, moduleId: mod.id });
    }
  }

  for (const mod of acceptedModules) {
    for (const section of mod.navigation ?? []) {
      const sectionErrors: string[] = [];
      if (!isRecord(section)) {
        sectionErrors.push('分区必须是对象');
      } else {
        if (typeof section.id !== 'string' || !SLUG.test(section.id)) sectionErrors.push('id 必须是有效标识符');
        if (section.role !== 'primary' && section.role !== 'utility') sectionErrors.push('role 必须是 primary 或 utility');
        if (!isFiniteOrder(section.order)) sectionErrors.push('order 必须是有限数字');
        if (section.labelKey !== undefined && typeof section.labelKey !== 'string') sectionErrors.push('labelKey 必须是字符串');
        if (!Array.isArray(section.items)) sectionErrors.push('items 必须是数组');
      }
      if (sectionErrors.length > 0) {
        diagnostics.push({ code: 'invalid-section', moduleId: mod.id, itemId: isRecord(section) && typeof section.id === 'string' ? section.id : 'section', message: sectionErrors.join('；') });
        continue;
      }
      const existing = sectionMap.get(section.id);
      if (existing) {
        if (existing.role !== section.role || existing.order !== section.order || (existing.labelKey ?? '') !== (section.labelKey ?? '')) {
          diagnostics.push({ code: 'invalid-section', moduleId: mod.id, itemId: section.id, message: `分区 ${section.id} 的 role/order/labelKey 在不同模块声明不一致` });
          continue;
        }
      } else {
        sectionMap.set(section.id, {
          id: section.id,
          ...(section.labelKey === undefined ? {} : { labelKey: section.labelKey }),
          role: section.role,
          order: section.order,
          items: [],
        });
      }
      const targetSection = sectionMap.get(section.id)!;
      for (const item of section.items) {
        const registered = registerNode(item, mod.id);
        if (registered) targetSection.items.push(registered);
      }
    }
  }

  const sections: RegisteredNavigationSection[] = [...sectionMap.values()]
    .map((section) => ({
      ...section,
      ...(section.labelKey === undefined ? {} : { labelKey: section.labelKey }),
      items: section.items.sort((a, b) => (a.order - b.order) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    }))
    .sort((a, b) => (a.order - b.order) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  return { modules: acceptedModules, routes, sections, diagnostics };
}

/** 路由是否对当前上下文可见（权限、能力、运行模式）。 */
export function canAccessRoute(registry: NavigationRegistry, routeId: string, ctx: NavigationFilterContext): boolean {
  const route = registry.routes.get(routeId);
  if (!route) return false;
  if (!has(ctx.permissions, route.requiredPermission)) return false;
  if (!has(ctx.capabilities, route.requiredCapability)) return false;
  if (route.modes && !route.modes.includes(ctx.mode)) return false;
  return true;
}

function nodeAllowed(node: NavigationNodeDef, ctx: NavigationFilterContext): boolean {
  if (!has(ctx.permissions, node.requiredPermission)) return false;
  if (!has(ctx.capabilities, node.requiredCapability)) return false;
  if (node.modes && !node.modes.includes(ctx.mode)) return false;
  return true;
}

function filterNodes(nodes: readonly RegisteredNavigationNode[], registry: NavigationRegistry, ctx: NavigationFilterContext): RegisteredNavigationNode[] {
  const visible: RegisteredNavigationNode[] = [];
  for (const node of nodes) {
    if (!nodeAllowed(node, ctx)) continue;
    if (node.kind === 'page' && node.target && !canAccessRoute(registry, node.target.routeId, ctx)) continue;
    const children = node.children ? filterNodes(node.children, registry, ctx) : undefined;
    if (node.kind === 'group' && (!children || children.length === 0) && node.state !== 'planned' && node.state !== 'disabled') continue;
    visible.push({ ...node, ...(children === undefined ? {} : { children }) });
  }
  return visible;
}

function targetMatches(target: NavigationTarget | undefined, location: NavigationLocation): number | null {
  if (!target || target.routeId !== location.routeId) return null;
  const expected = Object.entries(target.params ?? {});
  const actual = location.params ?? {};
  for (const [key, value] of expected) {
    if (actual[key] !== value) return null;
  }
  return expected.length;
}

interface TraversalHit {
  node: RegisteredNavigationNode;
  path: readonly RegisteredNavigationNode[];
  score: number;
}

function findActiveNode(sections: readonly { id: string; items: readonly RegisteredNavigationNode[] }[], location: NavigationLocation): { hit: TraversalHit | null; sectionId: string | null } {
  let best: TraversalHit | null = null;
  let bestSection: string | null = null;
  const visit = (nodes: readonly RegisteredNavigationNode[], path: readonly RegisteredNavigationNode[], sectionId: string): void => {
    for (const node of nodes) {
      const score = targetMatches(node.target, location);
      if (score !== null && (best === null || score > best.score)) {
        best = { node, path: [...path, node], score };
        bestSection = sectionId;
      }
      if (node.children && node.children.length > 0) visit(node.children, [...path, node], sectionId);
    }
  };
  for (const section of sections) visit(section.items, [], section.id);
  return { hit: best, sectionId: bestSection };
}

function pathContains(node: RegisteredNavigationNode, id: string | null): boolean {
  if (id === null) return false;
  if (node.id === id) return true;
  return (node.children ?? []).some((child) => pathContains(child, id));
}

function resolveNodes(
  nodes: readonly RegisteredNavigationNode[],
  activeId: string | null,
  trailIds: ReadonlySet<string>,
  collapseLocalRoots?: { registry: NavigationRegistry },
): ResolvedNavigationNode[] {
  return nodes.map((node) => {
    const active = node.id === activeId;
    const localRootRoute = collapseLocalRoots !== undefined && node.kind === 'page' && node.target !== undefined
      ? collapseLocalRoots.registry.routes.get(node.target.routeId)
      : undefined;
    const collapse = localRootRoute?.localNav === true;
    const activeTrail = collapse ? trailIds.has(node.id) : trailIds.has(node.id) || pathContains(node, activeId);
    const children = collapse ? undefined : node.children ? resolveNodes(node.children, activeId, trailIds, collapseLocalRoots) : undefined;
    const expanded = activeTrail || node.defaultExpanded === true;
    return {
      id: node.id,
      kind: node.kind,
      labelKey: node.labelKey,
      ...(node.iconId === undefined ? {} : { iconId: node.iconId }),
      ...(node.target === undefined ? {} : { target: node.target }),
      state: node.state ?? 'default',
      ...(node.badge === undefined ? {} : { badge: node.badge }),
      ...(node.subtitle === undefined ? {} : { subtitle: node.subtitle }),
      active,
      activeTrail,
      expanded,
      ...(children === undefined ? {} : { children }),
    };
  });
}

function toResolvedSections(sections: readonly RegisteredNavigationSection[], activeId: string | null, trailIds: ReadonlySet<string>, registry?: NavigationRegistry): ResolvedNavigationSection[] {
  return sections.map((section) => ({
    id: section.id,
    ...(section.labelKey === undefined ? {} : { labelKey: section.labelKey }),
    role: section.role,
    order: section.order,
    items: resolveNodes(section.items, activeId, trailIds, registry === undefined ? undefined : { registry }),
  }));
}


/** 路由级命中：按导航声明顺序取第一个指向该路由的节点，返回其路径。 */
function findFirstNodeForRoute(
  sections: readonly RegisteredNavigationSection[],
  routeId: string,
): { node: RegisteredNavigationNode; path: readonly RegisteredNavigationNode[] } | null {
  const walk = (nodes: readonly RegisteredNavigationNode[], path: readonly RegisteredNavigationNode[]): { node: RegisteredNavigationNode; path: readonly RegisteredNavigationNode[] } | null => {
    for (const node of nodes) {
      const nextPath = [...path, node];
      if (node.target?.routeId === routeId) return { node, path: nextPath };
      if (node.children !== undefined) {
        const found = walk(node.children, nextPath);
        if (found !== null) return found;
      }
    }
    return null;
  };
  for (const section of sections) {
    const found = walk(section.items, []);
    if (found !== null) return found;
  }
  return null;
}
/** 解析当前路由对应的导航视图：过滤、激活路径、导航根、局部导航与面包屑。 */
export function resolveNavigation(registry: NavigationRegistry, location: NavigationLocation, ctx: NavigationFilterContext): NavigationResolution {
  let filteredSections: RegisteredNavigationSection[] = registry.sections.map((section) => ({
    ...section,
    items: filterNodes(section.items, registry, ctx),
  })).filter((section) => section.role === 'utility' || section.items.length > 0);

  const activeRoute = registry.routes.get(location.routeId) ?? null;
  const routeVisible = canAccessRoute(registry, location.routeId, ctx);
  const { hit, sectionId } = routeVisible ? findActiveNode(filteredSections, location) : { hit: null, sectionId: null };

  // 精确参数未命中时回落到路由级命中：当前路由有对应导航节点就取第一个（如目录页总览），
  // 保证任何允许访问的页面都有一条高亮路径，而不是落地页整条导航都没选中。
  const routeFallback = hit === null && routeVisible
    ? findFirstNodeForRoute(filteredSections, location.routeId)
    : null;
  const activeId = hit?.node.id ?? routeFallback?.node.id ?? null;
  const trailPath = hit?.path ?? routeFallback?.path ?? [];
  const trailIds = new Set(trailPath.map((node) => node.id));

  let localRoot: { node: RegisteredNavigationNode; sectionId: string; path: readonly RegisteredNavigationNode[] } | null = null;
  if (activeRoute?.localNav && hit && routeVisible) {
    const candidates = trailPath.filter((node) => node.kind === 'page' && node.target?.routeId === activeRoute.id && node.children && node.children.length > 0);
    const candidate = candidates.length > 0 ? candidates[0]! : null;
    if (candidate) {
      const rootIndex = trailPath.findIndex((node) => node.id === candidate.id);
      const rootSection = sectionId ?? filteredSections.find((section) => section.items.some((node) => pathContains(node, candidate.id)))?.id ?? 'primary';
      localRoot = { node: candidate, sectionId: rootSection, path: trailPath.slice(0, rootIndex + 1) };
    }
  }

  if (localRoot) {
    const root = localRoot.node;
    const children = filterNodes(root.children ?? [], registry, ctx);
    const localTrail = new Set<string>();
    if (activeId) {
      const activeChildPath = trailPath.slice(trailPath.findIndex((node) => node.id === root.id) + 1);
      activeChildPath.forEach((node) => localTrail.add(node.id));
    }
    const localTree: ResolvedNavigationNode[] = children.map((child) => resolveNodes([child], activeId, localTrail)[0]!);
    const originalSection = filteredSections.find((section) => section.id === localRoot.sectionId);
    const localSection: ResolvedNavigationSection = {
      id: `${root.id}.local`,
      ...(originalSection?.labelKey ? { labelKey: originalSection.labelKey } : {}),
      role: 'primary',
      order: originalSection?.order ?? 0,
      items: localTree,
    };
    const utilitySections = filteredSections.filter((section) => section.role === 'utility').map((section) => ({
      ...section,
      items: resolveNodes(section.items, activeId, trailIds),
    }));
    const defaultTarget = defaultNavigationTarget(filteredSections, ctx);
    const parentPath = localRoot.path.slice(0, -1).reverse().find((node) => node.target)?.target;
    const breadcrumb: NavigationBreadcrumbItem[] = trailPath.map((node, index, list) => ({
      id: node.id,
      labelKey: node.labelKey,
      ...(node.target === undefined ? {} : { target: node.target }),
      current: index === list.length - 1,
    }));
    return {
      schema: NAVIGATION_SCHEMA_ID,
      location,
      root: {
        mode: 'local',
        nodeId: root.id,
        labelKey: root.labelKey,
        ...(root.iconId === undefined ? {} : { iconId: root.iconId }),
        ...(parentPath ?? defaultTarget ? { backTarget: (parentPath ?? defaultTarget)! } : {}),
      },
      sections: [localSection, ...utilitySections].sort((a, b) => (a.role === 'primary' ? -1 : 1) - (b.role === 'primary' ? -1 : 1) || a.order - b.order),
      breadcrumb,
      activeNodeId: activeId,
      activeTrail: trailPath.map((node) => node.id),
      activeRoute,
      diagnostics: registry.diagnostics,
    };
  }

  const resolvedSections = toResolvedSections(filteredSections, activeId, trailIds, registry);
  const breadcrumb: NavigationBreadcrumbItem[] = trailPath.map((node, index, list) => ({
    id: node.id,
    labelKey: node.labelKey,
    ...(node.target === undefined ? {} : { target: node.target }),
    current: index === list.length - 1,
  }));
  return {
    schema: NAVIGATION_SCHEMA_ID,
    location,
    root: { mode: 'global', nodeId: null, labelKey: null },
    sections: resolvedSections,
    breadcrumb,
    activeNodeId: activeId,
    activeTrail: trailPath.map((node) => node.id),
    activeRoute,
    diagnostics: registry.diagnostics,
  };
}

function defaultNavigationTarget(sections: readonly { id: string; role: NavigationSectionRole; items: readonly RegisteredNavigationNode[] }[], ctx: NavigationFilterContext): NavigationTarget | null {
  for (const section of sections) {
    if (section.role !== 'primary') continue;
    const visit = (nodes: readonly RegisteredNavigationNode[]): NavigationTarget | null => {
      for (const node of nodes) {
        if (!nodeAllowed(node, ctx)) continue;
        if (node.kind === 'page' && node.target && (node.modes === undefined || node.modes.includes(ctx.mode))) {
          if (node.requiredPermission === undefined && node.requiredCapability === undefined) return node.target;
        }
        if (node.children) {
          const nested = visit(node.children);
          if (nested) return nested;
        }
      }
      return null;
    };
    const found = visit(section.items);
    if (found) return found;
  }
  return null;
}

/** 当前上下文下默认打开的页面路由（主导航中第一个可见页面项）。 */
export function defaultRouteId(registry: NavigationRegistry, ctx: NavigationFilterContext): string | null {
  const filtered = registry.sections.map((section) => ({ ...section, items: filterNodes(section.items, registry, ctx) }));
  return defaultNavigationTarget(filtered, ctx)?.routeId ?? null;
}

export interface ContextSwitchState {
  readonly dirty: boolean;
  readonly runningTaskCount: number;
}

export interface ContextSwitchDecision {
  readonly allowed: boolean;
  readonly requiresConfirm: boolean;
  readonly reason: 'clean' | 'dirty' | 'running' | 'dirty-and-running';
}

/** 切换组织/工作区/项目前先判断未保存编辑或运行中任务；需要时由界面确认保存/离开。 */
export function canSwitchContext(state: ContextSwitchState): ContextSwitchDecision {
  const dirty = state.dirty;
  const running = state.runningTaskCount > 0;
  if (dirty && running) return { allowed: false, requiresConfirm: true, reason: 'dirty-and-running' };
  if (dirty) return { allowed: false, requiresConfirm: true, reason: 'dirty' };
  if (running) return { allowed: false, requiresConfirm: true, reason: 'running' };
  return { allowed: true, requiresConfirm: false, reason: 'clean' };
}

/** 导航目标转 URL 片段（`routeId?k=v`），供应用与布局生成 href 与深链。 */
export function navigationTargetSpec(target: NavigationTarget): string {
  const entries = Object.entries(target.params ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  if (entries.length === 0) return target.routeId;
  return `${target.routeId}?${entries.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&')}`;
}

/** 两个导航目标是否指向同一节点/页面（参数子集匹配）。 */
export function sameNavigationTarget(a: NavigationTarget | undefined, b: NavigationTarget | undefined): boolean {
  if (!a || !b) return false;
  if (a.routeId !== b.routeId) return false;
  const aParams = a.params ?? {};
  const bParams = b.params ?? {};
  const keysA = Object.keys(aParams);
  const keysB = Object.keys(bParams);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((key) => aParams[key] === bParams[key]);
}