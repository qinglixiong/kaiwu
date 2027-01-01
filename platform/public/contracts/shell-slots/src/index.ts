/**
 * 标准语义槽位契约（kaiwu.shell-slots/2）的纯字典、布局声明校验、区域绑定解析与切壳预检。
 * 语义槽位跨项目/布局固定；物理区域与呈现形态由布局声明，绑定进区域，不进入槽位名称。
 */
export const SHELL_SLOTS_SCHEMA_ID = 'kaiwu.shell-slots/2' as const;

export const SHELL_SLOT_GROUPS = ['global', 'navigation', 'content'] as const;
export type ShellSlotGroup = (typeof SHELL_SLOT_GROUPS)[number];

export interface ShellSlotGroupDefinition {
  id: ShellSlotGroup;
  label: string;
  description: string;
}

export const SHELL_GROUP_DEFINITIONS: readonly ShellSlotGroupDefinition[] = Object.freeze([
  { id: 'global', label: '全局', description: '跨页面的全局入口与顶层容器' },
  { id: 'navigation', label: '导航', description: '主导航树、顶栏全局动作与页面标签' },
  { id: 'content', label: '内容', description: '当前页面的页头、主内容、详情与底栏状态' },
]);

export interface ShellSlotDefinition {
  id: ShellSlotId;
  group: ShellSlotGroup;
  label: string;
  description: string;
  /** 平台底线槽位：布局必须 provided，或显式 degraded 到最终 provided 的槽位。 */
  baseline: boolean;
  order: number;
}

/**
 * 16 个标准语义槽位：跨项目、跨布局固定。它回答的是「任何应用都必须回答的几件事」，
 * 而不是「界面上有哪些块」——块在哪里、长什么样由布局声明。
 * 分组口径：全局入口（我是谁、我在哪个范围、怎么找、怎么求助与设置、我的账号、浮层）
 * / 导航（往哪儿走、下一层、全局动作、并行视图）/ 内容（这页是什么、正文、详情、状态）。
 */
export const SHELL_SLOT_IDS = [
  'project-switcher',
  'brand',
  'search',
  'notifications',
  'help',
  'settings',
  'user-menu',
  'overlay',
  'primary-nav',
  'secondary-nav',
  'topbar',
  'tabs',
  'page-header',
  'main',
  'detail-panel',
  'footer',
] as const;
export type ShellSlotId = (typeof SHELL_SLOT_IDS)[number];

export const SHELL_SLOT_DEFINITIONS: readonly ShellSlotDefinition[] = Object.freeze([
  { id: 'project-switcher', group: 'global', label: '项目切换', description: '项目切换入口与当前项目标识（我在哪个范围）', baseline: true, order: 10 },
  { id: 'brand', group: 'global', label: '品牌标识', description: '产品名称、标识与入口', baseline: true, order: 20 },
  { id: 'search', group: 'global', label: '全局搜索', description: '跨模块搜索与命令面板入口（找东西，不先想它在哪个菜单）', baseline: false, order: 30 },
  { id: 'notifications', group: 'global', label: '通知', description: '消息与通知入口（可选增强）', baseline: false, order: 40 },
  { id: 'help', group: 'global', label: '帮助', description: '帮助中心、快捷键与反馈入口（可选增强）', baseline: false, order: 50 },
  { id: 'settings', group: 'global', label: '设置入口', description: '偏好与配置入口；设置页本体走浮层或独立路由（可选增强）', baseline: false, order: 60 },
  { id: 'user-menu', group: 'global', label: '用户菜单', description: '账号入口：头像/身份、设置与退出登录', baseline: true, order: 70 },
  { id: 'overlay', group: 'global', label: '浮层', description: '弹窗、提示、抽屉与设置模态框等顶层浮层容器', baseline: true, order: 80 },
  { id: 'primary-nav', group: 'navigation', label: '主导航', description: '模块与页面导航树（固定语义，不限定视觉位置与形态）', baseline: true, order: 10 },
  { id: 'secondary-nav', group: 'navigation', label: '二级导航', description: '当前模块内的次级导航（子菜单、分组树），不占主导航的位置', baseline: false, order: 20 },
  { id: 'topbar', group: 'navigation', label: '顶栏动作', description: '全局操作区（主题、折叠、工具入口）', baseline: true, order: 30 },
  { id: 'tabs', group: 'navigation', label: '页签', description: '已打开页面标签条与关闭动作（可选增强）', baseline: false, order: 40 },
  { id: 'page-header', group: 'content', label: '页头', description: '页面标题、面包屑与页面级动作区', baseline: true, order: 10 },
  { id: 'main', group: 'content', label: '主内容', description: '当前页面的主内容容器（必填槽位）', baseline: true, order: 20 },
  { id: 'detail-panel', group: 'content', label: '右侧详情', description: '右栏/抽屉式详情面板（可选增强）', baseline: false, order: 30 },
  { id: 'footer', group: 'content', label: '底部状态', description: '状态信息与版本等底栏内容（可选增强）', baseline: false, order: 40 },
]);

const SLOT_BY_ID: Readonly<Record<ShellSlotId, ShellSlotDefinition>> = Object.freeze(
  Object.fromEntries(SHELL_SLOT_DEFINITIONS.map((definition) => [definition.id, definition])) as Record<ShellSlotId, ShellSlotDefinition>,
);

/**
 * 槽位在同一区域内的默认先后次序：跨分组统一，数字小的靠前。
 * 布局只在想故意调次序时才在绑定里写 order；不写就用这一份，平台的观感因此跨形态一致，
 * 不必让每种形态把 16 个数字各抄一遍（抄出来的顺序还会互相矛盾）。
 */
export const SHELL_SLOT_PRECEDENCE: Readonly<Record<ShellSlotId, number>> = Object.freeze({
  'project-switcher': 10,
  brand: 20,
  'primary-nav': 30,
  'secondary-nav': 40,
  topbar: 50,
  search: 60,
  notifications: 70,
  help: 80,
  settings: 90,
  'user-menu': 100,
  tabs: 110,
  'page-header': 120,
  main: 130,
  'detail-panel': 140,
  footer: 150,
  overlay: 160,
});

