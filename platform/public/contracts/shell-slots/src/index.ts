/**
 * 标准语义槽位契约（kaiwu.shell-slots/2）的纯字典、布局声明校验、区域绑定解析与切壳预检。
 * 语义槽位跨项目/布局固定；物理区域与呈现形态由布局声明，绑定进区域，不进入槽位名称。
 */
export const SHELL_SLOTS_SCHEMA_ID = 'kaiwu.shell-slots/3' as const;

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

/**
 * 外壳唯一回答的东西：这一套骨架有哪几个常驻容器，各自是什么角色、怎么滚。
 *
 * 尺寸不在这里：一个区多宽多高由布局算法给出（`layouts/<id>.json` 的轨道），
 * 密度也不在这里：密度是宽度的派生事实（`regionDensityOf`），写死了就会和轨道宽度互相矛盾。
 * 所以同一套外壳可以挂多套算法——改宽度只改算法的一个参数，外壳一个字都不用动。
 */
export interface ShellRegionDefinition {
  id: string;
  label: string;
  role: ShellRegionRole;
  /** 缺省 page：整页滚。主内容区通常声明 region，自己滚、别把整页顶栏顶走。 */
  scroll?: ShellRegionScroll;
  /** 整页滚时钉在边上（顶栏 / 页签带 / 底栏）。 */
  sticky?: boolean;
  /** 贴安全区（手机刘海与底部指示条）：padding 取 max(设计值, env(safe-area-inset-*))。 */
  safeArea?: boolean;
  description?: string;
}

/** 平台外壳在活样例 DOM 上标记槽位的标准属性；一个节点可承载多个语义槽位，用空格分隔。 */
export const SHELL_SLOT_ANCHOR_ATTRIBUTE = 'data-kw-slot' as const;

/** 由语义槽位 id 生成唯一且安全的 DOM 定位选择器，展示层不再手写第二份映射。 */
export function slotAnchorSelector(slotId: string): string {
  return `[${SHELL_SLOT_ANCHOR_ATTRIBUTE}~="${slotId}"]`;
}

/**
 * 槽位呈现形态（受控枚举）：一个槽位能长成什么样，只能从这张表里选。
 *
 * 形态只描述「长什么样」，不带区名——同一棵导航树落在侧栏、面板、抽屉里是同一个形态，
 * 不因为换个区就改叫另一个名字。每个形态自己声明四件事：适配哪些区角色、往哪个方向铺、
 * 最少要多宽多高、放不下时怎么退。
 *
 * 分工是死的：外壳只回答「槽位落在哪个区」；区有多宽多高由布局算法算出；形态由这三者自动定。
 * 任何人都不在声明里写形态名，所以新增一套外壳或一套布局算法，这里的规则一条都不用加。
 */
export const SHELL_PRESENTATION_AXES = ['column', 'row', 'both'] as const;
export type ShellPresentationAxis = (typeof SHELL_PRESENTATION_AXES)[number];

/** 放不下时的退法，封闭三值：就地展开 / 收成一个入口走承载位 / 让位。 */
export const SHELL_SLOT_MOUNT_MODES = ['inline', 'trigger', 'yield'] as const;
export type ShellSlotMountMode = (typeof SHELL_SLOT_MOUNT_MODES)[number];

/** 承载位：不占常驻面积、按需浮现，因此不算容器，也不参与外壳的容器计数。 */
export const SHELL_SURFACES = ['drawer', 'popover', 'sheet', 'dialog'] as const;
export type ShellSurface = (typeof SHELL_SURFACES)[number];

