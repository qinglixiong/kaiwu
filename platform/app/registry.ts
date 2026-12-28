/** 统一应用装配（第二层）：注册第三层模块，并复用第一层 console 契约做导航过滤与 Bottom 状态聚合。 */
import {
  canAccessRoute,
  createNavRegistry,
  visibleNavItems,
  type NavItem,
  type NavRegistry,
  type NavFilterContext,
} from '../frontend/layouts/console/src/navigation.ts';
import { deriveBottomStatus, type BottomStatusSummary } from '../frontend/layouts/console/src/status.ts';
import { workbenchModule } from '../modules/workbench/index.ts';
import { studioModule } from '../modules/studio/index.ts';
import { workspaceModule } from '../modules/workspace/index.ts';
import { projectsModule } from '../modules/projects/index.ts';
import { assetsModule } from '../modules/assets/index.ts';
import { SHELL_SLOT_IDS } from '../public/contracts/shell-slots/src/index.ts';
import { buildShellProfile } from './shell.ts';
import type { ShellProjectProfile } from '../public/contracts/shell-slots/src/index.ts';
import type { AppContext, KaiwuModule, ModulePageResult } from './types.ts';

/** Kaiwu 自己的业务模块清单（第三层）；顺序由各模块 navItem.order 决定，不在页面里拼装。 */
export const KAIWU_MODULES: readonly KaiwuModule[] = Object.freeze([
  workbenchModule,
  studioModule,
  workspaceModule,
  projectsModule,
  assetsModule,
]);

let cachedRegistry: NavRegistry | undefined;

export function appRegistry(): NavRegistry {
  cachedRegistry ??= createNavRegistry(KAIWU_MODULES.map((mod) => mod.registration), { knownSlots: SHELL_SLOT_IDS });
  return cachedRegistry;
}

export function appShellProfile(layoutId = 'console'): ShellProjectProfile {
  return buildShellProfile(KAIWU_MODULES, layoutId);
}

export function appFilterContext(ctx: AppContext): NavFilterContext {
  // Local 模式无云端账号与权限系统：全部已注册模块可见；权限过滤保留给 Hosted/Hybrid。
  return { permissions: [], capabilities: [], mode: ctx.mode };
}

export function railNavItems(ctx: AppContext, placement: 'rail' | 'rail-footer' = 'rail'): NavItem[] {
  return visibleNavItems(appRegistry(), appFilterContext(ctx), placement);
}

export function moduleForRoute(routeId: string): KaiwuModule | undefined {
  const route = appRegistry().routes.get(routeId);
  if (!route) return undefined;
  return KAIWU_MODULES.find((mod) => mod.registration.id === route.moduleId);
}

export function defaultRouteId(): string {
  return visibleNavItems(appRegistry(), { permissions: [], mode: 'local' })[0]?.routeId ?? 'workbench.home';
}

export function renderRoute(ctx: AppContext, routeId: string, params?: Readonly<Record<string, string>>): ModulePageResult {
  if (!canAccessRoute(appRegistry(), routeId, appFilterContext(ctx))) {
    return { title: '页面不可用', html: '<div class="kw-empty"><p>当前上下文无法访问该页面，或页面不存在。</p><a class="kw-btn is-secondary is-md" href="#/workbench.home">返回工作台</a></div>' };
  }
  const mod = moduleForRoute(routeId);
  const renderer = mod?.pages[routeId];
  if (!mod || !renderer) {
    return { title: '页面不存在', html: '<div class="kw-empty"><p>没有找到这个页面。</p><a class="kw-btn is-secondary is-md" href="#/workbench.home">返回工作台</a></div>' };
  }
  return renderer(ctx, params);
}

export function renderOverlay(ctx: AppContext, kind: string, resourceId: string): ModulePageResult {
  for (const mod of KAIWU_MODULES) {
    const result = mod.overlay?.(ctx, kind, resourceId);
    if (result) return result;
  }
  return { title: '详情', html: `<p class="kw-muted">没有找到资源 <code>${resourceId}</code> 的 ${kind} 内容。</p>` };
}

export function bottomStatus(ctx: AppContext): BottomStatusSummary {
  return deriveBottomStatus({
    mode: ctx.mode,
    runtime: ctx.runtime,
    sync: ctx.sync,
    tasks: ctx.tasks,
    health: ctx.health,
  });
}