const isBaselineSlot = (slot: ShellSlotId): boolean => BASELINE_SLOTS.includes(slot);

export const BASELINE_SLOTS: readonly ShellSlotId[] = Object.freeze(SHELL_SLOT_DEFINITIONS.filter((item) => item.baseline).map((item) => item.id));

export const SHELL_FEATURES = [
  'rail-collapse',
  'drawer',
  'tabs',
  'project-switcher',
  'right-overlay',
  'bottom-status',
  'theme-toggle',
  'dock-bar',
  'flush-layout',
  'keyboard-shortcuts',
  'motion-reduce',
  'settings-center',
] as const;
export type ShellFeatureId = (typeof SHELL_FEATURES)[number];
export const BASELINE_FEATURES: readonly ShellFeatureId[] = Object.freeze(['theme-toggle', 'motion-reduce', 'settings-center']);

export const SHELL_CAPABILITY_STATES = ['provided', 'degraded', 'unsupported'] as const;
export type ShellCapabilityState = (typeof SHELL_CAPABILITY_STATES)[number];

export const SHELL_BREAKPOINTS = ['desktop', 'tablet', 'mobile'] as const;
export type ShellBreakpoint = (typeof SHELL_BREAKPOINTS)[number];

export const SHELL_REGION_ROLES = ['side', 'header', 'tabs', 'content', 'footer', 'overlay', 'drawer', 'custom'] as const;
export type ShellRegionRole = (typeof SHELL_REGION_ROLES)[number];

/** 区域角色在框架里的排布语义：所有外壳共用一套读法，展示层不必为每套外壳写特例。
 *  - layer：inline 参与主排列占一格；floating 叠在主排列之上。
 *  - axis：inline 区域的走向；column 独占一列并纵向铺满，row 与同类区域依次堆叠。
 *  - edge：贴哪条边；start 为阅读起点一侧，end 为末端一侧。
 */
export interface ShellRegionRolePlacement {
  layer: 'inline' | 'floating';
  axis?: 'column' | 'row';
  edge: 'start' | 'end';
}

export const SHELL_REGION_ROLE_PLACEMENT: Readonly<Record<ShellRegionRole, ShellRegionRolePlacement>> = Object.freeze({
  side: { layer: 'inline', axis: 'column', edge: 'start' },
  header: { layer: 'inline', axis: 'row', edge: 'start' },
  tabs: { layer: 'inline', axis: 'row', edge: 'start' },
  content: { layer: 'inline', axis: 'row', edge: 'start' },
  footer: { layer: 'inline', axis: 'row', edge: 'start' },
  overlay: { layer: 'floating', edge: 'end' },
  drawer: { layer: 'floating', edge: 'start' },
  custom: { layer: 'inline', axis: 'row', edge: 'start' },
} as Record<ShellRegionRole, ShellRegionRolePlacement>);

/**
 * 区域密度档位：同一块空间能装多少信息，由布局声明，不由槽位决定。
 * 槽位落进 icon 档区域时退成图标形态（导航成图标条、账号成头像），落进 regular 档才出完整控件。
 */
export const SHELL_REGION_DENSITIES = ['regular', 'compact', 'icon'] as const;
export type ShellRegionDensity = (typeof SHELL_REGION_DENSITIES)[number];

/** 区滚动归属：`page` 整页滚（外壳不裁切），`region` 这个区自己滚（外面板撑满视口）。缺省 page。 */
export const SHELL_REGION_SCROLLS = ['page', 'region'] as const;
export type ShellRegionScroll = (typeof SHELL_REGION_SCROLLS)[number];

/** 密度档对应的固定像素宽（regular 不覆盖，沿用声明的轨道宽）。icon 48 与 Material 导航条一致。 */
export const SHELL_REGION_DENSITY_WIDTH_PX: Readonly<Record<ShellRegionDensity, number>> = Object.freeze({
  regular: 0,
  compact: 200,
  icon: 48,
});

export const SHELL_ADAPTER_KINDS = ['native', 'web-component', 'iframe'] as const;
export type ShellAdapterKind = (typeof SHELL_ADAPTER_KINDS)[number];

export interface ShellRegionDefinition {
  id: string;
  label: string;
  role: ShellRegionRole;
  /** 缺省 regular。只描述空间宽窄，不含语义。 */
  density?: ShellRegionDensity;
  /** 缺省 page：整页滚。主内容区通常声明 region，自己滚、别把整页顶栏顶走。 */
  scroll?: ShellRegionScroll;
  /** 整页滚时钉在边上（顶栏 / 页签带 / 底栏）。 */
  sticky?: boolean;
  /** 贴安全区（手机刘海与底部指示条）：padding 取 max(设计值, env(safe-area-inset-*))。 */
  safeArea?: boolean;
  /**
   * 窄档收成更紧的密度档：`at` 表示「这一档及更窄」，比如 tablet 起把侧栏收成图标条。
   * 行业做法即导航栏 compact / icon 档（Material 的 rail、Fluent 的 LeftCompact）。
   */
  collapse?: { at: ShellBreakpoint; density: ShellRegionDensity };
  description?: string;
}

/** 平台外壳在活样例 DOM 上标记槽位的标准属性；一个节点可承载多个语义槽位，用空格分隔。 */
export const SHELL_SLOT_ANCHOR_ATTRIBUTE = 'data-kw-slot' as const;

/** 由语义槽位 id 生成唯一且安全的 DOM 定位选择器，展示层不再手写第二份映射。 */
export function slotAnchorSelector(slotId: string): string {
  return `[${SHELL_SLOT_ANCHOR_ATTRIBUTE}~="${slotId}"]`;
}