export interface ShellPresentationDefinition {
  readonly id: string;
  readonly label: string;
  /** 这个形态适配哪些区角色。区角色是封闭枚举，加外壳不增规则。 */
  readonly roles: readonly ShellRegionRole[];
  /** 往哪个方向铺：column 竖条、row 横条、both 两向都行。 */
  readonly axis: ShellPresentationAxis;
  readonly minWidth: number;
  readonly minHeight: number;
  readonly mount: ShellSlotMountMode;
  /** mount 为 trigger 时需要的承载位。 */
  readonly surface?: ShellSurface;
  /** 明面上最多保留几项，其余收进承载位：底栏 5 项、顶区 3 项是行业可点区域上限。 */
  readonly overflowItemLimit?: number;
}

function presentation(
  id: string,
  label: string,
  roles: readonly ShellRegionRole[],
  axis: ShellPresentationAxis,
  minWidth: number,
  minHeight: number,
  mount: ShellSlotMountMode = 'inline',
  surface?: ShellSurface,
  overflowItemLimit?: number,
): ShellPresentationDefinition {
  return Object.freeze({
    id,
    label,
    roles: Object.freeze([...roles]),
    axis,
    minWidth,
    minHeight,
    mount,
    ...(surface === undefined ? {} : { surface }),
    ...(overflowItemLimit === undefined ? {} : { overflowItemLimit }),
  });
}

/**
 * 每个槽位的形态清单，按「从丰富到紧」排列。
 *
 * 清单顺序本身就是优先级：定形态时取第一个同时满足「区角色适配 + 方向匹配 + 宽高够用」的，
 * 所以不需要另维护一张优先级表。宽度下限取行业值并与平台实际轨道对齐——侧栏最小可读取 168px、
 * 图标轨 48px 与 Material 导航条一致、横排导航 360px。
 *
 * 三十个形态覆盖十六个槽位，全部与区名无关。原 46 个名字里，18 个从未被任何外壳声明或任何收拢
 * 规则到达过、16 个把区名前缀焊进了 id、多组同义并存，都在这次收敛里删掉或合一。
 */
