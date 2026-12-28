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

export declare function renderTopnavTopActions(items: readonly TopnavTopAction[], icon: TopnavIconRenderer): string;
export declare function renderTopnavShell(model: TopnavShellModel, icon: TopnavIconRenderer): string;
export declare function topnavShellRuntimeScript(): string;