/**
 * 槽位呈现形态（受控枚举）：一个槽位落在不同区、不同宽度下能长成什么样，只能从这张表里选。
 *
 * 命名按「位置 + 结构」：位置决定它贴在壳的哪一面，结构决定它长什么样。
 * 篇幅不够时不是各写一套，而是沿 `SHELL_SLOT_COLLAPSE_CHAIN` 往下收拢到更紧的形态。
 */
export const SHELL_SLOT_PRESENTATIONS = {
  'project-switcher': ['project-switcher', 'project-switcher-icon', 'side-switcher', 'project-menu'],
  brand: ['brand-mark'],
  search: ['search-field', 'search-icon'],
  notifications: ['notifications-bell', 'notifications-dot'],
  help: ['help-menu', 'help-icon'],
  settings: ['settings-entry', 'settings-icon'],
  'user-menu': ['account-menu', 'account-avatar', 'account-footer'],
  overlay: ['floating-layer', 'layer-stack'],
  'primary-nav': ['side-panel', 'side-nav-tree', 'side-nav-tree-compact', 'side-rail', 'panel-nav-tree', 'header-nav-inline', 'menubar', 'header-nav-menu', 'bottom-nav-icons', 'content-nav-button', 'drawer-list'],
  'secondary-nav': ['side-subnav', 'panel-subnav', 'drawer-subnav'],
  topbar: ['top-actions', 'action-band'],
  tabs: ['tab-strip', 'tab-dropdown'],
  'page-header': ['page-head', 'page-header', 'page-header-compact'],
  main: ['page-body', 'main-content'],
  'detail-panel': ['detail-inspector', 'side-inspector', 'overlay-inspector'],
  footer: ['status-bar', 'status-bar-compact'],
} as const satisfies Record<ShellSlotId, readonly string[]>;

/**
 * 形态的高度需求：宽度已在收拢链里逐「槽位 @ 区」标定，高度在链里没有出口，
 * 所以这里单独给——「宽够、高不够」是真实场景（48px 顶栏放不下通高导航树），
 * 但它的解不是收窄，而是换承载面（顶栏出浮层、底带出弹层），由 `SHELL_SLOT_OVERFLOW_SURFACE` 接住。
 *
 * 取值是「几行/几个图标」的可读下限：树与轨 3 行（3×40）、页签与横排 1 行 32、状态栏 24。
 * 未登记的一律按 0 处理，表示该形态对高度无要求。
 */
export const SHELL_SLOT_PRESENTATION_MIN_HEIGHT: Readonly<Record<string, number>> = Object.freeze({
  'side-nav-tree': 120,
  'side-nav-tree-compact': 120,
  'side-rail': 120,
  'panel-nav-tree': 120,
  'panel-subnav': 96,
  'side-subnav': 96,
  'drawer-subnav': 96,
  'side-inspector': 160,
  'overlay-inspector': 160,
  'header-nav-inline': 32,
  'header-nav-menu': 32,
  'bottom-nav-icons': 48,
  'content-nav-button': 32,
  'tab-strip': 32,
  'tab-dropdown': 32,
  'search-field': 32,
  'search-icon': 32,
  'page-header': 40,
  'page-header-compact': 32,
  'status-bar': 24,
  'status-bar-compact': 24,
});

/**
 * 槽位在区域内的段位：一个区里挤了多个槽位时，谁贴区首、谁撑主体、谁压区尾。
 *
 * 这是「区域内排布」的标准分段，不是每套形状自己摆：区首是标识类（品牌、项目切换），
 * 区尾是辅助类（设置、帮助、账号、状态），主体段吃掉剩余空间并且是唯一可滚动的段。
 */
export const SHELL_SLOT_SECTIONS = ['leading', 'body', 'trailing'] as const;
export type ShellSlotSection = typeof SHELL_SLOT_SECTIONS[number];

const SECTION_TABLE: Readonly<Record<string, Readonly<Record<ShellSlotSection, readonly string[]>>>> = Object.freeze({
  side: {
    leading: ['brand', 'project-switcher'],
    body: ['primary-nav', 'secondary-nav', 'search', 'tabs', 'page-header', 'main', 'detail-panel'],
    trailing: ['topbar', 'notifications', 'help', 'settings', 'user-menu', 'footer', 'overlay'],
  },
  rail: {
    leading: ['brand'],
    body: ['primary-nav', 'secondary-nav'],
    trailing: ['search', 'notifications', 'settings', 'help', 'user-menu'],
  },
  header: {
    leading: ['brand', 'project-switcher', 'primary-nav'],
    body: ['tabs', 'search', 'page-header'],
    trailing: ['topbar', 'notifications', 'help', 'settings', 'user-menu'],
  },
  tabs: { leading: [], body: ['tabs', 'page-header'], trailing: ['topbar', 'search', 'user-menu'] },
  content: { leading: ['page-header', 'tabs'], body: ['main', 'primary-nav', 'secondary-nav', 'detail-panel'], trailing: ['footer'] },
  footer: { leading: [], body: ['primary-nav', 'tabs', 'footer'], trailing: ['search', 'user-menu'] },
  overlay: { leading: [], body: ['overlay'], trailing: [] },
  drawer: {
    leading: ['brand', 'project-switcher'],
    body: ['primary-nav', 'secondary-nav', 'search', 'tabs'],
    trailing: ['notifications', 'help', 'settings', 'user-menu'],
  },
  custom: { leading: ['brand', 'project-switcher'], body: ['main', 'primary-nav', 'secondary-nav', 'tabs'], trailing: ['notifications', 'help', 'settings', 'user-menu', 'footer'] },
});

/** 某槽位在某角色区域里落在哪一段；不在表里的按主体段处理。 */
export function slotSectionOf(slot: ShellSlotId | string, regionRole: string): ShellSlotSection {
  const table = SECTION_TABLE[regionRole] ?? SECTION_TABLE.custom;
  if (table === undefined) return 'body';
  for (const section of SHELL_SLOT_SECTIONS) {
    if (table[section].includes(slot)) return section;
  }
  return 'body';
}

