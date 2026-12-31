/**
 * console 布局的框架无关模型装配器：导航解析结果与上下文事实 → 布局模型。
 * 不 import React / Vue，也不反向依赖 platform/app；输出结构供 React 与 Vue 薄绑定共用。
 */
import type { NavigationResolution, NavigationTarget, ResolvedNavigationNode, ResolvedNavigationSection } from '../../../../public/contracts/navigation/src/index.ts';
import { openTab } from './tabs.ts';
import { contentCellsFromRegions } from './assembly.ts';
import type { ConsoleAccountMenuItem, ConsoleContentTracks, ConsoleNavButton, ConsoleNavContext, ConsoleNavSection, ConsoleTabView, ConsoleTopAction } from './assembly.ts';

export type NavHrefPolicy = (target: NavigationTarget) => string;

export interface ShellContentTracks {
  readonly layoutId: string;
  readonly columns: string;
  readonly regions: ReadonlyArray<{ readonly id: string; readonly scroll: 'scroll' | 'fixed' }>;
  /** 从区内容（框架无关节点）；省略时从区留空。 */
  readonly detail?: unknown;
}

export interface ShellModelInputLike {
  readonly brand: { fullName: string; internationalName: string; projectSwitcherLabel?: string; railTitle?: string; markIconId?: string; homeRoute?: string };
  readonly workspaceName: string;
  readonly projectCount: number;
  readonly nav: NavigationResolution;
  readonly hrefFor: NavHrefPolicy;
  readonly routeHref: string;
  readonly routeId: string;
  readonly routeIconId: string;
  readonly pageTitle: string;
  readonly pageNode: unknown;
  /** 分区轨道投影；由管线按页面声明算好，布局只消费。 */
  readonly contentTracks?: ShellContentTracks;
  readonly summaryItems: ReadonlyArray<{ level: string; stale: boolean; iconId: string; label: string; detail: string }>;
}

function targetHref(target: NavigationTarget | undefined, hrefFor: NavHrefPolicy): string | undefined {
  return target ? hrefFor(target) : undefined;
}

export function toConsoleNavButton(node: ResolvedNavigationNode, hrefFor: NavHrefPolicy, fallbackIcon = 'box'): ConsoleNavButton {
  const target = node.target;
  const href = targetHref(target, hrefFor);
  return {
    id: node.id,
    routeId: target?.routeId ?? '',
    ...(href === undefined ? {} : { href }),
    label: node.labelKey,
    iconId: node.iconId ?? fallbackIcon,
    active: node.active,
    ...(node.activeTrail ? { activeTrail: true } : {}),
    state: node.state,
    expanded: node.expanded,
    ...(node.subtitle === undefined ? {} : { subtitle: node.subtitle }),
    ...(node.badge === undefined ? {} : { badge: node.badge }),
    ...(node.children === undefined ? {} : { children: node.children.map((child) => toConsoleNavButton(child, hrefFor, node.iconId ?? fallbackIcon)) }),
  };
}

export function toConsoleNavSections(sections: readonly ResolvedNavigationSection[], hrefFor: NavHrefPolicy): ConsoleNavSection[] {
  return sections.map((section) => ({
    id: section.id,
    ...(section.labelKey === undefined ? {} : { label: section.labelKey }),
    system: section.role === 'utility',
    items: section.items.map((item) => toConsoleNavButton(item, hrefFor)),
  }));
}

export function toConsoleNavContext(view: NavigationResolution, hrefFor: NavHrefPolicy): ConsoleNavContext | undefined {
  if (view.root.mode !== 'local') return undefined;
  const backHref = targetHref(view.root.backTarget, hrefFor);
  return {
    title: view.root.labelKey ?? '',
    ...(view.root.iconId === undefined ? {} : { iconId: view.root.iconId }),
    ...(backHref === undefined ? {} : { backHref, backLabel: '返回' }),
    breadcrumb: view.breadcrumb.map((item) => {
      const href = targetHref(item.target, hrefFor);
      return {
        label: item.labelKey,
        ...(href === undefined ? {} : { href }),
        current: item.current,
      };
    }),
  };
}

