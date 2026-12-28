/**
 * 模块注册与导航/上下文契约（纯函数）。
 * 导航注册表是 rail 的唯一来源：模块声明 route 与 navItem，运行时按权限/能力/运行模式过滤；
 * 注册失败隔离到诊断信息，不导致 Shell 崩溃。前端过滤只是体验反馈，不是授权边界。
 */

export type ShellMode = 'local' | 'hosted' | 'hybrid';

export interface RouteDef {
  id: string;
  path: string;
  titleKey: string;
  iconId?: string;
  requiredPermission?: string;
  requiredCapability?: string;
  modes?: readonly ShellMode[];
  tab?: 'multi' | 'single' | 'hidden';
  closable?: boolean;
}

export interface NavItem {
  id: string;
  moduleId: string;
  routeId: string;
  labelKey: string;
  iconId: string;
  placement: 'rail' | 'rail-footer';
  order: number;
  requiredPermission?: string;
  requiredCapability?: string;
  modes?: readonly ShellMode[];
}

export interface ModuleRegistration {
  id: string;
  titleKey: string;
  routes: readonly RouteDef[];
  navItems: readonly NavItem[];
  /** 模块声明自己贡献的语义槽位（如 primary-nav / main）；槽位词典由 shell-slots 契约提供，控制台资产不内置具体词典。 */
  slots?: readonly string[];
}

export interface NavRegistryOptions {
  /** 由组合根注入的标准语义槽位词典；提供时未知槽位被隔离并给出诊断。 */
  knownSlots?: readonly string[];
}

export interface NavDiagnostic {
  code: 'duplicate-module' | 'duplicate-route' | 'duplicate-nav' | 'unknown-route' | 'invalid-slot' | 'invalid-order';
  moduleId: string;
  itemId: string;
  message: string;
}

export interface RegisteredRoute extends RouteDef {
  moduleId: string;
}

export interface NavRegistry {
  modules: readonly ModuleRegistration[];
  routes: ReadonlyMap<string, RegisteredRoute>;
  navItems: readonly NavItem[];
  diagnostics: readonly NavDiagnostic[];
}

/** 建立导航注册表：重复模块/路由/导航项、未知路由与非法槽位均隔离并记录诊断。 */
export function createNavRegistry(modules: readonly ModuleRegistration[], options: NavRegistryOptions = {}): NavRegistry {
  const knownSlots = options.knownSlots === undefined ? null : new Set(options.knownSlots);
  const diagnostics: NavDiagnostic[] = [];
  const acceptedModules: ModuleRegistration[] = [];
  const moduleIds = new Set<string>();
  const routes = new Map<string, RegisteredRoute>();
  const navIds = new Set<string>();
  const navItems: NavItem[] = [];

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
    for (const item of mod.navItems) {
      if (navIds.has(item.id)) {
        diagnostics.push({ code: 'duplicate-nav', moduleId: mod.id, itemId: item.id, message: `重复导航 ID：${item.id}` });
        continue;
      }
      if (!routes.has(item.routeId)) {
        diagnostics.push({ code: 'unknown-route', moduleId: mod.id, itemId: item.id, message: `导航项 ${item.id} 引用未知路由：${item.routeId}` });
        continue;
      }
      if (!Number.isFinite(item.order)) {
        diagnostics.push({ code: 'invalid-order', moduleId: mod.id, itemId: item.id, message: `导航项 ${item.id} 的 order 非法` });
        continue;
      }
      navIds.add(item.id);
      navItems.push({ ...item, moduleId: mod.id });
    }
  }

  navItems.sort((a, b) => (a.order - b.order) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { modules: acceptedModules, routes, navItems, diagnostics };
}

export interface NavFilterContext {
  permissions: ReadonlySet<string> | readonly string[];
  capabilities?: ReadonlySet<string> | readonly string[];
  mode: ShellMode;
}

function has(list: ReadonlySet<string> | readonly string[] | undefined, value: string | undefined): boolean {
  if (value === undefined) return true;
  if (!list) return false;
  return list instanceof Set ? list.has(value) : (list as readonly string[]).includes(value);
}

/** 运行时可见导航：按权限、能力、运行模式过滤；排序与稳定 ID 不变。 */
export function visibleNavItems(registry: NavRegistry, ctx: NavFilterContext, placement: 'rail' | 'rail-footer' = 'rail'): NavItem[] {
  return registry.navItems.filter((item) => {
    if (item.placement !== placement) return false;
    if (!has(ctx.permissions, item.requiredPermission)) return false;
    if (!has(ctx.capabilities, item.requiredCapability)) return false;
    if (item.modes && !item.modes.includes(ctx.mode)) return false;
    return true;
  });
}

/** 路由是否对当前上下文可见（深链/刷新时同样按权限与模式校验）。 */
export function canAccessRoute(registry: NavRegistry, routeId: string, ctx: NavFilterContext): boolean {
  const route = registry.routes.get(routeId);
  if (!route) return false;
  if (!has(ctx.permissions, route.requiredPermission)) return false;
  if (!has(ctx.capabilities, route.requiredCapability)) return false;
  if (route.modes && !route.modes.includes(ctx.mode)) return false;
  return true;
}

export interface ContextSwitchState {
  dirty: boolean;
  runningTaskCount: number;
}

export interface ContextSwitchDecision {
  allowed: boolean;
  requiresConfirm: boolean;
  reason: 'clean' | 'dirty' | 'running' | 'dirty-and-running';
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