/** 某槽位合法的呈现形态集合。 */
export function presentationsOf(slot: ShellSlotId): readonly string[] {
  return SHELL_SLOT_PRESENTATIONS[slot];
}

/** 收拢一步：小于 `minWidth` 就换成 `presentation`；链尾是兜底形态，阈值可为 0。 */
export interface ShellSlotCollapseStep {
  readonly presentation: string;
  readonly minWidth: number;
}

/**
 * 收拢链（投影粒度规则，按槽位给出）：宽度不够就往下换形态，而不是各套自己发明一种收法。
 * 阈值取行业取值并与平台实际轨道对齐：Material 导航栏轨道 48px；侧栏最小可读取 208px
 * （Ant Design Pro 侧栏下限，Material drawer 256 之下仍可读的一档）——平台 13 套里侧栏实宽 232px，
 * 阈值若高于 232 就会把「实有 232px」判成放不下、无谓降级。内容项超出容器数
 * （如底栏多于 5 项、顶区多于 3 项）由 `SHELL_SLOT_OVERFLOW_ITEM_LIMIT` 约束。
 */
export const SHELL_SLOT_COLLAPSE_CHAIN: Readonly<Record<string, readonly ShellSlotCollapseStep[]>> = Object.freeze({
  'primary-nav@side': [
    { presentation: 'side-nav-tree', minWidth: 208 },
    { presentation: 'side-nav-tree-compact', minWidth: 168 },
    { presentation: 'side-rail', minWidth: 48 },
  ],
  'primary-nav@panel': [{ presentation: 'panel-nav-tree', minWidth: 0 }],
  'primary-nav@header': [
    { presentation: 'header-nav-inline', minWidth: 360 },
    { presentation: 'header-nav-menu', minWidth: 0 },
  ],
  'primary-nav@footer': [{ presentation: 'bottom-nav-icons', minWidth: 0 }],
  'primary-nav@content': [{ presentation: 'content-nav-button', minWidth: 0 }],
  'primary-nav@rail': [{ presentation: 'side-rail', minWidth: 0 }],
  'secondary-nav@side': [{ presentation: 'side-subnav', minWidth: 0 }],
  'secondary-nav@panel': [{ presentation: 'panel-subnav', minWidth: 0 }],
  'tabs@tabs': [
    { presentation: 'tab-strip', minWidth: 320 },
    { presentation: 'tab-dropdown', minWidth: 0 },
  ],
  'search@header': [
    { presentation: 'search-field', minWidth: 160 },
    { presentation: 'search-icon', minWidth: 0 },
  ],
  'detail-panel@content': [
    { presentation: 'side-inspector', minWidth: 280 },
    { presentation: 'overlay-inspector', minWidth: 0 },
  ],
  'page-header@content': [
    { presentation: 'page-header', minWidth: 420 },
    { presentation: 'page-header-compact', minWidth: 0 },
  ],
  'footer@footer': [
    { presentation: 'status-bar', minWidth: 320 },
    { presentation: 'status-bar-compact', minWidth: 0 },
  ],
});

/** 明面上最多保留几项，其余收进「更多」：底栏 5 项、顶区 3 项是行业通行的可点区域上限。 */
export const SHELL_SLOT_OVERFLOW_ITEM_LIMIT: Readonly<Record<string, number>> = Object.freeze({
  'primary-nav@footer': 5,
  'primary-nav@header': 3,
  'tabs@tabs': 6,
});

/**
 * 收拢后的容器落在哪个浮层形态：由原落区的角色决定，不各写一套。
 * 侧区出抽屉、顶区出浮层、底区出底部弹层——与 `overlay` 槽配合，不额外占用区域。
 */
export const SHELL_SLOT_OVERFLOW_SURFACE: Readonly<Record<string, string>> = Object.freeze({
  side: 'drawer',
  header: 'popover',
  footer: 'sheet',
  rail: 'drawer',
  panel: 'drawer',
});

/** 区能给槽位多少空间。宽高都来自轨道声明（`fixed` 精确、`flex` 按断点基准视口求），不是视口实测。 */
export interface ShellSlotBudget {
  readonly width: number;
  readonly height: number;
}

/**
 * 给定槽位、落区（区 id 优先、区角色兜底）与区预算，返回本档实际采用的呈现形态。
 *
 * 规则是「声明给首选、空间给下界」：声明形态在本区形态族里若仍放得下（宽够、高也够）就保留，
 * 放不下就沿收拢链降到该预算能承载的更紧一档。空间恢复后自动回到声明档，不需要记状态。
 *
 * 预算来自布局声明的轨道，所以同一套布局在服务端就能算定，不依赖浏览器测量；
 * 新增一套布局只要轨道写对，形态自动就对，不需要在收拢链里为它单独加一条。
 */
export function collapsePresentationFor(slot: ShellSlotId, regionKeys: readonly string[], budget: ShellSlotBudget, declared: string): string {
  const chain = regionKeys.map((key) => SHELL_SLOT_COLLAPSE_CHAIN[`${slot}@${key}`]).find((item) => item !== undefined);
  if (chain === undefined || chain.length === 0) return declared;
  const fits = (step: ShellSlotCollapseStep): boolean =>
    budget.width >= step.minWidth && budget.height >= (SHELL_SLOT_PRESENTATION_MIN_HEIGHT[step.presentation] ?? 0);
  const declaredStep = chain.find((step) => step.presentation === declared);
  if (declaredStep !== undefined && fits(declaredStep)) return declared;
  const firstFit = chain.find(fits);
  // 链尾是兜底形态（minWidth 0）：宽放不下时靠它接住，宽够了才可能落到更丰富的档。
  const fallback = chain[chain.length - 1];
  return firstFit?.presentation ?? fallback?.presentation ?? declared;
}

/** 槽位落到某个物理区域时的呈现形态由布局定义；页面与业务模块不感知。 */
export interface ShellSlotPlacement {
  region: string;
  presentation: string;
  order?: number;
  /** 活样例 DOM 里的语义槽位标记值（kebab-case，默认等于槽位 id）；provided 槽位必填。 */
  anchor?: string;
}

