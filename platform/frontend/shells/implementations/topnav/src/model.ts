/**
 * topnav 布局的框架无关模型装配器：导航解析结果与上下文事实 → 布局模型。
 * 不 import React / Vue，也不反向依赖 platform/app；输出结构供 React 与 Vue 薄绑定共用。
 */
import type { NavigationResolution, NavigationTarget, ResolvedNavigationNode, ResolvedNavigationSection } from '../../../../../public/contracts/navigation/src/index.ts';
import { contentCells } from '../../../../../public/contracts/page-layout/src/index.ts';
import type { PageRegionScroll } from '../../../../../public/contracts/page-layout/src/index.ts';
import type { TopnavAccountMenuItem, TopnavContentTracks, TopnavNavContext, TopnavNavItem, TopnavNavSection, TopnavTopAction } from './assembly.ts';

export type NavHrefPolicy = (target: NavigationTarget) => string;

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
  /** 内容区分区轨道（由装配处投影后传入）；省略时按单栏渲染。 */
  readonly contentTracks?: {
    readonly layoutId: string;
    readonly columns: string;
    readonly regions: readonly { readonly id: string; readonly scroll: PageRegionScroll; readonly content?: unknown }[];
  };
  readonly summaryItems: ReadonlyArray<{ level: string; stale: boolean; iconId: string; label: string; detail: string }>;
}

function targetHref(target: NavigationTarget | undefined, hrefFor: NavHrefPolicy): string | undefined {
  return target ? hrefFor(target) : undefined;
}

export function toTopnavNavItem(node: ResolvedNavigationNode, hrefFor: NavHrefPolicy, fallbackIcon = 'box'): TopnavNavItem {
  const target = node.target;
  const href = targetHref(target, hrefFor);
  return {
    id: node.id,
    routeId: target?.routeId ?? '',
    ...(href === undefined ? {} : { href }),
    label: node.labelKey,
    iconId: node.iconId ?? fallbackIcon,
    ...(node.active ? { active: true } : {}),
    ...(node.activeTrail ? { activeTrail: true } : {}),
    state: node.state,
    ...(node.badge === undefined ? {} : { badge: node.badge }),
    ...(node.children === undefined ? {} : { children: node.children.map((child) => toTopnavNavItem(child, hrefFor, node.iconId ?? fallbackIcon)) }),
  };
}

export function toTopnavNavSections(sections: readonly ResolvedNavigationSection[], hrefFor: NavHrefPolicy): TopnavNavSection[] {
  return sections.map((section) => ({
    id: section.id,
    ...(section.labelKey === undefined ? {} : { label: section.labelKey }),
    system: section.role === 'utility',
    items: section.items.map((item) => toTopnavNavItem(item, hrefFor)),
  }));
}

export function toTopnavNavContext(view: NavigationResolution, hrefFor: NavHrefPolicy): TopnavNavContext | undefined {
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

export function topnavNavigationModel(view: NavigationResolution, hrefFor: NavHrefPolicy): {
  navSections: TopnavNavSection[];
  navContext?: TopnavNavContext;
  breadcrumbContext?: TopnavNavContext;
  local: boolean;
} {
  const context = toTopnavNavContext(view, hrefFor);
  const breadcrumbContext = view.root.mode !== 'local' || view.breadcrumb.length === 0 ? undefined : {
    title: view.root.labelKey ?? '',
    ...(view.root.iconId === undefined ? {} : { iconId: view.root.iconId }),
    breadcrumb: view.breadcrumb.map((item) => {
      const href = targetHref(item.target, hrefFor);
      return {
        label: item.labelKey,
        ...(href === undefined ? {} : { href }),
        current: item.current,
      };
    }),
  };
  return {
    navSections: toTopnavNavSections(view.sections, hrefFor),
    ...(context === undefined ? {} : { navContext: context }),
    ...(breadcrumbContext === undefined ? {} : { breadcrumbContext }),
    local: context !== undefined,
  };
}

function contentTracksModel(tracks: NonNullable<ShellModelInputLike['contentTracks']>): TopnavContentTracks {
  return {
    layoutId: tracks.layoutId,
    columns: tracks.columns,
    cells: contentCells(tracks.regions).map((cell) => {
      const region = tracks.regions.find((item) => item.id === cell.region);
      return { region: cell.region, scroll: cell.scroll, content: cell.content, ...(region?.content === undefined ? {} : { node: region.content }) };
    }),
  };
}

export function buildTopnavShellModel(input: ShellModelInputLike): Record<string, unknown> {
  const { brand, nav, hrefFor } = input;
  const projectSwitcherLabel = brand.projectSwitcherLabel ?? brand.fullName;
  const railTitle = brand.railTitle ?? projectSwitcherLabel;
  const projectSwitcher = {
    label: projectSwitcherLabel,
    iconId: brand.markIconId ?? 'box',
    href: hrefFor({ routeId: brand.homeRoute ?? 'workspace.overview' }),
  };
  const accountMenuItems: TopnavAccountMenuItem[] = [
    { id: 'workspace', label: '工作空间', href: hrefFor({ routeId: 'workspace.overview' }) },
    { id: 'projects', label: '我的项目', href: hrefFor({ routeId: 'projects.list' }) },
  ];
  const topActions: TopnavTopAction[] = [{ id: 'theme', label: '深色', iconId: 'moon', keep: true, pressed: false }];
  const navModel = topnavNavigationModel(nav, hrefFor);
  return {
    appTitle: brand.fullName,
    documentTitle: brand.internationalName,
    workspaceName: input.workspaceName,
    projectCount: input.projectCount,
    projectTitle: railTitle,
    projectSwitcher,
    accountName: '本地用户',
    accountSubtitle: 'Local · 仅本机',
    accountInitial: '本',
    accountMenuItems,
    navSections: navModel.navSections,
    ...(navModel.navContext === undefined ? {} : { navContext: navModel.navContext }),
    topActions,
    page: input.pageNode,
    ...(input.contentTracks === undefined ? {} : { contentTracks: contentTracksModel(input.contentTracks) }),
    overlay: null,
  };
}

/** topnav 主导航必须绑定到 header 区域槽位（React 与 Vue 共用同一条声明约束）。 */
export function assertTopnavPrimaryNavSlot(regions: { readonly side: readonly { readonly slot: string }[]; readonly header: readonly { readonly slot: string }[] }): void {
  if (!regions.header.some((entry) => entry.slot === 'primary-nav')) {
    throw new Error('布局 topnav 的声明未把 primary-nav 绑定到 header，不能装配顶栏主导航');
  }
}
