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
import { RButton } from './react-ui.ts';
import { reactPage } from './react-page.ts';
import { workbenchModule } from '../modules/workbench/index.ts';
import { studioModule } from '../modules/studio/index.ts';
import { workspaceModule } from '../modules/workspace/index.ts';
import { projectsModule } from '../modules/projects/index.ts';
import { assetsModule } from '../modules/assets/index.ts';
import { SHELL_SLOT_IDS } from '../public/contracts/shell-slots/src/index.ts';
import { buildShellProfile } from './shell.ts';
import type { ShellProjectProfile } from '../public/contracts/shell-slots/src/index.ts';
import { appHref } from './links.ts';
import type { AppContext, KaiwuModule, ModulePageEntry, ModulePageResult, ModuleRoutePage, RouteViewState } from './types.ts';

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
      React.createElement(RButton, { href: appHref(ctx, 'workbench.home'), variant: 'plain' }, '返回工作台')));
  }
  const mod = moduleForRoute(routeId);
  const Page = mod?.pages[routeId];
  if (!mod || !Page) {
    return reactPage('页面不存在', React.createElement('div', { className: 'kw-empty' },
      React.createElement('p', null, '没有找到这个页面。'),
      React.createElement(RButton, { href: appHref(ctx, 'workbench.home'), variant: 'plain' }, '返回工作台')));
  }
  return renderModulePage(Page, ctx, params);
}

/**
 * 页面登记归一：数据化页面（`load` + `view`）在服务端装载数据后渲染视图；
 * 迁移期页面直接执行。两者输出同一种 `ModulePageResult`，调用方无需分支。
 */
export function renderModulePage(
  Page: ModulePageEntry,
  ctx: AppContext,
  params?: Readonly<Record<string, string>>,
): ModulePageResult {
  if (typeof Page === 'function') return Page(ctx, params);
  const data = Page.load(ctx, params);
  const node = React.createElement(React.Fragment, null, Page.view(data as never));
  return reactPage(pageTitle(Page, data), node);
}

/** 页面数据（客户端导航用）：只对数据化页面可用，返回可序列化的页面数据。 */
export function renderModulePageData(
  Page: ModulePageEntry,
  ctx: AppContext,
  params?: Readonly<Record<string, string>>,
): { title: string; data: unknown } | null {
  if (typeof Page === 'function') return null;
  const data = Page.load(ctx, params);
  return { title: pageTitle(Page, data), data };
}

/** 路由声明的视图状态：只有数据化页面可以声明；未声明视为「只有默认态」。 */
export function routeStates(ctx: AppContext, routeId: string): readonly RouteViewState[] {
  const Page = moduleForRoute(routeId)?.pages[routeId];
  if (Page === undefined || typeof Page === 'function' || Page.states === undefined) return [];
  return Page.states(ctx);
}

/** 路由标题：csr 首屏不出页面内容时用它渲染文档标题与页签，与 ssr 同源。 */
export function renderRouteTitle(ctx: AppContext, routeId: string, params?: Readonly<Record<string, string>>): string {
  const Page = moduleForRoute(routeId)?.pages[routeId];
  if (Page === undefined) return routeId;
  if (typeof Page === 'function') return Page(ctx, params).title;
  return pageTitle(Page, Page.load(ctx, params));
}

/** 页面标题的唯一来源：静态 `title` 或由数据推导的 `titleOf`。 */
function pageTitle(Page: ModuleRoutePage<unknown>, data: unknown): string {
  return Page.titleOf === undefined ? Page.title : Page.titleOf(data);
}

/** 某路由是否已数据化：CSR 模式与 `/api/data` 用它给出明确诊断，而不是静默降级。 */
export function isDataPage(routeId: string): boolean {
  const mod = moduleForRoute(routeId);
  const Page = mod?.pages[routeId];
  return Page !== undefined && typeof Page !== 'function';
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