export interface ShellSlotBinding {
  default: ShellSlotPlacement;
  desktop?: ShellSlotPlacement;
  tablet?: ShellSlotPlacement;
  mobile?: ShellSlotPlacement;
}

export type ShellDegradationMode = 'inline' | 'replace';

export interface ShellDegradation {
  target: string;
  mode: ShellDegradationMode;
}

export interface ShellSlotCapability {
  state: ShellCapabilityState;
  degradation?: ShellDegradation;
  binding?: ShellSlotBinding;
}

export interface ShellFeatureCapability {
  state: ShellCapabilityState;
  degradation?: ShellDegradation;
}

export interface ShellLayoutDeclaration {
  schema: 'kaiwu.shell-slots/2';
  layout: string;
  version: string;
  title: string;
  description?: string;
  adapter?: ShellAdapterKind;
  regions: readonly ShellRegionDefinition[];
  slots: Readonly<Record<ShellSlotId, ShellSlotCapability>>;
  features: Readonly<Record<ShellFeatureId, ShellFeatureCapability>>;
}

export interface ShellContractValidationResult {
  ok: boolean;
  errors: readonly string[];
}

export interface ShellPageRequirement {
  id: string;
  title?: string;
  requires?: readonly ShellSlotId[];
  requiresFeatures?: readonly string[];
}

export interface ShellProjectProfile {
  id?: string;
  layout: string;
  pages: readonly ShellPageRequirement[];
}

export interface ShellPreflightDiagnostic {
  code: 'unknown-slot' | 'unsupported-slot' | 'unknown-feature' | 'unsupported-feature' | 'invalid-profile';
  pageId?: string;
  item: string;
  message: string;
}

export interface ShellPreflightWarning {
  code: 'degraded-slot' | 'degraded-feature' | 'degradable-slot' | 'degradable-feature';
  pageId?: string;
  item: string;
  /** 显式降级时是落到哪个槽位/能力；无对应位置（可选增强整块缺位）时为 null。 */
  target: string | null;
  message: string;
}

export interface ShellPreflightResult {
  ok: boolean;
  layout: string;
  diagnostics: readonly ShellPreflightDiagnostic[];
  warnings: readonly ShellPreflightWarning[];
}

export interface ResolvedShellSlot {
  slot: ShellSlotId;
  state: ShellCapabilityState;
  /** 最终提供实际承载的槽位；unsupported 或断链时为 null。 */
  resolvedSlot: ShellSlotId | null;
  /** 解析链，含初始槽位；显式降级时长度大于 1。 */
  chain: readonly ShellSlotId[];
}

const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function isSlotId(value: unknown): value is ShellSlotId {
  return typeof value === 'string' && (SHELL_SLOT_IDS as readonly string[]).includes(value);
}

function isFeatureId(value: unknown): value is ShellFeatureId {
  return typeof value === 'string' && (SHELL_FEATURES as readonly string[]).includes(value);
}

export function shellSlotDefinition(slot: ShellSlotId): ShellSlotDefinition {
  return SLOT_BY_ID[slot];
}

function validateDegradation(value: unknown, at: string, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push(`${at} 必须是对象`);
    return;
  }
  for (const key of Object.keys(value)) {
    if (key !== 'target' && key !== 'mode') errors.push(`${at}.${key} 不是允许的字段`);
  }
  if (typeof value.target !== 'string' || !SLUG.test(value.target)) errors.push(`${at}.target 必须是 kebab-case 标识`);
  if (value.mode !== 'inline' && value.mode !== 'replace') errors.push(`${at}.mode 必须是 inline 或 replace`);
}

function validatePlacement(value: unknown, at: string, regionIds: ReadonlySet<string>, errors: string[], slotId?: ShellSlotId): void {
  if (!isRecord(value)) {
    errors.push(`${at} 必须是对象`);
    return;
  }
  for (const key of Object.keys(value)) {
    if (key !== 'region' && key !== 'presentation' && key !== 'order' && key !== 'anchor') errors.push(`${at}.${key} 不是允许的字段`);
  }
  if (typeof value.region !== 'string' || !regionIds.has(value.region)) errors.push(`${at}.region 必须是已声明的物理区域`);
  if (typeof value.presentation !== 'string' || !SLUG.test(value.presentation)) {
    errors.push(`${at}.presentation 必须是 kebab-case 标识`);
  } else if (slotId !== undefined && !presentationsOf(slotId).includes(value.presentation)) {
    // 呈现形态是受控枚举：只能从该槽位的合法形态里选，避免每个形状自己发明一种收法。
    errors.push(`${at}.presentation=${value.presentation} 不是槽位 ${slotId} 的合法形态（可选 ${presentationsOf(slotId).join('/')}）`);
  }
  if (value.order !== undefined && !isPositiveInteger(value.order)) errors.push(`${at}.order 必须是正整数`);
  if (value.anchor !== undefined && (typeof value.anchor !== 'string' || !SLUG.test(value.anchor))) errors.push(`${at}.anchor 必须是 kebab-case 标识`);
}

function validateBinding(value: unknown, at: string, regionIds: ReadonlySet<string>, errors: string[], slotId?: ShellSlotId): void {
  if (!isRecord(value)) {
    errors.push(`${at} 必须是对象`);
    return;
  }
  for (const key of Object.keys(value)) {
    if (key !== 'default' && !(SHELL_BREAKPOINTS as readonly string[]).includes(key)) errors.push(`${at}.${key} 不是允许的断点字段`);
  }
  if (value.default === undefined) errors.push(`${at}.default 必填`);
  else validatePlacement(value.default, `${at}.default`, regionIds, errors, slotId);
  for (const breakpoint of SHELL_BREAKPOINTS) {
    if (value[breakpoint] !== undefined) validatePlacement(value[breakpoint], `${at}.${breakpoint}`, regionIds, errors, slotId);
  }
}

