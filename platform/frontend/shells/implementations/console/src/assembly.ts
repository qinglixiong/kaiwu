/**
 * 五区 Console Shell 的模型类型（结构与渲染由框架绑定产出）。
 * 内容区分几条轨道、每格放什么由本文件定死，绑定只负责画。
 */
import { contentCells, type PageLayoutTracks, type PageRegionScroll } from '../../../../../public/contracts/page-layout/src/index.ts';


export type ConsoleIconSize = 'xs' | 'sm' | 'md' | 'lg';
export type ConsoleIconRenderer = (iconId: string, options?: { size?: ConsoleIconSize; className?: string }) => string;

export type ConsoleNavState = 'default' | 'planned' | 'disabled';

export interface ConsoleNavButton {
  id: string;
  routeId: string;
  /** 显式跳转地址（局部导航下可带稳定参数）；省略时按 #/routeId 生成。 */
  href?: string;
  label: string;
  iconId: string;
  active?: boolean;
  /** 该分组内包含当前激活项（自身不是激活项）：分组只展开/着色，不当作选中。 */
  activeTrail?: boolean;
  subtitle?: string;
  badge?: string;
  state?: ConsoleNavState;
  /** 提供子节点时渲染为可展开分组（点击标题切换展开/收起）。 */
  children?: readonly ConsoleNavButton[];
  /** 分组默认是否展开；省略时默认展开。 */
  expanded?: boolean;
  /** 缩进层级；默认 0，子节点由装配器自动 +1。 */
  depth?: number;
}

export interface ConsoleNavSection {
  id?: string;
  label?: string;
  system?: boolean;
  items: readonly ConsoleNavButton[];
}

export interface ConsoleTabView {
  id: string;
  viewId: string;
  title: string;
  iconId?: string;
  /** 页签链接口径：由宿主按应用形态生成（hash 或目录路径）。缺省时绑定退回 `#/viewId`。 */
  href?: string;
  active: boolean;
  pinned?: boolean;
}

export interface ConsoleStatusView {
  level: 'normal' | 'attention' | 'warning' | 'critical';
  stale?: boolean;
  iconId: string;
  label: string;
  detail: string;
}

/** 顶栏中段动作（放不下自动收进「更多」，参照 ShellTopActions）。 */
export interface ConsoleTopAction {
  id: string;
  label: string;
  iconId?: string;
  /** 常驻项：永不收进更多。 */
  keep?: boolean;
  /** 有值时作为链接动作。 */
  href?: string;
  /** 可切换动作（如主题开关）的按下态。 */
  pressed?: boolean;
  /** 按钮生效状态（等宽切换等）。 */
  active?: boolean;
}

/** 左栏头部项目切换器（参照 ShellRail 的 switcher / rail.brand.name 两个分支）。 */
export interface ConsoleRailSwitcher {
  label: string;
  iconId?: string;
  /** 有 href 时渲染为链接，否则是按钮（可配合客户端菜单）。 */
  href?: string;
  items?: readonly { id: string; label: string; checked?: boolean; href?: string }[];
}

/** 内容区悬浮工具条动作（参照 ShellToolbar）。 */
export interface ConsoleToolbarItem {
  id?: string;
  label: string;
  iconId?: string;
  href?: string;
  pressed?: boolean;
}

/** 内容区右上视图切换（参照 ShellViewToggle）。 */
export interface ConsoleViewToggleItem {
  id: string;
  label: string;
  active?: boolean;
}

export interface ConsoleAccountMenuItem {
  id: string;
  label: string;
  href?: string;
  danger?: boolean;
}

/** 局部导航上下文：返回入口、当前导航根标题与由平台解析的面包屑。 */
export interface ConsoleNavContext {
  title: string;
  iconId?: string;
  backHref?: string;
  backLabel?: string;
  breadcrumb: readonly { label: string; href?: string; current?: boolean }[];
}

