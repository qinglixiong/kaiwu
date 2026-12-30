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
import { appHref, resolveRoutePath } from './links.ts';
import type { AppContext, KaiwuModule, ModulePageEntry, ModulePageResult, ModuleRoutePage, RouteViewState } from './types.ts';

/** 控制台（平台自身应用）的业务模块清单（第三层）；顺序由导航树节点 order 决定，不在页面里拼装。 */
export const KAIWU_MODULES: readonly KaiwuModule[] = Object.freeze([
  workbenchModule,
  studioModule,
  workspaceModule,
  projectsModule,
  assetsModule,
]);

/**
 * 当前应用实例的模块清单（ADR-20261230 D5/D6）：默认就是控制台清单，产品项目可在进程起步时
 * 用 `configureAppModules` 换成自己的页面模块，宿主、路由表、外壳与客户端登记都读这一份。
 */
let activeModules: readonly KaiwuModule[] = KAIWU_MODULES;

export function appModules(): readonly KaiwuModule[] {
  return activeModules;
}

/** 进程内一次性装配应用清单：清空派生缓存，保证路由表与清单永远同步。 */
export function configureAppModules(modules: readonly KaiwuModule[]): void {
  if (modules.length === 0) throw new Error('应用清单不能为空：至少声明一个模块');
  activeModules = Object.freeze([...modules]);
  cachedRegistry = undefined;
}

function registrationFor(mod: KaiwuModule, ctx?: AppContext): ModuleRegistration {
  const navigation = ctx && mod.navigationFor ? mod.navigationFor(ctx) : mod.registration.navigation;
  return navigation === mod.registration.navigation ? mod.registration : { ...mod.registration, ...(navigation === undefined ? {} : { navigation }) };
}

let cachedRegistry: NavigationRegistry | undefined;

/** 静态注册表：用于健康检查、路由归属与默认路由；不依赖运行上下文。 */
export function appRegistry(): NavigationRegistry {
  cachedRegistry ??= createNavigationRegistry(activeModules.map((mod) => mod.registration), { knownSlots: SHELL_SLOT_IDS });
  return cachedRegistry;
}

/** 动态导航注册表：合并模块按当前上下文生成的导航树（如资产中心局部导航）。 */
export function navigationRegistry(ctx: AppContext): NavigationRegistry {
  return createNavigationRegistry(activeModules.map((mod) => registrationFor(mod, ctx)), { knownSlots: SHELL_SLOT_IDS });
}

export function appShellProfile(layoutId = 'console'): ShellProjectProfile {
  return buildShellProfile(activeModules, layoutId);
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
  return activeModules.find((mod) => mod.registration.id === route.moduleId);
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

/** 页面登记归一：服务端装载数据后渲染视图，输出标题 + 框架节点。 */
export function renderModulePage(
  Page: ModulePageEntry,
  ctx: AppContext,
  params?: Readonly<Record<string, string>>,
): ModulePageResult {
  const data = Page.load(ctx, params);
  const node = React.createElement(React.Fragment, null, Page.view(data as never));
  return reactPage(pageTitle(Page, data), node);
}

/** 页面数据（客户端导航用）：返回可序列化的页面数据，视图由客户端用同一份组件渲染。 */
export function renderModulePageData(
  Page: ModulePageEntry,
  ctx: AppContext,
  params?: Readonly<Record<string, string>>,
): { title: string; data: unknown } | null {
  const data = Page.load(ctx, params);
  return { title: pageTitle(Page, data), data };
}

/** 路由声明的视图状态：未声明视为「只有默认态」。 */
export function routeStates(ctx: AppContext, routeId: string): readonly RouteViewState[] {
  const Page = moduleForRoute(routeId)?.pages[routeId];
  if (Page === undefined || Page.states === undefined) return [];
  return Page.states(ctx);
}

/**
 * 目录路径 → 请求：服务端路径路由的唯一入口（ADR-20261230 D4）。
 *
 * `/` 落在默认路由；`/<route 目录>/` 落在该路由；`/<route 目录>/<状态目录>/` 落在该路由的声明状态
 * （参数取状态声明，查询串优先）。未命中已有路由返回 null，由调用方给 404。
 */
export function resolveRouteRequest(
  ctx: AppContext,
  pathname: string,
  search: URLSearchParams,
): { routeId: string; params: Record<string, string> } | null {
  const routes = appRegistry().routes;
  const hit = pathname === '/' ? { routeId: defaultRouteId() } : resolveRoutePath(pathname, routes.keys());
  if (hit === null || !routes.has(hit.routeId)) return null;
  const params: Record<string, string> = {};
  for (const [key, value] of search.entries()) if (key !== 'route' && key !== 'layout') params[key] = value;
  if (hit.stateId !== undefined) {
    const state = routeStates(ctx, hit.routeId).find((item) => item.id === hit.stateId);
    if (state !== undefined) {
      for (const [key, value] of Object.entries(state.params)) if (params[key] === undefined) params[key] = value;
    }
  }
  return { routeId: hit.routeId, params };
}

/** 路由标题：csr 首屏不出页面内容时用它渲染文档标题与页签，与 ssr 同源。 */
export function renderRouteTitle(ctx: AppContext, routeId: string, params?: Readonly<Record<string, string>>): string {
  const Page = moduleForRoute(routeId)?.pages[routeId];
  if (Page === undefined) return routeId;
  return pageTitle(Page, Page.load(ctx, params));
}

/** 页面标题的唯一来源：静态 `title` 或由数据推导的 `titleOf`。 */
function pageTitle(Page: ModuleRoutePage<unknown>, data: unknown): string {
  return Page.titleOf === undefined ? Page.title : Page.titleOf(data);
}

/** 某路由是否有页面登记：`/api/data` 用它给出明确诊断，而不是静默降级。 */
export function hasPage(routeId: string): boolean {
  return moduleForRoute(routeId)?.pages[routeId] !== undefined;
}

/** 浮层数据（`/api/overlay` 与客户端导航共用）：命中模块即返回可序列化数据。 */
export function loadOverlay(ctx: AppContext, kind: string, resourceId: string): { title: string; data: unknown } | null {
  for (const mod of activeModules) {
    const overlay = mod.overlay;
    if (overlay === undefined) continue;
    const data = overlay.load(ctx, kind, resourceId);
    if (data === null) continue;
    return { title: overlay.titleOf === undefined ? overlay.title : overlay.titleOf(data), data };
  }
  return null;
}

/** 浮层节点：与 `loadOverlay` 同一份求值，只是把视图节点直接产出。 */
export function renderOverlay(ctx: AppContext, kind: string, resourceId: string): ModulePageResult {
  for (const mod of activeModules) {
    const overlay = mod.overlay;
    if (overlay === undefined) continue;
    const data = overlay.load(ctx, kind, resourceId);
    if (data === null) continue;
    const title = overlay.titleOf === undefined ? overlay.title : overlay.titleOf(data);
    return reactPage(title, overlay.view(data as never));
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