function validateCapabilityShape(value: unknown, at: string, errors: string[]): value is ShellSlotCapability {
  if (!isRecord(value)) {
    errors.push(`${at} 必须是对象`);
    return false;
  }
  for (const key of Object.keys(value)) {
    if (key !== 'state' && key !== 'degradation' && key !== 'binding') errors.push(`${at}.${key} 不是允许的字段`);
  }
  if (typeof value.state !== 'string' || !(SHELL_CAPABILITY_STATES as readonly string[]).includes(value.state)) {
    errors.push(`${at}.state 必须是 provided/degraded/unsupported`);
    return false;
  }
  return true;
}

export function validateShellLayout(value: unknown): ShellContractValidationResult {
  const errors: string[] = [];
  if (!isRecord(value)) return { ok: false, errors: ['layout 声明必须是对象'] };
  if (value.schema !== SHELL_SLOTS_SCHEMA_ID) errors.push(`schema 必须是 ${SHELL_SLOTS_SCHEMA_ID}`);
  if (typeof value.layout !== 'string' || !SLUG.test(value.layout)) errors.push('layout 必须是 kebab-case 标识');
  if (typeof value.version !== 'string' || !SEMVER.test(value.version)) errors.push('version 必须是 SemVer');
  if (typeof value.title !== 'string' || !value.title.trim()) errors.push('title 不能为空');
  if (value.description !== undefined && typeof value.description !== 'string') errors.push('description 必须是字符串');
  if (value.adapter !== undefined && (typeof value.adapter !== 'string' || !(SHELL_ADAPTER_KINDS as readonly string[]).includes(value.adapter))) {
    errors.push('adapter 必须是 native/web-component/iframe');
  }

  const regionIds = new Set<string>();
  if (!Array.isArray(value.regions) || value.regions.length === 0) {
    errors.push('regions 必须是非空数组');
  } else {
    value.regions.forEach((region: unknown, index: number) => {
      const at = `regions[${index}]`;
      if (!isRecord(region)) { errors.push(`${at} 必须是对象`); return; }
      for (const key of Object.keys(region)) {
        if (key !== 'id' && key !== 'label' && key !== 'role' && key !== 'density' && key !== 'scroll'
          && key !== 'sticky' && key !== 'safeArea' && key !== 'collapse' && key !== 'description') {
          errors.push(`${at}.${key} 不是允许的字段`);
        }
      }
      if (typeof region.id !== 'string' || !SLUG.test(region.id)) errors.push(`${at}.id 必须是 kebab-case 标识`);
      else if (regionIds.has(region.id)) errors.push(`${at}.id 重复：${region.id}`);
      else regionIds.add(region.id);
      if (typeof region.label !== 'string' || !region.label.trim()) errors.push(`${at}.label 不能为空`);
      if (typeof region.role !== 'string' || !(SHELL_REGION_ROLES as readonly string[]).includes(region.role)) {
        errors.push(`${at}.role 必须是 ${SHELL_REGION_ROLES.join('/')}`);
      }
      if (region.density !== undefined
        && (typeof region.density !== 'string' || !(SHELL_REGION_DENSITIES as readonly string[]).includes(region.density))) {
        errors.push(`${at}.density 必须是 ${SHELL_REGION_DENSITIES.join('/')}`);
      }
      if (region.scroll !== undefined && !(SHELL_REGION_SCROLLS as readonly string[]).includes(region.scroll as string)) {
        errors.push(`${at}.scroll 必须是 ${SHELL_REGION_SCROLLS.join('/')}`);
      }
      if (region.sticky !== undefined && typeof region.sticky !== 'boolean') errors.push(`${at}.sticky 必须是布尔`);
      if (region.safeArea !== undefined && typeof region.safeArea !== 'boolean') errors.push(`${at}.safeArea 必须是布尔`);
      const collapse = region.collapse;
      if (collapse !== undefined) {
        if (!isRecord(collapse)) errors.push(`${at}.collapse 必须是对象`);
        else {
          if (!(SHELL_BREAKPOINTS as readonly string[]).includes(collapse.at as string)) {
            errors.push(`${at}.collapse.at 必须是 ${SHELL_BREAKPOINTS.join('/')}`);
          }
          if (!(SHELL_REGION_DENSITIES as readonly string[]).includes(collapse.density as string)) {
            errors.push(`${at}.collapse.density 必须是 ${SHELL_REGION_DENSITIES.join('/')}`);
          }
        }
      }
      if (region.description !== undefined && typeof region.description !== 'string') errors.push(`${at}.description 必须是字符串`);
    });
  }

  const slots = isRecord(value.slots) ? value.slots : undefined;
  if (!slots) errors.push(`slots 必须是对象并覆盖 ${SHELL_SLOT_IDS.length} 个标准槽位`);
  if (slots) {
    for (const key of Object.keys(slots)) {
      if (!isSlotId(key)) errors.push(`slots 含未知槽位：${key}`);
    }
  }
  for (const slotId of SHELL_SLOT_IDS) {
    const raw = slots?.[slotId];
    if (raw === undefined) {
      errors.push(`slots 缺少标准槽位：${slotId}`);
      continue;
    }
    const at = `slots.${slotId}`;
    if (!validateCapabilityShape(raw, at, errors)) continue;
    if (raw.state === 'provided') {
      if (raw.degradation !== undefined) errors.push(`${at} state=provided 不得声明 degradation`);
      if (raw.binding === undefined) errors.push(`${at} state=provided 必须声明 binding`);
      else {
        validateBinding(raw.binding, `${at}.binding`, regionIds, errors, slotId);
        const defaultPlacement = isRecord(raw.binding) ? raw.binding.default : undefined;
        if (isRecord(defaultPlacement) && (typeof defaultPlacement.anchor !== 'string' || !SLUG.test(defaultPlacement.anchor))) {
          errors.push(`${at} state=provided 的 binding.default.anchor 必填（活样例 DOM 的 data-kw-slot 标记）`);
        }
      }
    } else if (raw.state === 'degraded') {
      if (raw.degradation === undefined) errors.push(`${at} state=degraded 必须声明 degradation`);
      else validateDegradation(raw.degradation, `${at}.degradation`, errors);
      if (raw.binding !== undefined) errors.push(`${at} state=degraded 不得自行声明 binding，应复用降级目标槽位的绑定`);
    } else {
      if (raw.degradation !== undefined) errors.push(`${at} state=unsupported 不得声明 degradation`);
      if (raw.binding !== undefined) errors.push(`${at} state=unsupported 不得声明 binding`);
    }
  }

  const features = isRecord(value.features) ? value.features : undefined;
  if (!features) errors.push('features 必须是对象并覆盖固定壳能力目录');
  if (features) {
    for (const key of Object.keys(features)) {
      if (!isFeatureId(key)) errors.push(`features 含未知能力：${key}`);
    }
  }
  for (const featureId of SHELL_FEATURES) {
    const raw = features?.[featureId];
    if (raw === undefined) {
      errors.push(`features 缺少固定壳能力：${featureId}`);
      continue;
    }
    const at = `features.${featureId}`;
    if (!isRecord(raw)) { errors.push(`${at} 必须是对象`); continue; }
    for (const key of Object.keys(raw)) {
      if (key !== 'state' && key !== 'degradation') errors.push(`${at}.${key} 不是允许的字段`);
    }
    if (typeof raw.state !== 'string' || !(SHELL_CAPABILITY_STATES as readonly string[]).includes(raw.state)) {
      errors.push(`${at}.state 必须是 provided/degraded/unsupported`);
      continue;
    }
    if (raw.state === 'degraded') {
      if (raw.degradation === undefined) errors.push(`${at} state=degraded 必须声明 degradation`);
      else validateDegradation(raw.degradation, `${at}.degradation`, errors);
    } else if (raw.degradation !== undefined) {
      errors.push(`${at} state=${raw.state} 不得声明 degradation`);
    }
  }

  if (errors.length === 0) {
    const layout = value as unknown as ShellLayoutDeclaration;
    for (const slotId of SHELL_SLOT_IDS) {
      const resolved = resolveShellSlotIn(layout, slotId);
      const baseline = shellSlotDefinition(slotId).baseline;
      if (resolved.resolvedSlot === null && (baseline || resolved.state === 'degraded')) {
        const requirement = baseline ? '平台底线槽位' : '降级槽位';
        errors.push(`slots.${slotId} ${requirement}未解析到 provided 目标（state=${resolved.state}）`);
      }
    }
    for (const featureId of SHELL_FEATURES) {
      const resolved = resolveShellFeature(layout, featureId);
      const baseline = BASELINE_FEATURES.includes(featureId);
      if (resolved.resolvedBy === null && (baseline || resolved.state === 'degraded')) {
        const requirement = baseline ? '平台底线能力' : '降级壳能力';
        errors.push(`features.${featureId} ${requirement}未解析到 provided 目标`);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

function resolveShellSlotIn(layout: ShellLayoutDeclaration, slot: ShellSlotId): ResolvedShellSlot {
  const chain: ShellSlotId[] = [slot];
  const seen = new Set<ShellSlotId>([slot]);
  let current: ShellSlotId = slot;
  for (;;) {
    const capability = layout.slots[current];
    if (!capability || capability.state === 'unsupported') {
      return { slot, state: capability?.state ?? 'unsupported', resolvedSlot: null, chain };
    }
    if (capability.state === 'provided') return { slot, state: 'provided', resolvedSlot: current, chain };
    const target = capability.degradation?.target;
    if (!isSlotId(target) || seen.has(target)) {
      return { slot, state: 'degraded', resolvedSlot: null, chain };
    }
    seen.add(target);
    chain.push(target);
    current = target;
  }
}

/** 显式降级解析：返回最终提供实际承载的槽位；循环、断链或 unsupported 时 resolvedSlot 为 null。 */
export function resolveShellSlot(layout: ShellLayoutDeclaration, slot: ShellSlotId): ResolvedShellSlot {
  return resolveShellSlotIn(layout, slot);
}

/** 取某断点下槽位的生效位置：先解析降级链，再按断点覆盖回退 default。 */
export function placementFor(layout: ShellLayoutDeclaration, slot: ShellSlotId, breakpoint: ShellBreakpoint = 'desktop'): ShellSlotPlacement | null {
  const resolved = resolveShellSlotIn(layout, slot);
  if (resolved.resolvedSlot === null) return null;
  const binding = layout.slots[resolved.resolvedSlot]?.binding;
  if (!binding) return null;
  const placement = binding[breakpoint] ?? binding.default;
  return { ...placement, order: placement.order ?? SHELL_SLOT_PRECEDENCE[resolved.resolvedSlot] };
}

export interface ShellRegionSlotEntry {
  slot: ShellSlotId;
  resolvedSlot: ShellSlotId;
  region: string;
  presentation: string;
  order: number;
}

/** 物理区域在某断点下实际承接的槽位清单（按 order / 词典顺序排序），供布局适配器装配。 */
export function slotsInRegion(layout: ShellLayoutDeclaration, regionId: string, breakpoint: ShellBreakpoint = 'desktop'): ShellRegionSlotEntry[] {
  const entries: Array<ShellRegionSlotEntry & { rank: number }> = [];
  SHELL_SLOT_DEFINITIONS.forEach((definition, index) => {
    const resolved = resolveShellSlotIn(layout, definition.id);
    // 显式降级槽位复用目标槽位的绑定，不重复占一个渲染位。
    if (resolved.resolvedSlot !== definition.id) return;
    const placement = placementFor(layout, definition.id, breakpoint);
    if (!placement || placement.region !== regionId) return;
    entries.push({
      slot: definition.id,
      resolvedSlot: resolved.resolvedSlot,
      region: placement.region,
      presentation: placement.presentation,
      order: placement.order ?? SHELL_SLOT_PRECEDENCE[definition.id],
      rank: index,
    });
  });
  entries.sort((a, b) => (a.order - b.order) || (a.rank - b.rank));
  return entries.map(({ rank: _rank, ...entry }) => entry);
}

export interface ResolvedShellFeature {
  feature: ShellFeatureId;
  state: ShellCapabilityState;
  resolvedBy: string | null;
  targetKind: 'feature' | 'slot' | null;
  chain: readonly string[];
}

function resolveShellFeature(layout: ShellLayoutDeclaration, featureId: ShellFeatureId): ResolvedShellFeature {
  const chain: string[] = [featureId];
  const seen = new Set<string>([featureId]);
  let current: string = featureId;
  for (;;) {
    const capability = layout.features[current as ShellFeatureId];
    if (!capability) {
      if (isSlotId(current)) {
        const resolvedSlot = resolveShellSlotIn(layout, current);
        if (resolvedSlot.resolvedSlot !== null) {
          return { feature: featureId, state: 'degraded', resolvedBy: resolvedSlot.resolvedSlot, targetKind: 'slot', chain };
        }
      }
      return { feature: featureId, state: 'unsupported', resolvedBy: null, targetKind: null, chain };
    }
    if (capability.state === 'unsupported') {
      return { feature: featureId, state: 'unsupported', resolvedBy: null, targetKind: null, chain };
    }
    if (capability.state === 'provided') {
      return { feature: featureId, state: chain.length > 1 ? 'degraded' : 'provided', resolvedBy: current, targetKind: 'feature', chain };
    }
    const target = capability.degradation?.target;
    if (typeof target !== 'string' || !SLUG.test(target) || seen.has(target)) {
      return { feature: featureId, state: 'degraded', resolvedBy: null, targetKind: null, chain };
    }
    if (!isFeatureId(target) && !isSlotId(target)) {
      return { feature: featureId, state: 'degraded', resolvedBy: null, targetKind: null, chain };
    }
    seen.add(target);
    chain.push(target);
    current = target;
  }
}

/** 切壳/切布局预检：页面所需槽位与壳能力必须解析到 provided 目标；不满足明确阻断，降级给出显式提示。 */
export function preflightShellSwitch(target: ShellLayoutDeclaration, profile: ShellProjectProfile): ShellPreflightResult {
  const diagnostics: ShellPreflightDiagnostic[] = [];
  const warnings: ShellPreflightWarning[] = [];
  const layoutCheck = validateShellLayout(target);
  if (!layoutCheck.ok) {
    diagnostics.push({ code: 'invalid-profile', item: target.layout, message: `目标布局声明无效：${layoutCheck.errors.join('；')}` });
    return { ok: false, layout: target.layout, diagnostics, warnings };
  }
  if (!Array.isArray(profile.pages) || profile.pages.length === 0) {
    diagnostics.push({ code: 'invalid-profile', item: profile.id ?? '', message: '项目 Profile 至少需要一个页面需求' });
    return { ok: false, layout: target.layout, diagnostics, warnings };
  }
  const seenPages = new Set<string>();
  for (const page of profile.pages) {
    if (!page || typeof page.id !== 'string' || !page.id.trim()) {
      diagnostics.push({ code: 'invalid-profile', pageId: String(page?.id ?? ''), item: 'pages', message: '页面需求缺少 id' });
      continue;
    }
    if (seenPages.has(page.id)) {
      diagnostics.push({ code: 'invalid-profile', pageId: page.id, item: page.id, message: `页面需求 id 重复：${page.id}` });
      continue;
    }
    seenPages.add(page.id);
    for (const slot of page.requires ?? []) {
      if (!isSlotId(slot)) {
        diagnostics.push({ code: 'unknown-slot', pageId: page.id, item: String(slot), message: `页面 ${page.id} 需要未知槽位：${String(slot)}` });
        continue;
      }
      const resolved = resolveShellSlotIn(target, slot);
      if (resolved.resolvedSlot === null) {
        // 底线槽位缺位是硬错误；可选增强槽位（详情面板、底栏等）缺位由页面自身降级表现承接，只提示。
        if (isBaselineSlot(slot)) diagnostics.push({ code: 'unsupported-slot', pageId: page.id, item: slot, message: `页面 ${page.id} 需要的槽位 ${slot} 在布局 ${target.layout} 中不可用` });
        else warnings.push({ code: 'degradable-slot', pageId: page.id, item: slot, target: null, message: `布局 ${target.layout} 未提供可选槽位 ${slot}，由页面降级表现承接` });
      } else if (resolved.chain.length > 1) {
        warnings.push({ code: 'degraded-slot', pageId: page.id, item: slot, target: resolved.resolvedSlot, message: `页面 ${page.id} 的槽位 ${slot} 显式降级为 ${resolved.resolvedSlot}` });
      }
    }
    for (const feature of page.requiresFeatures ?? []) {
      if (!isFeatureId(feature)) {
        diagnostics.push({ code: 'unknown-feature', pageId: page.id, item: String(feature), message: `页面 ${page.id} 需要未知壳能力：${String(feature)}` });
        continue;
      }
      const resolved = resolveShellFeature(target, feature);
      if (resolved.resolvedBy === null) {
        if (BASELINE_FEATURES.includes(feature)) diagnostics.push({ code: 'unsupported-feature', pageId: page.id, item: feature, message: `页面 ${page.id} 需要的壳能力 ${feature} 在布局 ${target.layout} 中不可用` });
        else warnings.push({ code: 'degradable-feature', pageId: page.id, item: feature, target: null, message: `布局 ${target.layout} 未提供可选壳能力 ${feature}，按缺省表现渲染` });
      } else if (resolved.chain.length > 1) {
        warnings.push({ code: 'degraded-feature', pageId: page.id, item: feature, target: resolved.resolvedBy, message: `页面 ${page.id} 的壳能力 ${feature} 显式降级为 ${resolved.resolvedBy}` });
      }
    }
  }
  return { ok: diagnostics.length === 0, layout: target.layout, diagnostics, warnings };
}