export interface ConsoleShellModel {
  appTitle: string;
  /** 浏览器文档标题前缀；缺省与 appTitle 相同。 */
  documentTitle?: string;
  workspaceName: string;
  projectCount: number;
  railTitle: string;
  railSwitcher?: ConsoleRailSwitcher;
  accountName: string;
  accountSubtitle: string;
  accountInitial: string;
  /** 账号菜单项；省略时触发器为静态按钮（不弹菜单）。 */
  accountMenuItems?: readonly ConsoleAccountMenuItem[];
  /** 单分区导航（兼容旧调用）；与 navSections 二选一，navSections 优先。 */
  navItems?: readonly ConsoleNavButton[];
  /** 分区导航（推荐）：支持分区标题、系统区沉底、分组与子菜单。 */
  navSections?: readonly ConsoleNavSection[];
  /** 存在时为局部导航：侧栏以该上下文为根，并在内容区顶部展示面包屑。 */
  navContext?: ConsoleNavContext;
  footerNavItems?: readonly ConsoleNavButton[];
  /** 顶栏中段动作带；放不下时收进「更多」。 */
  topActions?: readonly ConsoleTopAction[];
  /** 顶栏右侧保存态提示（参照 ShellTopBar 的 saveLabel）。 */
  saveLabel?: string;
  /** 内容区悬浮工具条动作；省略时不渲染。 */
  toolbar?: readonly ConsoleToolbarItem[];
  /** 内容区右上视图切换；省略时不渲染。 */
  viewToggle?: readonly ConsoleViewToggleItem[];
  pageTitle: string;
  pageHtml: string;
  /** 内容区分区轨道；省略时按单栏既有结构渲染，不制造零收益结构改动。 */
  contentTracks?: ConsoleContentTracks;
  tabs: readonly ConsoleTabView[];
  statuses: readonly ConsoleStatusView[];
  /** 按顺序加载的壳与基础资产样式 URL。 */
  stylesheets: readonly string[];
  /** 调用方按需内联的图标 sprite HTML。 */
  spriteHtml: string;
  /** 仅页面内容区需要的附加排版样式；壳样式不得写在这里。 */
  appCss?: string;
  theme?: 'cockpit' | 'cockpit-dark';
  /** 启动配置对象；由装配器序列化并转义，避免脚本注入。 */
  boot: unknown;
  clientScript: string;
  overlayTitle?: string;
  overlayHtml?: string;
  labels?: Partial<ConsoleShellLabels>;
}

export interface ConsoleShellLabels {
  workspace: string;
  project: string;
  account: string;
  skipToContent: string;
  primaryNav: string;
  tabs: string;
  globalStatus: string;
  close: string;
  closeAllTabs: string;
  hideRail: string;
  toggleRail: string;
  expandRail: string;
  openRail: string;
  closeRail: string;
  overlay: string;
  moreActions: string;
  resizePanel: string;
  search: string;
  help: string;
  settings: string;
}

/** 内容区一格：分区投影翻成外壳能直接画的格子。 */
export interface ConsoleContentCell {
  region: string;
  scroll: PageRegionScroll;
  /** page：承载页面主体；detail：承载本区插入点的内容。 */
  content: 'page' | 'detail';
  /** 本格内容（框架无关节点）；省略即该格留空。 */
  node?: unknown;
}

export interface ConsoleContentTracks {
  layoutId: string;
  columns: string;
  cells: readonly ConsoleContentCell[];
}

/**
 * 分区投影 → 内容区格子：首区放页面，其余放从区。
 * 只剩一个可见区时不启用网格——单轨网格与既有结构等价，凭空加一层 DOM 只是噪音。
 */
/** 区 → 格子的归属规则：首区放页面，其余放从区。一条规则只有一处，装配器与模型层共用。 */
export function contentCellsFromRegions(regions: readonly { readonly id: string; readonly scroll: PageRegionScroll; readonly content?: unknown }[]): ConsoleContentCell[] {
  return contentCells(regions).map((cell) => {
    const region = regions.find((item) => item.id === cell.region);
    return { region: cell.region, scroll: cell.scroll, content: cell.content, ...(region?.content === undefined ? {} : { node: region.content }) };
  });
}

export function planContentTracks(layoutId: string, tracks: PageLayoutTracks): ConsoleContentTracks | undefined {
  if (tracks.regions.length < 2) return undefined;
  return { layoutId, columns: tracks.columns, cells: contentCellsFromRegions(tracks.regions) };
}
