/** 统一应用装配（第二层）：注册第三层模块，并把导航解析委托给平台级 `kaiwu.navigation/1` 契约。 */
import {
  canAccessRoute,
  createNavigationRegistry,
  defaultRouteId as resolveDefaultRouteId,
  resolveNavigation,
  type ModuleRegistration,
  type NavigationFilterContext,
  type NavigationLocation,
  type NavigationRegistry,
  type NavigationResolution,
} from '../public/contracts/navigation/src/index.ts';
import { deriveBottomStatus, type BottomStatusSummary } from '../frontend/layouts/console/src/status.ts';
import * as React from 'react';
import { RButton, reactPage } from './react-ui.ts';
import { workbenchModule } from '../modules/workbench/index.ts';
import { studioModule } from '../modules/studio/index.ts';
import { workspaceModule } from '../modules/workspace/index.ts';
import { projectsModule } from '../modules/projects/index.ts';
import { assetsModule } from '../modules/assets/index.ts';
import { SHELL_SLOT_IDS } from '../public/contracts/shell-slots/src/index.ts';
import { buildShellProfile } from './shell.ts';
import type { ShellProjectProfile } from '../public/contracts/shell-slots/src/index.ts';
import type { AppContext, KaiwuModule, ModulePageResult } from './types.ts';

/** Kaiwu 自己的业务模块清单（第三层）；顺序由导航树节点 order 决定，不在页面里拼装。 */
export const KAIWU_MODULES: readonly KaiwuModule[] = Object.freeze([
  workbenchModule,
  studioModule,
  workspaceModule,
  projectsModule,
  assetsModule,
]);

function registrationFor(mod: KaiwuModule, ctx?: AppContext): ModuleRegistration {
  const navigation = ctx && mod.navigationFor ? mod.navigationFor(ctx) : mod.registration.navigation;
  return navigation === mod.registration.navigation ? mod.registration : { ...mod.registration, ...(navigation === undefined ? {} : { navigation }) };
}

let cachedRegistry: NavigationRegistry | undefined;

/** 静态注册表：用于健康检查、路由归属与默认路由；不依赖运行上下文。 */
export function appRegistry(): NavigationRegistry {
  cachedRegistry ??= createNavigationRegistry(KAIWU_MODULES.map((mod) => mod.registration), { knownSlots: SHELL_SLOT_IDS });
  return cachedRegistry;
}

/** 动态导航注册表：合并模块按当前上下文生成的导航树（如资产中心局部导航）。 */
export function navigationRegistry(ctx: AppContext): NavigationRegistry {
  return createNavigationRegistry(KAIWU_MODULES.map((mod) => registrationFor(mod, ctx)), { knownSlots: SHELL_SLOT_IDS });
}

export function appShellProfile(layoutId = 'console'): ShellProjectProfile {
  return buildShellProfile(KAIWU_MODULES, layoutId);
}

export function appFilterContext(ctx: AppContext): NavigationFilterContext {
  // Local 模式无云端账号与权限系统：全部已注册模块可见；权限过滤保留给 Hosted/Hybrid。
  return { permissions: [], capabilities: [], mode: ctx.mode };
}

/** 统一导航解析：业务只声明一棵树，导航根、局部导航、激活路径与面包屑由平台在此解析。 */
export function appNavigation(ctx: AppContext, location: NavigationLocation): NavigationResolution {
  return resolveNavigation(navigationRegistry(ctx), location, appFilterContext(ctx));
}

export function moduleForRoute(routeId: string): KaiwuModule | undefined {
  const route = appRegistry().routes.get(routeId);
  if (!route) return undefined;
  return KAIWU_MODULES.find((mod) => mod.registration.id === route.moduleId);
}

export function defaultRouteId(): string {
  return resolveDefaultRouteId(appRegistry(), { permissions: [], capabilities: [], mode: 'local' }) ?? 'workbench.home';
}

export function renderRoute(ctx: AppContext, routeId: string, params?: Readonly<Record<string, string>>): ModulePageResult {
  if (!canAccessRoute(appRegistry(), routeId, appFilterContext(ctx))) {
    return reactPage('页面不可用', React.createElement('div', { className: 'kw-empty' },
      React.createElement('p', null, '当前上下文无法访问该页面，或页面不存在。'),
      React.createElement(RButton, { href: '#/workbench.home', variant: 'plain' }, '返回工作台')));
  }
  const mod = moduleForRoute(routeId);
  const renderer = mod?.pages[routeId];
  if (!mod || !renderer) {
    return reactPage('页面不存在', React.createElement('div', { className: 'kw-empty' },
      React.createElement('p', null, '没有找到这个页面。'),
      React.createElement(RButton, { href: '#/workbench.home', variant: 'plain' }, '返回工作台')));
  }
  return renderer(ctx, params);
}

export function renderOverlay(ctx: AppContext, kind: string, resourceId: string): ModulePageResult {
  for (const mod of KAIWU_MODULES) {
    const result = mod.overlay?.(ctx, kind, resourceId);
    if (result) return result;
  }
  return reactPage('详情', React.createElement('p', { className: 'kw-muted' }, '没有找到资源 ', React.createElement('code', null, resourceId), ` 的 ${kind} 内容。`));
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