export function consoleNavigationModel(view: NavigationResolution, hrefFor: NavHrefPolicy): {
  navSections: ConsoleNavSection[];
  navContext?: ConsoleNavContext;
  local: boolean;
} {
  const context = toConsoleNavContext(view, hrefFor);
  return { navSections: toConsoleNavSections(view.sections, hrefFor), ...(context === undefined ? {} : { navContext: context }), local: context !== undefined };
}

function contentTracksModel(tracks: ShellContentTracks): ConsoleContentTracks {
  return {
    layoutId: tracks.layoutId,
    columns: tracks.columns,
    cells: contentCellsFromRegions(tracks.regions),
    ...(tracks.detail === undefined ? {} : { detail: tracks.detail }),
  };
}

export function buildConsoleShellModel(input: ShellModelInputLike): Record<string, unknown> {
  const { brand, nav, hrefFor } = input;
  const projectSwitcherLabel = brand.projectSwitcherLabel ?? brand.fullName;
  const railTitle = brand.railTitle ?? projectSwitcherLabel;
  const projectSwitcher = {
    label: projectSwitcherLabel,
    iconId: brand.markIconId,
    href: hrefFor({ routeId: brand.homeRoute ?? 'workspace.overview' }),
  };
  const accountMenuItems: ConsoleAccountMenuItem[] = [
    { id: 'workspace', label: '工作空间', href: hrefFor({ routeId: 'workspace.overview' }) },
    { id: 'projects', label: '我的项目', href: hrefFor({ routeId: 'projects.list' }) },
  ];
  const topActions: ConsoleTopAction[] = [{ id: 'theme', label: '深色', iconId: 'moon', keep: true, pressed: false }];
  const navSections = toConsoleNavSections(nav.sections, hrefFor);
  const navContext = toConsoleNavContext(nav, hrefFor);
  const initialTabState = openTab({ tabs: [], activeId: null }, { viewId: input.routeId, title: input.pageTitle, contextKey: 'local', iconId: input.routeIconId });
  const tabs: ConsoleTabView[] = initialTabState.tabs.map((tab) => ({
    id: tab.id,
    viewId: tab.viewId,
    title: tab.title,
    ...(tab.iconId === undefined ? {} : { iconId: tab.iconId }),
    href: input.routeHref,
    pinned: tab.pinned,
    active: tab.id === initialTabState.activeId,
  }));
  return {
    ...(input.contentTracks === undefined ? {} : { contentTracks: contentTracksModel(input.contentTracks) }),
    appTitle: brand.fullName,
    documentTitle: brand.internationalName,
    workspaceName: input.workspaceName,
    projectCount: input.projectCount,
    railTitle,
    railSwitcher: projectSwitcher,
    accountName: '本地用户',
    accountSubtitle: 'Local · 仅本机',
    accountInitial: '本',
    accountMenuItems,
    navSections,
    ...(navContext === undefined ? {} : { navContext }),
    topActions,
    tabs,
    statuses: input.summaryItems.map((item) => ({ level: item.level, stale: item.stale, iconId: item.iconId, label: item.label, detail: item.detail })),
    page: input.pageNode,
    overlay: null,
  };
}

/** console 主导航必须绑定到 side 区域槽位（React 与 Vue 共用同一条声明约束）。 */
export function assertConsolePrimaryNavSlot(regions: { readonly side: readonly { readonly slot: string }[]; readonly header: readonly { readonly slot: string }[] }): void {
  if (!regions.side.some((entry) => entry.slot === 'primary-nav')) {
    throw new Error('布局 console 的声明未把 primary-nav 绑定到 side，不能装配侧栏主导航');
  }
}