export const SHELL_SLOT_PRESENTATIONS: Readonly<Record<ShellSlotId, readonly ShellPresentationDefinition[]>> = Object.freeze({
  'project-switcher': Object.freeze([
    presentation('switcher', '项目切换', ['side', 'header', 'content', 'custom'], 'both', 0, 32),
    presentation('switcher-icon', '项目切换图标', ['header', 'side', 'footer', 'custom'], 'both', 0, 24, 'trigger', 'popover'),
  ]),
  brand: Object.freeze([
    presentation('brand-mark', '品牌标识', ['side', 'header', 'content', 'custom'], 'both', 0, 24),
  ]),
  search: Object.freeze([
    presentation('search-field', '搜索框', ['header', 'content', 'custom'], 'row', 160, 32),
    presentation('search-icon', '搜索图标', ['header', 'content', 'footer', 'custom'], 'row', 0, 32, 'trigger', 'popover'),
  ]),
  notifications: Object.freeze([
    presentation('notifications-bell', '通知铃', ['header', 'content', 'footer', 'custom'], 'row', 0, 32),
    presentation('notifications-dot', '通知红点', ['header', 'content', 'footer', 'custom'], 'row', 0, 24, 'trigger', 'popover'),
  ]),
  help: Object.freeze([
    presentation('help-menu', '帮助菜单', ['header', 'content', 'footer', 'custom'], 'row', 0, 32),
    presentation('help-icon', '帮助图标', ['header', 'content', 'footer', 'custom'], 'row', 0, 24, 'trigger', 'popover'),
  ]),
  settings: Object.freeze([
    presentation('settings-entry', '设置入口', ['header', 'content', 'footer', 'custom'], 'row', 0, 32),
    presentation('settings-icon', '设置图标', ['header', 'content', 'footer', 'custom'], 'row', 0, 24, 'trigger', 'popover'),
  ]),
  'user-menu': Object.freeze([
    presentation('account-menu', '账号菜单', ['side', 'header', 'content', 'custom'], 'both', 0, 32),
    // 底栏就地展开成一行账号（头像 + 名字），比收成一个头像入口更省一次点击，所以排在头像之前。
    presentation('account-row', '账号行', ['footer'], 'row', 0, 40),
    presentation('account-avatar', '账号头像', ['header', 'side', 'footer', 'custom'], 'both', 0, 28, 'trigger', 'popover'),
  ]),
  overlay: Object.freeze([
    presentation('floating-layer', '浮层', ['overlay'], 'both', 0, 0),
  ]),
  'primary-nav': Object.freeze([
    presentation('nav-bar', '横排导航', ['header'], 'row', 360, 32, 'inline', undefined, 3),
    presentation('nav-tree', '导航树', ['side', 'content'], 'column', 168, 120),
    presentation('nav-rail', '图标导航轨', ['side'], 'column', 48, 120),
    presentation('nav-bar-icons', '底栏图标导航', ['footer'], 'row', 0, 48, 'inline', undefined, 5),
    presentation('nav-entry', '导航入口按钮', ['header', 'content', 'footer', 'side'], 'both', 0, 32, 'trigger', 'popover'),
  ]),
  'secondary-nav': Object.freeze([
    presentation('subnav-list', '二级导航列表', ['side', 'content'], 'column', 0, 96),
  ]),
  topbar: Object.freeze([
    presentation('action-bar', '动作条', ['header', 'content', 'custom'], 'row', 0, 32),
  ]),
  tabs: Object.freeze([
    presentation('tab-strip', '页签条', ['tabs', 'header', 'content'], 'row', 320, 32, 'inline', undefined, 6),
    presentation('tab-trigger', '页签入口', ['tabs', 'header', 'content'], 'row', 0, 32, 'trigger', 'popover'),
  ]),
  'page-header': Object.freeze([
    presentation('page-head', '页头', ['content'], 'both', 420, 40),
    presentation('page-head-compact', '紧凑页头', ['content'], 'both', 0, 32),
  ]),
  main: Object.freeze([
    presentation('page-body', '页面主体', ['content', 'custom'], 'both', 0, 0),
  ]),
  'detail-panel': Object.freeze([
    presentation('inspector', '详情检查器', ['content', 'side'], 'column', 280, 160),
    presentation('inspector-drawer', '抽屉检查器', ['content', 'side', 'drawer'], 'both', 0, 0, 'trigger', 'drawer'),
  ]),
  footer: Object.freeze([
    presentation('status-bar', '状态栏', ['footer'], 'row', 320, 24),
    presentation('status-bar-compact', '紧凑状态栏', ['footer'], 'row', 0, 24),
  ]),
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
export function presentationsOf(slot: ShellSlotId): readonly ShellPresentationDefinition[] {
  return SHELL_SLOT_PRESENTATIONS[slot];
}

/** 区能分给槽位的空间。宽高都来自布局算法的轨道求解，不读浏览器实测。 */
export interface ShellSlotBudget {
  readonly width: number;
  readonly height: number;
}

/** 定形态的结果：形态 id、按哪种方式挂载、以及 trigger 时用哪个承载位。 */
export interface ShellSlotResolution {
  readonly presentation: string;
  readonly mount: ShellSlotMountMode;
  readonly surface?: ShellSurface;
}

function fitsAxis(axis: ShellPresentationAxis, regionAxis: ShellPresentationAxis | undefined): boolean {
  // 浮层/抽屉这类不参与主排列的区不限制方向；custom 视为两向都行。
  if (regionAxis === undefined) return true;
  return axis === 'both' || regionAxis === 'both' || axis === regionAxis;
}

function fits(def: ShellPresentationDefinition, budget: ShellSlotBudget): boolean {
  return budget.width >= def.minWidth && budget.height >= def.minHeight;
}

function resolutionOf(def: ShellPresentationDefinition): ShellSlotResolution {
  return Object.freeze({
    presentation: def.id,
    mount: def.mount,
    ...(def.surface === undefined ? {} : { surface: def.surface }),
  });
}

/**
 * 给定槽位、区角色、区方向与区预算，定出这一档实际用的形态。
 *
 * 四步，顺序不能换：区角色适配 → 方向匹配 → 宽高够用 → 取清单里第一个（最丰富）。
 * 三个过滤都过完还没剩下可用的，就取该槽位需求最小的形态并强制走承载位——槽位绝不允许无声消失。
 * 外壳把槽位放进它没有任何适配形态的区时直接抛错，不让装配悄悄产出一个错的界面。
 *
 * 判定只用声明与轨道，不读浏览器，所以同一套外壳 + 同一套算法在服务端就能算定；
 * 新增外壳、新增算法、调算法参数，这里一行都不用改。
 */
export function presentationFor(
  slot: ShellSlotId,
  regionRole: ShellRegionRole,
  regionAxis: ShellPresentationAxis | undefined,
  budget: ShellSlotBudget,
): ShellSlotResolution {
  const definitions = SHELL_SLOT_PRESENTATIONS[slot] ?? [];
  const candidates = definitions.filter((def) => def.roles.includes(regionRole) && fitsAxis(def.axis, regionAxis));
  if (candidates.length === 0) {
    throw new Error(`槽位 ${slot} 在「${regionRole}」角色区没有任何适配形态：外壳把它放进了一个它进不去的区`);
  }
  const fit = candidates.find((def) => fits(def, budget));
  if (fit !== undefined) return resolutionOf(fit);
  // 都放不下：取需求最小的形态并强制走承载位，宁可收进浮层也不让它掉出界面。
  const smallest = [...candidates].sort((left, right) => (left.minWidth + left.minHeight) - (right.minWidth + right.minHeight))[0] as ShellPresentationDefinition;
  if (smallest.mount === 'trigger') return resolutionOf(smallest);
  return Object.freeze({ presentation: smallest.id, mount: 'trigger', surface: 'popover' });
}

/**
 * 区密度是宽度的派生事实，不是手写声明：窄到 80 以下只能是图标档，240 以下紧凑档，其余常规档。
 * 以前每条区声明都要照抄一个 density 字段，写错了就和轨道宽度互相矛盾；现在只认宽度。
 */
export function regionDensityOf(widthPx: number): ShellRegionDensity {
  // 阈值取行业里真实存在的三档宽度，不是随手划的线：
  // 图标轨 56～80（Ant Design 64、VS Code 48、Material rail 80），
  // 紧凑侧栏 96～200（次级导航、筛选器），232 往上是最常见的标准侧栏（MUI Drawer 240、Ant 200～240），按 regular 排。
  if (widthPx < 96) return 'icon';
  if (widthPx < 200) return 'compact';
  return 'regular';
}

/**
 * 外壳只回答「这个槽位落在哪个区」。形态不在这里写——它由区角色、区方向、区宽高三者算出来，
 * 所以同一份槽位落区配上不同的布局算法，会自动得到不同的形态，不需要各写一份。
 */
export interface ShellSlotPlacement {
  region: string;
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

/**
 * 一套外壳的全部声明：有哪些常驻容器、每个槽位落在哪个容器、窄档用哪个承载位。
 *
 * 这里不含任何尺寸与形态。尺寸在 `layouts/<id>.json`（布局算法），形态由尺寸算出来。
 * `layouts` 是并列的算法清单，`defaultLayout` 只是这个入口的默认选择——所以同一个外壳下
 * 可以原地改一套算法的参数，也可以再挂一套新的，两种都不碰这份文件。
 */
export interface ShellLayoutDeclaration {
  schema: 'kaiwu.shell-slots/3';
  layout: string;
  version: string;
  title: string;
  description?: string;
  adapter?: ShellAdapterKind;
  regions: readonly ShellRegionDefinition[];
  slots: Readonly<Record<ShellSlotId, ShellSlotCapability>>;
  features: Readonly<Record<ShellFeatureId, ShellFeatureCapability>>;
  /** 并列的布局算法 id（同目录 `layouts/<id>.json`），顺序即资产总览的展示顺序。 */
  layouts: readonly string[];
  /** 这个入口默认用哪套算法，必须是 layouts 之一。 */
  defaultLayout: string;
  /** 承载位：窄档把哪些区收进抽屉 / 浮层。不占常驻面积，不算容器。 */
  surfaces?: Readonly<Partial<Record<ShellSurface, readonly string[]>>>;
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

function validatePlacement(value: unknown, at: string, regionIds: ReadonlySet<string>, errors: string[], _slotId?: ShellSlotId): void {
  if (!isRecord(value)) {
    errors.push(`${at} 必须是对象`);
    return;
  }
  for (const key of Object.keys(value)) {
    if (key !== 'region' && key !== 'order' && key !== 'anchor') errors.push(`${at}.${key} 不是允许的字段`);
  }
  if (typeof value.region !== 'string' || !regionIds.has(value.region)) errors.push(`${at}.region 必须是已声明的物理区域`);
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

  // 布局算法是并列的独立对象：外壳只说清楚有哪几套、默认用哪套，尺寸全在算法文件里。
  // 声明了就必须齐全且 defaultLayout 在清单里；没声明表示这套实现的几何还在自己源码里（待统一），
  // 由该实现自己负责——它的真实消费者（分区装配）会在装配期硬要求算法存在。
  if (value.layouts !== undefined) {
    if (!Array.isArray(value.layouts) || value.layouts.length === 0) {
      errors.push('layouts 声明了就必须是非空数组');
    } else {
    const seen = new Set<string>();
    for (const [index, id] of value.layouts.entries()) {
      if (typeof id !== 'string' || !SLUG.test(id)) { errors.push(`layouts[${index}] 必须是 kebab-case 标识`); continue; }
      if (seen.has(id)) errors.push(`layouts[${index}] 重复：${id}`);
      seen.add(id);
    }
    if (typeof value.defaultLayout !== 'string' || !seen.has(value.defaultLayout)) {
      errors.push(`defaultLayout=${String(value.defaultLayout)} 必须是 layouts 之一`);
    }
    }
  }
  if (value.surfaces !== undefined) {
    if (!isRecord(value.surfaces)) errors.push('surfaces 必须是对象');
    else {
      for (const [surface, regions] of Object.entries(value.surfaces)) {
        if (!(SHELL_SURFACES as readonly string[]).includes(surface)) {
          errors.push(`surfaces.${surface} 必须是 ${SHELL_SURFACES.join('/')}`);
          continue;
        }
        if (!Array.isArray(regions) || regions.length === 0) { errors.push(`surfaces.${surface} 必须是非空区名数组`); continue; }
        for (const region of regions) {
          if (typeof region !== 'string') errors.push(`surfaces.${surface} 只能放区名`);
        }
      }
    }
  }

  const regionIds = new Set<string>();
  if (!Array.isArray(value.regions) || value.regions.length === 0) {
    errors.push('regions 必须是非空数组');
  } else {
    value.regions.forEach((region: unknown, index: number) => {
      const at = `regions[${index}]`;
      if (!isRecord(region)) { errors.push(`${at} 必须是对象`); return; }
      for (const key of Object.keys(region)) {
        if (key !== 'id' && key !== 'label' && key !== 'role' && key !== 'scroll'
          && key !== 'sticky' && key !== 'safeArea' && key !== 'description') {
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
      if (region.scroll !== undefined && !(SHELL_REGION_SCROLLS as readonly string[]).includes(region.scroll as string)) {
        errors.push(`${at}.scroll 必须是 ${SHELL_REGION_SCROLLS.join('/')}`);
      }
      if (region.sticky !== undefined && typeof region.sticky !== 'boolean') errors.push(`${at}.sticky 必须是布尔`);
      if (region.safeArea !== undefined && typeof region.safeArea !== 'boolean') errors.push(`${at}.safeArea 必须是布尔`);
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