export type TopnavIconSize = 'xs' | 'sm' | 'md' | 'lg';
export type TopnavIconRenderer = (iconId: string, options?: { size?: TopnavIconSize; className?: string }) => string;
export type TopnavNavState = 'default' | 'planned' | 'disabled';

export interface TopnavNavItem {
  id: string;
  routeId: string;
  href?: string;
  label: string;
  iconId: string;
  active?: boolean;
  badge?: string;
  state?: TopnavNavState;
  children?: readonly TopnavNavItem[];
  expanded?: boolean;
}
export interface TopnavNavSection {
  id?: string;
  label?: string;
  system?: boolean;
  items: readonly TopnavNavItem[];
}
export interface TopnavTopAction {
  id: string;
  label: string;
  iconId?: string;
  keep?: boolean;
  href?: string;
  pressed?: boolean;
  active?: boolean;
}
export interface TopnavProjectSwitcher {
  label: string;
  iconId?: string;
  href?: string;
  items?: readonly { id: string; label: string; checked?: boolean; href?: string }[];
}
export interface TopnavAccountMenuItem {
  id: string;
  label: string;
  href?: string;
  danger?: boolean;
}
export interface TopnavNavContext { title: string; iconId?: string; backHref?: string; backLabel?: string; breadcrumb: readonly { label: string; href?: string; current?: boolean }[]; }
export interface TopnavShellLabels {
  workspace: string;
  project: string;
  account: string;
  skipToContent: string;
  primaryNav: string;
  overlay: string;
  close: string;
  openNav: string;
  closeNav: string;
  resizePanel: string;
}
export interface TopnavShellModel {
  appTitle: string;
  documentTitle?: string;
  workspaceName: string;
  projectCount: number;
  projectTitle: string;
  projectSwitcher?: TopnavProjectSwitcher;
  accountName: string;
  accountSubtitle: string;
  accountInitial: string;
  accountMenuItems?: readonly TopnavAccountMenuItem[];
  navSections?: readonly TopnavNavSection[];
  navContext?: TopnavNavContext;
  topActions?: readonly TopnavTopAction[];
  pageTitle: string;
  pageHtml: string;
  stylesheets: readonly string[];
  spriteHtml: string;
  appCss?: string;
  theme?: 'cockpit' | 'cockpit-dark';
  boot: unknown;
  clientScript: string;
  overlayTitle?: string;
  overlayHtml?: string;
  labels?: Partial<TopnavShellLabels>;
}

export declare function topnavShellRuntimeScript(): string;
// ---- React 19 官方薄绑定（注入宿主 API，不 import React）----
export interface TopnavReactApi { createElement(type: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown; Fragment?: unknown; }
export type TopnavReactNode = unknown;
export type TopnavReactIconRenderer = (iconId: string, options?: { size?: TopnavIconSize; className?: string }) => TopnavReactNode;
export interface TopnavShellReactModel extends Omit<TopnavShellModel, 'pageHtml' | 'spriteHtml' | 'overlayHtml' | 'stylesheets' | 'appCss' | 'boot' | 'clientScript'> {
  page?: TopnavReactNode;
  pageMarkup?: string;
  sprite?: TopnavReactNode;
  overlay?: TopnavReactNode;
  overlayMarkup?: string;
  icon: TopnavReactIconRenderer;
  labels?: Partial<TopnavShellLabels>;
}
export interface TopnavShellBinding {
  TopnavShell: (props: TopnavShellReactModel) => TopnavReactNode;
  TopnavNav: (props: { sections: readonly TopnavNavSection[]; icon: TopnavReactIconRenderer; context?: TopnavNavContext }) => TopnavReactNode;
  TopnavDrawerNav: (props: { sections: readonly TopnavNavSection[]; icon: TopnavReactIconRenderer; context?: TopnavNavContext }) => TopnavReactNode;
  TopnavBreadcrumb: (props: { context: TopnavNavContext | undefined; icon: TopnavReactIconRenderer }) => TopnavReactNode;
  TopnavTopActions: (props: { items: readonly TopnavTopAction[]; icon: TopnavReactIconRenderer }) => TopnavReactNode;
}
export declare function createTopnavShellBinding(React: TopnavReactApi): TopnavShellBinding;
