/** 顶栏 + 内容区 Shell 的模型类型与壳交互运行时。 */

export type TopnavIconSize = 'xs' | 'sm' | 'md' | 'lg';
export type TopnavIconRenderer = (iconId: string, options?: { size?: TopnavIconSize; className?: string }) => string;

export type TopnavNavState = 'default' | 'planned' | 'disabled';

export interface TopnavNavItem {
  id: string;
  routeId: string;
  /** 显式跳转地址（局部导航下可带稳定参数）；省略时按 #/routeId 生成。 */
  href?: string;
  label: string;
  iconId: string;
  active?: boolean;
  /** 该分组内包含当前激活项（自身不是激活项）：分组只展开/着色，不当作选中。 */
  activeTrail?: boolean;
  badge?: string;
  state?: TopnavNavState;
  children?: readonly TopnavNavItem[];
  /** 顶栏分组是否默认展开；只用于预览/固定示例，实际应用默认收起。 */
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

/** 局部导航上下文：顶栏以一个根菜单承载整棵局部树，并可返回上级。 */
export interface TopnavNavContext {
  title: string;
  iconId?: string;
  backHref?: string;
  backLabel?: string;
  breadcrumb: readonly { label: string; href?: string; current?: boolean }[];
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
  /** 存在时为局部导航：顶栏主菜单以该上下文为根，内容区顶部显示面包屑。 */
  navContext?: TopnavNavContext;
  topActions?: readonly TopnavTopAction[];
  pageTitle: string;
  pageHtml: string;
  /** 内容区分区轨道；省略时按单栏既有结构渲染，不制造零收益结构改动。 */
  contentTracks?: TopnavContentTracks;
  stylesheets: readonly string[];
  spriteHtml: string;
  /** 仅页面内容区需要的附加排版样式；壳样式不得写在这里。 */
  appCss?: string;
  theme?: 'cockpit' | 'cockpit-dark';
  boot: unknown;
  clientScript: string;
  overlayTitle?: string;
  overlayHtml?: string;
  labels?: Partial<TopnavShellLabels>;
}

export interface TopnavContentCell {
  region: string;
  scroll: 'scroll' | 'fixed';
  content: 'page' | 'detail';
  /** 本格内容（框架无关节点）；省略即该格留空。 */
  node?: unknown;
}

export interface TopnavContentTracks {
  layoutId: string;
  columns: string;
  cells: readonly TopnavContentCell[];
}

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
  search: string;
  help: string;
  settings: string;
}

