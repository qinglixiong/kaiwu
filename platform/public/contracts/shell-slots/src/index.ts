/**
 * 标准语义槽位契约（kaiwu.shell-slots/2）的纯字典、布局声明校验、区域绑定解析与切壳预检。
 * 语义槽位跨项目/布局固定；物理区域与呈现形态由布局声明，绑定进区域，不进入槽位名称。
 */
export const SHELL_SLOTS_SCHEMA_ID = 'kaiwu.shell-slots/5' as const;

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

/**
 * 平台公共能力：只收「跨产品通用、且能独立判断有没有」的交互能力，语义由平台定义。
 * 能力不是呈现方式、也不是槽位名——`supports-sidebar`、`drawer`、`tabs` 这类永远不算能力。
 * 应用自有的能力写 `app.<产品>.<名称>`，由应用清单登记；平台不解释它的业务含义，
 * 但仍按标识做精确覆盖比对，所以「登记过」不等于「形态提供了」。
 */
export const SHELL_INTERACTION_CAPABILITIES = [
  'interaction.navigation.enter',
  'interaction.navigation.multi-level',
  'interaction.navigation.multi-select',
  'interaction.navigation.drag-reorder',
  'interaction.tabs.multi-open',
  'interaction.tabs.reorder',
  'interaction.overlay.pin',
  'interaction.keyboard.shortcuts',
  'interaction.motion.reduced',
  'interaction.theme.toggle',
  'interaction.settings.enter',
] as const;
export type ShellInteractionCapability = (typeof SHELL_INTERACTION_CAPABILITIES)[number];
export const APP_CAPABILITY_PREFIX = 'app.';
export type ShellCapabilityId = ShellInteractionCapability | `app.${string}`;

/** 应用明确授权放弃某项能力、并指定可以退到哪个形态；目标必须真实存在。 */
export interface ShellCapabilityGrant {
  readonly capability: ShellCapabilityId;
  readonly to: string;
}

/** 应用按槽位声明的能力要求；没写的槽位不参与校验，旧应用行为不变。 */
export interface ShellSlotCapabilityRequirement {
  readonly requires?: readonly ShellCapabilityId[];
  readonly allow?: readonly ShellCapabilityGrant[];
}

export const SHELL_CAPABILITY_STATES = ['provided', 'degraded', 'unsupported'] as const;
export type ShellCapabilityState = (typeof SHELL_CAPABILITY_STATES)[number];

export const SHELL_BREAKPOINTS = ['desktop', 'tablet', 'mobile'] as const;
export type ShellBreakpoint = (typeof SHELL_BREAKPOINTS)[number];

/**
 * 区的物理走向：竖条（column）或横带（row）。没有「两向都行」——一个区必然有一个确定走向，
 * 说「两向都行」等于没说，判定时会退化成谁都能进。
 */
export const SHELL_REGION_AXES = ['row', 'column'] as const;
export type ShellRegionAxis = (typeof SHELL_REGION_AXES)[number];

/** 贴边：整页滚时钉在上沿还是下沿。 */
export const SHELL_REGION_STICKY_EDGES = ['top', 'bottom'] as const;
export type ShellRegionStickyEdge = (typeof SHELL_REGION_STICKY_EDGES)[number];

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

/**
 * 容器几何类别：横向扁平、纵向狭长，以及不靠形状认的主内容区。
 *
 * 三种类别覆盖全仓实测的 266 个容器实例：除主内容区外，167 个横向实例最小宽高比 1.63、
 * 56 个纵向实例最大宽高比 0.45，中间带一个都没有。所以 `square` 不是第三种合法形状，
 * 而是「这个容器既不是横带也不是竖条」的非法结论——非主容器落到这里说明轨道写错了。
 */
export const SHELL_CONTAINER_GEOMETRIES = ['main', 'horizontal', 'vertical', 'square'] as const;
export type ShellContainerGeometry = (typeof SHELL_CONTAINER_GEOMETRIES)[number];

/**
 * 宽高比阈值 T：`W/H >= T` 是横带，`W/H <= 1/T` 是竖条。
 *
 * 1.5 由实测反推，不是凭感觉取的档：最接近中线的横带是 1.63（240 高的停靠面板），
 * 最接近中线的竖条是 0.45；取 1.5 时两侧各留出 0.08 以上的余量，取 2 会把那两个停靠面板判成非法。
 */
export const SHELL_GEOMETRY_RATIO_T = 1.5;

/** 声明走向 → 应得的形状：`row` 横带、`column` 竖条。形状与走向不一致就是声明写错了。 */
export const SHELL_AXIS_GEOMETRY: Readonly<Record<ShellRegionAxis, 'horizontal' | 'vertical'>> = Object.freeze({
  row: 'horizontal',
  column: 'vertical',
});

/**
 * 按宽高比给容器分类。主内容区不参与——它由布局的 `mainContainer` 声明，
 * 实测里它的宽高比从 0.46 到 1.85 都出现过，按形状认不出来。
 */
export function containerGeometryOf(size: { readonly width: number; readonly height: number }): Exclude<ShellContainerGeometry, 'main'> {
  if (!(size.width > 0) || !(size.height > 0)) return 'square';
  const ratio = size.width / size.height;
  if (ratio >= SHELL_GEOMETRY_RATIO_T) return 'horizontal';
  if (ratio <= 1 / SHELL_GEOMETRY_RATIO_T) return 'vertical';
  return 'square';
}

export const SHELL_ADAPTER_KINDS = ['native', 'web-component', 'iframe'] as const;
export type ShellAdapterKind = (typeof SHELL_ADAPTER_KINDS)[number];

/**
 * 外壳唯一回答的东西：这一套骨架有哪几个常驻容器，各自往哪个方向铺、怎么滚。
 *
 * 不再有人为角色：区不说自己是「侧栏 / 顶栏 / 底栏」，只说自己是什么形状（row / column）——
 * 形状是能量的事实，角色是给人看的标签。同一个形状放在哪，由算法给的栅格决定。
 *
 * 尺寸不在这里：一个区多宽多高由布局算法给出（`layouts/<id>.json` 的轨道），
 * 密度也不在这里：密度是宽度的派生事实（`regionDensityOf`），写死了就会和轨道宽度互相矛盾。
 * 所以同一套外壳可以挂多套算法——改宽度只改算法的一个参数，外壳一个字都不用动。
 */
export interface ShellRegionDefinition {
  id: string;
  label: string;
  /** 这个区怎么铺：column 独占一列并纵向铺满，row 与相邻横带依次堆叠。 */
  axis: ShellRegionAxis;
  /** 缺省 page：整页滚。主内容区固定 region，自己滚、别把整页顶栏顶走。 */
  scroll?: ShellRegionScroll;
  /** 整页滚时钉在边上：top 钉上沿、bottom 钉下沿。不声明表示随内容滚走。 */
  sticky?: ShellRegionStickyEdge;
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
/** 一条带的高度上限：再高就不是「带」，横排形态在那里只剩入口这一种收法。 */
const BAND_MAX_HEIGHT = 88;

/**
 * 容器在当前布局文档流里的物理位置：由 `grid.areas` 的行优先扫描顺序派生，不看 `regions` 的声明顺序、
 * 不看区的 id 或显示名。只有一个容器时它既是首个也是末个。
 *
 * 形态可以声明自己只适用于某个序位（`ordinal`），这回答的是「能不能进候选集」，
 * 不是「谁更优先」——顺序仍由形态清单决定，不引入第二套排序。
 */
export interface ShellContainerPosition {
  readonly isFirst: boolean;
  readonly isLast: boolean;
}

export const SHELL_PRESENTATION_AXES = ['column', 'row', 'both'] as const;
export type ShellPresentationAxis = (typeof SHELL_PRESENTATION_AXES)[number];

/** 放不下时的退法，封闭三值：就地展开 / 收成一个入口走承载位 / 让位。 */
export const SHELL_SLOT_MOUNT_MODES = ['inline', 'trigger', 'yield'] as const;
export type ShellSlotMountMode = (typeof SHELL_SLOT_MOUNT_MODES)[number];

/** 承载位：不占常驻面积、按需浮现，因此不算容器，也不参与外壳的容器计数。 */
export const SHELL_SURFACES = ['drawer', 'popover', 'sheet', 'dialog'] as const;
export type ShellSurface = (typeof SHELL_SURFACES)[number];

/**
 * 抽屉承载位的真实盒子：与 `appearance/shell.css` 的 `.kw-pt-drawer` 是同一份尺寸。
 *
 * 抽屉不在栅格里，拿不到轨道；但它的盒子是确定的一档，所以承载位里的槽位不该按「未知」放行、
 * 也不该按无限空间乐观放行。三分尺寸的老规矩不变：这里给的是**承载位内容**能拿到的盒子，
 * 入口自己占多大仍由入口形态的 `minWidth` / `minHeight` 表达。
 *
 * 280 / 84% / 上下各 4px 取自仓库既有抽屉样式实测，不引用外部设计体系的档位。
 * 两边任何一处单独改，`partition/tests/mobile-carrying.test.ts` 会当场报不一致。
 */
export const SHELL_DRAWER_BOX = Object.freeze({ maxWidthPx: 280, maxWidthRatio: 0.84, paddingBlockPx: 4 });

/**
 * 某个承载位在给定视口里的可用盒子。
 *
 * 没有几何声明的承载位返回 `undefined`——那是「未知」，调用方不许当成「够大」。
 */
export function surfaceBudgetOf(
  surface: ShellSurface,
  viewport: { readonly width: number; readonly height: number },
): ShellSlotBudget | undefined {
  if (surface !== 'drawer') return undefined;
  const { maxWidthPx, maxWidthRatio, paddingBlockPx } = SHELL_DRAWER_BOX;
  return Object.freeze({
    width: Math.min(maxWidthPx, Math.floor(viewport.width * maxWidthRatio)),
    height: Math.max(0, viewport.height - paddingBlockPx * 2),
  });
}

/**
 * 承载位里「完整内容」的最低可用尺寸。入口自己占多大仍由 `minWidth` / `minHeight` 表达。
 *
 * 两件事不能混：入口可以很小（0×32 的图标入口），完整内容可能需要 280×420。
 * 这一项只约束独立承载的内容面板，不是浮层的默认尺寸，也不是浮层尺寸模型——
 * 最大尺寸、视口适配、内部滚动归承载空间契约（Surface Host），不往入口形态上堆字段。
 */
export interface ShellSurfaceRequirement {
  readonly width: number;
  readonly height: number;
}

const SURFACE_REQUIREMENT_KEYS = ['width', 'height'] as const;

/** 只认有限正整数：0、负数、小数、NaN、无穷、字符串、数组与多余字段都当场拒绝，不让声明变成不可执行的契约。 */
export function surfaceRequirementOf(presentationId: string, value: unknown): ShellSurfaceRequirement {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`形态「${presentationId}」的 surfaceMin 必须是 { width, height } 对象`);
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!(SURFACE_REQUIREMENT_KEYS as readonly string[]).includes(key)) {
      throw new Error(`形态「${presentationId}」的 surfaceMin 只接受 width / height，不接受 ${key}`);
    }
  }
  for (const key of SURFACE_REQUIREMENT_KEYS) {
    const size = record[key];
    if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0) {
      throw new Error(`形态「${presentationId}」的 surfaceMin.${key} 必须是正整数，收到 ${String(size)}`);
    }
  }
  return Object.freeze({ width: record.width as number, height: record.height as number });
}

export interface ShellPresentationDefinition {
  readonly id: string;
  readonly label: string;
  /** 往哪个方向铺：column 竖条、row 横条、both 两向都行。 */
  readonly axis: ShellPresentationAxis;
  readonly minWidth: number;
  readonly minHeight: number;
  /** 形态对空间的上限：超过就不再是这个样子（横排形态只在高不超过一条带时成立）。 */
  readonly maxHeight?: number;
  readonly mount: ShellSlotMountMode;
  /** mount 为 trigger 时需要的承载位。 */
  readonly surface?: ShellSurface;
  /**
   * mount 为 trigger 时，承载位里完整内容需要的最低可用尺寸。
   * 缺省表示「还没量过」：静态层不据此判任何结论，如实记一条声明完整性提示（surface-unverified）。
   */
  readonly surfaceMin?: ShellSurfaceRequirement;
  /** 明面上最多保留几项，其余收进承载位：底栏 5 项、顶区 3 项是行业可点区域上限。 */
  readonly overflowItemLimit?: number;
  /** 这个形态按真实交互实现能兑现的能力；没写就是一项都不兑现。 */
  readonly provides?: readonly ShellCapabilityId[];
  /** 只适用于文档流首个 / 末个容器；没写就是不限序位。 */
  readonly ordinal?: ShellContainerOrdinal;
}
export const SHELL_CONTAINER_ORDINALS = ['first', 'last'] as const;
export type ShellContainerOrdinal = (typeof SHELL_CONTAINER_ORDINALS)[number];

function presentation(
  id: string,
  label: string,
  axis: ShellPresentationAxis,
  minWidth: number,
  minHeight: number,
  mount: ShellSlotMountMode = 'inline',
  surface?: ShellSurface,
  overflowItemLimit?: number,
  provides?: readonly ShellCapabilityId[],
): ShellPresentationDefinition {
  return Object.freeze({
    id,
    label,
    axis,
    minWidth,
    minHeight,
    // 横排形态多半是「带」上的样子：区一旦高通高，它就不是带，该往入口收。
    // 但高度门槛自己就超过带高的形态（面板类）本来不是带，不该套这条上限——
    // 否则 240 高的底部面板会被判成「放不下」，退成抽屉，那是错的长相。
    ...(axis === 'row' && minHeight <= BAND_MAX_HEIGHT ? { maxHeight: BAND_MAX_HEIGHT } : {}),
    mount,
    ...(surface === undefined ? {} : { surface }),
    ...(overflowItemLimit === undefined ? {} : { overflowItemLimit }),
    ...(provides === undefined ? {} : { provides }),
  });
}

/** 给形态补一个序位适用约束；序位只决定资格，不进偏好顺序。 */
function pinned(definition: ShellPresentationDefinition, ordinal: ShellContainerOrdinal): ShellPresentationDefinition {
  return Object.freeze({ ...definition, ordinal });
}

/**
 * 给形态补「承载位里完整内容的最低可用尺寸」。
 *
 * 只有入口形态能声明：就地展开没有承载位，写在这里就是不可执行的声明，直接拒绝而不是留给运行时猜。
 * 值必须是有限正整数（见 `surfaceRequirementOf`）。
 */
export function withSurfaceMinimum(definition: ShellPresentationDefinition, surfaceMin: unknown): ShellPresentationDefinition {
  if (definition.mount !== 'trigger') {
    throw new Error(`形态「${definition.id}」不是入口形态（mount=${definition.mount}），不能声明 surfaceMin：就地展开没有承载位`);
  }
  return Object.freeze({ ...definition, surfaceMin: surfaceRequirementOf(definition.id, surfaceMin) });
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
/**
 * 形态清单。`minWidth` 是**这个形态至少要占的几何**，不是「理想宽度」：
 * 单图标入口（铃铛、齿轮、头像、搜索图标……）画的是一个方形点按目标，宽度就不可能比高度小，
 * 所以它们的 `minWidth` 等于 `minHeight`，写 0 会让求值器以为它们能在 0 宽里就地展开，
 * 到渲染层就变成「图标被自己的容器裁掉」。
 */
export const SHELL_SLOT_PRESENTATIONS: Readonly<Record<ShellSlotId, readonly ShellPresentationDefinition[]>> = Object.freeze({
  'project-switcher': Object.freeze([
    // 项目切换要放下「图标 + 项目名 + 展开箭头」，宽度不够就该退成图标入口，而不是把文字裁掉。
    presentation('switcher', '项目切换', 'both', 160, 32),
    presentation('switcher-icon', '项目切换图标', 'both', 24, 24, 'trigger', 'popover'),
  ]),
  brand: Object.freeze([
    presentation('brand-mark', '品牌标识', 'both', 120, 24),
  ]),
  search: Object.freeze([
    presentation('search-field', '搜索框', 'row', 160, 32),
    // 竖排容器里的搜索：侧栏顶部先框后树是行业常规（VS Code 资源管理器、Jira 过滤器栏），
    // 所以搜索不是「只能横排」，它在竖排里同样就地展开，不是收成入口。
    presentation('search-stack', '侧栏搜索', 'both', 160, 32),
    presentation('search-icon', '搜索图标', 'row', 32, 32, 'trigger', 'popover'),
  ]),
  notifications: Object.freeze([
    presentation('notifications-bell', '通知铃', 'row', 32, 32),
    presentation('notifications-dot', '通知红点', 'row', 24, 24, 'trigger', 'popover'),
  ]),
  help: Object.freeze([
    presentation('help-menu', '帮助菜单', 'row', 96, 32),
    presentation('help-icon', '帮助图标', 'row', 24, 24, 'trigger', 'popover'),
  ]),
  settings: Object.freeze([
    presentation('settings-entry', '设置入口', 'row', 96, 32, 'inline', undefined, undefined, ['interaction.settings.enter']),
    presentation('settings-icon', '设置图标', 'row', 24, 24, 'trigger', 'popover', undefined, ['interaction.settings.enter']),
  ]),
  'user-menu': Object.freeze([
    presentation('account-menu', '账号菜单', 'both', 140, 32),
    // 底栏就地展开成一行账号（头像 + 名字），比收成一个头像入口更省一次点击，所以排在头像之前。
    presentation('account-row', '账号行', 'row', 140, 40),
    presentation('account-avatar', '账号头像', 'both', 28, 28, 'trigger', 'popover'),
  ]),
  overlay: Object.freeze([
    presentation('floating-layer', '浮层', 'both', 0, 0, 'inline', undefined, undefined, ['interaction.overlay.pin']),
  ]),
  'primary-nav': Object.freeze([
    pinned(presentation('nav-bar', '横排导航', 'row', 360, 32, 'inline', undefined, 3, ['interaction.navigation.enter']), 'first'),
    presentation('nav-tree', '导航树', 'column', 168, 120, 'inline', undefined, undefined, ['interaction.navigation.enter', 'interaction.navigation.multi-level']),
    presentation('nav-rail', '图标导航轨', 'column', 48, 120, 'inline', undefined, undefined, ['interaction.navigation.enter']),
    pinned(presentation('nav-bar-icons', '底栏图标导航', 'row', 0, 48, 'inline', undefined, 5, ['interaction.navigation.enter']), 'last'),
    presentation('nav-entry', '导航入口按钮', 'both', 32, 32, 'trigger', 'popover', undefined, ['interaction.navigation.enter']),
  ]),
  'secondary-nav': Object.freeze([
    presentation('subnav-list', '二级导航列表', 'column', 120, 96, 'inline', undefined, undefined, ['interaction.navigation.enter']),
  ]),
  topbar: Object.freeze([
    presentation('action-bar', '动作条', 'row', 96, 32),
  ]),
  tabs: Object.freeze([
    presentation('tab-strip', '页签条', 'row', 320, 32, 'inline', undefined, 6, ['interaction.tabs.multi-open']),
    presentation('tab-trigger', '页签入口', 'row', 32, 32, 'trigger', 'popover'),
  ]),
  'page-header': Object.freeze([
    presentation('page-head', '页头', 'both', 420, 40),
    presentation('page-head-compact', '紧凑页头', 'both', 0, 32),
  ]),
  main: Object.freeze([
    presentation('page-body', '页面主体', 'both', 0, 0),
  ]),
  'detail-panel': Object.freeze([
    // 就地详情栏的宽度门槛取 240：MUI Drawer 与 Ant 的默认侧栏都是 240，
    // 面板区轨道写到 240 就能就地铺开，收窄到 240 以下自动落抽屉（inspector-drawer）。
    presentation('inspector', '详情检查器', 'column', 240, 160),
    // 面板式详情：容器给到 240 高（底部面板）或 240 宽（右侧面板）都成立的同一件事
    // （VS Code 的输出/终端面板、Atlassian 右侧详情）。它不是「带」，所以不套横带的高度上限，
    // 宽高由容器说话：给成一条矮带就退到下面的抽屉，给成面板就地铺开。
    presentation('inspector-dock', '面板详情', 'row', 0, 160),
    presentation('inspector-drawer', '抽屉检查器', 'both', 0, 0, 'trigger', 'drawer'),
  ]),
  footer: Object.freeze([
    // 下限 22 是量出来的，不是抄来的：VS Code 的状态栏轨道就是 22px，里面 12px 字号、18.6 行高
    // 居中后上下各余约 1.7px——真实渲染里文字与图标不裁切、不靠负 margin 补偿、键盘焦点轮廓不出容器。
    // 24 找不到对应的事实来源（当年按「条带至少 24」估的）。代价是余量很薄：字号或行高一旦变大，
    // 22 就不再成立，必须重新量，不能凭「22 一直没出事」往里继续加内容。
    presentation('status-bar', '状态栏', 'row', 320, 22),
    presentation('status-bar-compact', '紧凑状态栏', 'row', 0, 22),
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

/**
 * 分段只由区走向和槽位自身决定，不再按角色查表。
 * 横带：区首放标识与主导航（品牌、项目切换、导航、页签、搜索、页头），区尾放辅助（通知、帮助、设置、账号、状态），
 * 主体段吃掉剩余宽度。竖条不分段——竖排是从上到下的一条列，本来就没有「左右两端」。
 */
const LEADING_SLOTS: ReadonlySet<string> = new Set(['brand', 'project-switcher', 'primary-nav', 'tabs', 'search', 'page-header']);
const TRAILING_SLOTS: ReadonlySet<string> = new Set(['topbar', 'notifications', 'help', 'settings', 'user-menu', 'footer', 'overlay']);

/** 竖排区的区首/区尾：只有标识类与辅助类上浮下沉，导航与内容留在主体段里滚动。 */
const COLUMN_LEADING_SLOTS: ReadonlySet<string> = new Set(['brand', 'project-switcher', 'search', 'page-header', 'tabs']);
const COLUMN_TRAILING_SLOTS: ReadonlySet<string> = new Set(['topbar', 'notifications', 'help', 'settings', 'user-menu', 'footer']);

/** 某槽位落在区的哪一段：横带按槽位自身归属分前/中/后；竖条只有标识上浮、辅助下沉，其余进主体段。 */
export function slotSectionOf(slot: ShellSlotId | string, regionAxis: ShellRegionAxis): ShellSlotSection {
  if (regionAxis === 'column') {
    if (COLUMN_LEADING_SLOTS.has(slot)) return 'leading';
    if (COLUMN_TRAILING_SLOTS.has(slot)) return 'trailing';
    return 'body';
  }
  if (LEADING_SLOTS.has(slot)) return 'leading';
  if (TRAILING_SLOTS.has(slot)) return 'trailing';
  return 'body';
}

/** 按 id 反查形态定义；挂载方式、承载位、尺寸约束都从这里读，任何调用方都不许自己写一份。 */
export function presentationById(presentationId: string): ShellPresentationDefinition | undefined {
  for (const definitions of Object.values(SHELL_SLOT_PRESENTATIONS)) {
    const hit = definitions.find((definition) => definition.id === presentationId);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

/** 形态的展示名：按 id 反查契约里自带的名字，找不到返回 undefined（调用方回退原值）。 */
export function presentationLabelOf(presentationId: string): string | undefined {
  for (const definitions of Object.values(SHELL_SLOT_PRESENTATIONS)) {
    const hit = definitions.find((definition) => definition.id === presentationId);
    if (hit !== undefined) return hit.label;
  }
  return undefined;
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
  if (budget.width < def.minWidth || budget.height < def.minHeight) return false;
  return def.maxHeight === undefined || budget.height <= def.maxHeight;
}

function resolutionOf(def: ShellPresentationDefinition): ShellSlotResolution {
  return Object.freeze({
    presentation: def.id,
    mount: def.mount,
    ...(def.surface === undefined ? {} : { surface: def.surface }),
  });
}

/**
 * 给定槽位、区走向与区预算，定出这一档实际用的形态。
 *
 * 三步，顺序不能换：按几何定朝向 → 宽高够用 → 取清单里第一个（最丰富）。
 * 两个过滤都过完还没剩下可用的，就取该槽位需求最小的形态并强制走承载位——槽位绝不允许无声消失。
 * 槽位连一个同方向的形态都没有时直接抛错，不让装配悄悄产出一个错的界面。
 *
 * 判定只用形状与尺寸，不读角色、不读浏览器，所以同一套外壳 + 同一套算法在服务端就能算定；
 * 新增外壳、新增算法、调算法参数，这里一行都不用改。
 */
function fitsOrdinal(definition: ShellPresentationDefinition, position: ShellContainerPosition | undefined): boolean {
  if (position === undefined || definition.ordinal === undefined) return true;
  return definition.ordinal === 'first' ? position.isFirst : position.isLast;
}

/**
 * 槽位的朝向就是它所在区的朝向——朝向是区的事实，不是这一格的宽高比。
 *
 * 曾经按 `width > height` 反推，看起来「几何即事实」，实际把两件事搞混了：
 * 区是横条还是竖条由栅格决定；落在横条里的一枚 24×56 图标按钮仍然是横排里的一格，
 * 按宽高比判成竖条之后，它就会去竖排形态里找形状，然后报「这个槽位没法往这个方向铺」——
 * 一个纯粹的误判。所以这里只认声明，几何只用来查尺寸够不够（见 `sizeViolationsOf`）。
 */
function axisOf(_budget: ShellSlotBudget, declared: ShellRegionAxis): ShellPresentationAxis {
  return declared as ShellPresentationAxis;
}

export type ShellPresentationRejection = 'axis' | 'ordinal' | 'min-size' | 'max-height' | 'shares-with-main' | 'capability';

/** 一条被违反的尺寸硬约束：哪个字段、要求多少、实际多少、说的入口还是就地内容。 */
export interface ShellSizeViolation {
  readonly field: 'minWidth' | 'minHeight' | 'maxHeight';
  readonly required: number;
  readonly available: number;
  /** 入口形态比的是入口占位；就地形态比的是完整内容。承载位里的完整内容尺寸不在静态层判。 */
  readonly scope: 'entry' | 'inline-content';
}

/** 形态判定的完整结论：选中的形态、被排除的候选与原因、以及选中形态是否真的装得下。 */
export interface ShellPresentationChoice {
  /** 永远是形态表里真实声明过的形态；不写挂载方式、不写承载位——两者都由声明给。 */
  readonly resolution: ShellSlotResolution;
  readonly rejected: readonly { readonly id: string; readonly reason: ShellPresentationRejection }[];
  /** 选中形态被违反的尺寸硬约束，逐项列出；空数组表示真的装得下。 */
  readonly violations: readonly ShellSizeViolation[];
  /**
   * 没有任何形态装得进这个容器：`resolution` 只是「最接近的声明」，**不是可挂载结论**。
   * 只要选中形态违反了任意一条尺寸硬约束（宽、高下限，或带的高度上限）就是真，渲染层不得挂载它。
   */
  readonly infeasible: boolean;
  /** 走应用授权降级时，明确放弃了哪几项能力、依据哪一条授权。 */
  readonly granted?: readonly ShellCapabilityGrant[];
}

function sizeViolationsOf(def: ShellPresentationDefinition, budget: ShellSlotBudget): ShellSizeViolation[] {
  const scope = def.mount === 'trigger' ? 'entry' as const : 'inline-content' as const;
  const out: ShellSizeViolation[] = [];
  if (budget.width < def.minWidth) out.push({ field: 'minWidth', required: def.minWidth, available: budget.width, scope });
  if (budget.height < def.minHeight) out.push({ field: 'minHeight', required: def.minHeight, available: budget.height, scope });
  if (def.maxHeight !== undefined && budget.height > def.maxHeight) {
    out.push({ field: 'maxHeight', required: def.maxHeight, available: budget.height, scope });
  }
  return out;
}

function providesAll(def: ShellPresentationDefinition, required: readonly ShellCapabilityId[]): boolean {
  const provided = def.provides ?? [];
  return required.every((capability) => provided.includes(capability));
}

export function presentationChoiceFor(
  slot: ShellSlotId,
  regionAxis: ShellRegionAxis,
  budget: ShellSlotBudget,
  position?: ShellContainerPosition,
  options?: {
    readonly sharesWithMain?: boolean;
    readonly preferred?: string;
    /** 应用对这个槽位要求保住的能力；空表示不校验。 */
    readonly requires?: readonly ShellCapabilityId[];
    /** 应用明确授权放弃某项能力时允许退到的形态。 */
    readonly allow?: readonly ShellCapabilityGrant[];
  },
): ShellPresentationChoice {
  const definitions = SHELL_SLOT_PRESENTATIONS[slot] ?? [];
  const axis = axisOf(budget, regionAxis);
  const required = options?.requires ?? [];
  const grants = options?.allow ?? [];
  const rejected: { id: string; reason: ShellPresentationRejection }[] = [];
  if (options?.preferred !== undefined) {
    const pinned = definitions.find((def) => def.id === options.preferred);
    if (pinned === undefined) {
      throw new Error(`槽位 ${slot} 没有形态「${options.preferred}」，可选：${definitions.map((def) => def.id).join(' / ')}`);
    }
    if (!fitsAxis(pinned.axis, axis) || !fitsOrdinal(pinned, position)) {
      throw new Error(`形态「${pinned.id}」不适用于「${axis}」走向${pinned.ordinal === undefined ? '' : `或不在文档流${pinned.ordinal === 'first' ? '首' : '末'}个容器的`}区`);
    }
    if (!fits(pinned, budget)) {
      throw new Error(`形态「${pinned.id}」至少要 ${pinned.minWidth}×${pinned.minHeight}，这里只有 ${budget.width}×${budget.height}`);
    }
    if (options.sharesWithMain === true && slot !== 'main' && pinned.mount !== 'trigger') {
      throw new Error(`形态「${pinned.id}」会在主内容区里占位；和业务内容挤同一个容器时只能钉入口形态`);
    }
    const missing = required.filter((capability) => !providesAll(pinned, [capability]));
    const allowed = grants.filter((grant) => grant.to === pinned.id && missing.includes(grant.capability));
    if (missing.length > allowed.length) {
      throw new Error(`形态「${pinned.id}」兑现不了 ${missing.join('、')}，应用也没有对它的放弃授权`);
    }
    return { resolution: resolutionOf(pinned), rejected, violations: [], infeasible: false, ...(allowed.length === 0 ? {} : { granted: allowed }) };
  }
  let candidates: readonly ShellPresentationDefinition[] = [];
  const usable: ShellPresentationDefinition[] = [];
  for (const def of definitions) {
    if (!fitsAxis(def.axis, axis)) { rejected.push({ id: def.id, reason: 'axis' }); continue; }
    if (!fitsOrdinal(def, position)) { rejected.push({ id: def.id, reason: 'ordinal' }); continue; }
    usable.push(def);
  }
  candidates = usable;
  if (options?.sharesWithMain === true && slot !== 'main') {
    const nonOccupying = usable.filter((def) => def.mount === 'trigger');
    if (nonOccupying.length > 0) {
      for (const def of usable) if (def.mount !== 'trigger') rejected.push({ id: def.id, reason: 'shares-with-main' });
      candidates = nonOccupying;
    }
  }
  if (candidates.length === 0) {
    throw new Error(`槽位 ${slot} 在「${axis}」走向的区里没有任何形态：这个槽位没法往这个方向铺`);
  }
  // 能力是候选资格，不是偏好：不兑现要求的形态先出局，顺序仍由形态清单决定。
  const admissible: { def: ShellPresentationDefinition; granted: readonly ShellCapabilityGrant[] }[] = [];
  for (const def of candidates) {
    const missing = required.filter((capability) => !providesAll(def, [capability]));
    if (missing.length === 0) { admissible.push({ def, granted: [] }); continue; }
    const allowed = grants.filter((grant) => grant.to === def.id && missing.includes(grant.capability));
    if (allowed.length === missing.length) { admissible.push({ def, granted: allowed }); continue; }
    rejected.push({ id: def.id, reason: 'capability' });
  }
  if (admissible.length === 0) {
    throw new Error(`槽位 ${slot} 的候选形态都兑现不了 ${required.join('、')}，应用也没有为它们写放弃授权：${candidates.map((def) => def.id).join(' / ')}`);
  }
  const withGrant = (item: { def: ShellPresentationDefinition; granted: readonly ShellCapabilityGrant[] }): ShellPresentationChoice => ({
    resolution: resolutionOf(item.def),
    rejected,
    violations: [],
    infeasible: false,
    ...(item.granted.length === 0 ? {} : { granted: item.granted }),
  });
  for (const item of admissible) {
    const def = item.def;
    if (budget.width < def.minWidth || budget.height < def.minHeight) { rejected.push({ id: def.id, reason: 'min-size' }); continue; }
    if (def.maxHeight !== undefined && budget.height > def.maxHeight) { rejected.push({ id: def.id, reason: 'max-height' }); continue; }
    return withGrant(item);
  }
  // 一个都装不下：取需求最小的**真实声明形态**，如实带上「差在哪个字段、差多少」。
  // 绝不在这里改写挂载方式或承载位——那会给求值制造一个没有声明过、渲染层也未必支持的能力。
  const smallest = [...admissible].sort((left, right) => (left.def.minWidth + left.def.minHeight) - (right.def.minWidth + right.def.minHeight))[0] as { def: ShellPresentationDefinition; granted: readonly ShellCapabilityGrant[] };
  const violations = sizeViolationsOf(smallest.def, budget);
  // 任何一条尺寸硬约束被违反，这个形态就不成立：宽高不够会裁掉内容或交互目标，超上限则说明它根本不是这个空间的形状。
  // 两者都不能靠挂上去「先显示再说」——那就是用一个更接近的声明冒充可承载结论。
  const infeasible = violations.length > 0;
  return {
    resolution: resolutionOf(smallest.def),
    rejected,
    violations,
    infeasible,
    ...(smallest.granted.length === 0 ? {} : { granted: smallest.granted }),
  };
}

export function presentationFor(
  slot: ShellSlotId,
  regionAxis: ShellRegionAxis,
  budget: ShellSlotBudget,
  position?: ShellContainerPosition,
  options?: { readonly sharesWithMain?: boolean; readonly preferred?: string },
): ShellSlotResolution {
  return presentationChoiceFor(slot, regionAxis, budget, position, options).resolution;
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
  /** 区内第几个：由布局档 `containers` 数组的位置给出，不再另写一份序号。 */
  order?: number;
  /** 落在区的哪一段：区首 / 主体 / 区尾。写在布局档里，因为同一槽位进不同容器钉哪端不一样。 */
  section?: ShellSlotSection;
  /** 活样例 DOM 里的语义槽位标记值（kebab-case，默认等于槽位 id）；provided 槽位必填。 */
  anchor?: string;
  /**
   * 钉住这一处必须用哪个形态。不写就按容器给的空间自动挑；
   * 写了就必须装得下，装不下直接报错（见 `presentationFor` 的 preferred 分支）。
   */
  presentation?: string;
}

/** 落区只有一份：断点不改落区，所以没有 desktop/tablet/mobile 覆盖。 */
export interface ShellSlotBinding {
  default: ShellSlotPlacement;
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
  schema: 'kaiwu.shell-slots/5';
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

/**
 * 磁盘上的外壳声明（`shells/forms/<id>/form.json`）：只说自己有哪几个容器、能力上允许哪些槽位。
 *
 * 与 `ShellLayoutDeclaration` 的差别只有一处：这里没有落区，因为落区在每套布局档里。
 * 读取时按默认档合并成 `ShellLayoutDeclaration` 再交给校验，两个形状不混用。
 */
export interface ShellFormDeclaration extends Omit<ShellLayoutDeclaration, 'slots'> {
  slots: Readonly<Partial<Record<ShellSlotId, { state: ShellCapabilityState }>>>;
}

/** 一套布局档里跟落区有关的那部分（结构上等同 `ShellLayoutAlgorithm` 的 `containers`/`degraded`）。 */
export interface ShellPlacementSource {
  readonly containers?: Readonly<Record<string, readonly {
    readonly slot: string;
    readonly anchor?: string;
    readonly presentation?: string;
    readonly section?: ShellSlotSection;
  }[]>>;
  readonly degraded?: Readonly<Record<string, { readonly target: string; readonly mode?: ShellDegradationMode }>>;
}

/**
 * 把一套布局档的落区并进外壳声明，得到「这一档的完整声明」。
 *
 * 这是唯一一份合并实现：应用加载、资产投影、逐档求值都调它。各写一份就会出现三个答案，
 * 而「这一档到底把槽位放在哪」只能有一个答案。
 */
export function placementsFrom(source: ShellPlacementSource): Readonly<Record<ShellSlotId, ShellSlotCapability>> {
  const placed: Record<string, ShellSlotCapability> = {};
  for (const [region, entries] of Object.entries(source.containers ?? {})) {
    entries.forEach((entry, index) => {
      const { slot } = entry;
      if (!(SHELL_SLOT_IDS as readonly string[]).includes(slot)) return;
      if (placed[slot] !== undefined) return;
      placed[slot] = {
        state: 'provided',
        binding: {
          default: {
            region,
            order: index + 1,
            anchor: entry.anchor ?? slot,
            ...(entry.section === undefined ? {} : { section: entry.section }),
            ...(entry.presentation === undefined ? {} : { presentation: entry.presentation }),
          },
        },
      };
    });
  }
  for (const [slot, raw] of Object.entries(source.degraded ?? {})) {
    if (!(SHELL_SLOT_IDS as readonly string[]).includes(slot)) continue;
    if (placed[slot] !== undefined) continue;
    placed[slot] = { state: 'degraded', degradation: { target: raw.target, mode: raw.mode ?? 'replace' } };
  }
  // 这一档没列出的槽位就是没有：合并视图只描述这一档有什么，不回落族级。
  return Object.freeze(Object.fromEntries(SHELL_SLOT_IDS.map((slot) => [slot, placed[slot] ?? { state: 'unsupported' }])) as Record<ShellSlotId, ShellSlotCapability>);
}

export function withLayoutPlacements(declaration: ShellFormDeclaration, source: ShellPlacementSource): ShellLayoutDeclaration {
  return { ...declaration, slots: placementsFrom(source) };
}

/** 磁盘形状的轻校验：容器、能力状态、登记关系；落区的合法性要等合并后由 `validateShellLayout` 判。 */
export function validateShellForm(value: unknown): ShellContractValidationResult {
  const errors: string[] = [];
  if (!isRecord(value)) return { ok: false, errors: ['外壳声明必须是对象'] };
  if (value.schema !== SHELL_SLOTS_SCHEMA_ID) errors.push(`schema 必须是 ${SHELL_SLOTS_SCHEMA_ID}`);
  for (const key of ['layout', 'version', 'title']) {
    if (typeof value[key] !== 'string' || (value[key] as string) === '') errors.push(`${key} 必填`);
  }
  if (!Array.isArray(value.regions) || value.regions.length === 0) errors.push('regions 至少一个容器');
  if (isRecord(value.slots)) {
    for (const [slot, capability] of Object.entries(value.slots)) {
      if (!(SHELL_SLOT_IDS as readonly string[]).includes(slot)) errors.push(`slots.${slot} 不是标准槽位`);
      if (!isRecord(capability)) { errors.push(`slots.${slot} 必须是对象`); continue; }
      for (const key of Object.keys(capability)) {
        if (key !== 'state') errors.push(`slots.${slot}.${key} 不是允许的字段（落区与降级写在布局档里）`);
      }
      if (!(['provided', 'degraded', 'unsupported'] as readonly string[]).includes(String(capability.state))) {
        errors.push(`slots.${slot}.state 只能是 provided / degraded / unsupported`);
      }
    }
  } else errors.push('slots 必填');
  if (!isRecord(value.features)) errors.push('features 必填');
  if (value.layouts !== undefined) {
    if (!Array.isArray(value.layouts)) errors.push('layouts 必须是数组');
    if (typeof value.defaultLayout !== 'string') errors.push('写了 layouts 就必须写 defaultLayout');
    else if (Array.isArray(value.layouts) && !(value.layouts as unknown[]).includes(value.defaultLayout)) {
      errors.push('defaultLayout 必须是 layouts 之一');
    }
  }
  return { ok: errors.length === 0, errors };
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
  /**
   * 应用按槽位声明的能力要求与放弃授权。没写的槽位不参与能力校验，所以旧应用行为逐项不变。
   * 这里的 `app.*` 能力必须先在 `capabilities` 里登记，平台才认它的标识。
   */
  slotCapabilities?: Readonly<Partial<Record<ShellSlotId, ShellSlotCapabilityRequirement>>>;
  /** 应用为自己的 `app.*` 能力登记的标识清单；平台不解释语义，只校验登记与覆盖。 */
  capabilities?: readonly string[];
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

const PLATFORM_CAPABILITIES: readonly string[] = SHELL_INTERACTION_CAPABILITIES;

/**
 * 能力声明的静态校验：平台只在这里判「标识是否合法、登记是否存在、授权目标是否真实」，
 * 判完以后求值器按标识做精确覆盖比对，不再依赖任何语义解释。
 */
export function validateSlotCapabilities(profile: ShellProjectProfile): ShellContractValidationResult {
  const errors: string[] = [];
  const declared = profile.capabilities ?? [];
  for (const capability of declared) {
    if (!capability.startsWith(APP_CAPABILITY_PREFIX)) {
      errors.push(`capabilities 里的 ${capability} 必须以 ${APP_CAPABILITY_PREFIX} 开头：平台公共能力由平台维护，应用不得重定义`);
    }
  }
  for (const [slot, requirement] of Object.entries(profile.slotCapabilities ?? {})) {
    if (requirement === undefined) continue;
    if (!isSlotId(slot)) {
      errors.push(`slotCapabilities.${slot} 不是已知槽位`);
      continue;
    }
    const known = new Set(SHELL_SLOT_PRESENTATIONS[slot as ShellSlotId].map((def) => def.id));
    for (const capability of requirement.requires ?? []) {
      if (!PLATFORM_CAPABILITIES.includes(capability) && !declared.includes(capability)) {
        errors.push(`slotCapabilities.${slot}.requires 里的 ${capability} 既不是平台公共能力、也没有在 capabilities 里登记`);
      }
    }
    const seen = new Map<string, string>();
    for (const grant of requirement.allow ?? []) {
      if (!PLATFORM_CAPABILITIES.includes(grant.capability) && !declared.includes(grant.capability)) {
        errors.push(`slotCapabilities.${slot}.allow 里的 ${grant.capability} 既不是平台公共能力、也没有在 capabilities 里登记`);
      }
      if (!known.has(grant.to)) {
        errors.push(`slotCapabilities.${slot}.allow 的目标 ${grant.to} 不是这个槽位的形态（可选：${[...known].join(' / ')}）`);
      }
      const previous = seen.get(grant.capability);
      if (previous !== undefined && previous !== grant.to) {
        errors.push(`slotCapabilities.${slot}.allow 对 ${grant.capability} 给了两个目标 ${previous} / ${grant.to}：一条能力只许有一个授权出口`);
      }
      seen.set(grant.capability, grant.to);
    }
  }
  return { ok: errors.length === 0, errors };
}

function validatePlacement(value: unknown, at: string, regionIds: ReadonlySet<string>, errors: string[], _slotId?: ShellSlotId): void {
  if (!isRecord(value)) {
    errors.push(`${at} 必须是对象`);
    return;
  }
  for (const key of Object.keys(value)) {
    if (key !== 'region' && key !== 'order' && key !== 'anchor' && key !== 'section' && key !== 'presentation') errors.push(`${at}.${key} 不是允许的字段`);
  }
  if (typeof value.region !== 'string' || !regionIds.has(value.region)) errors.push(`${at}.region 必须是已声明的物理区域`);
  if (value.order !== undefined && !isPositiveInteger(value.order)) errors.push(`${at}.order 必须是正整数`);
  if (value.section !== undefined && !(SHELL_SLOT_SECTIONS as readonly string[]).includes(value.section as string)) errors.push(`${at}.section 只能是 ${SHELL_SLOT_SECTIONS.join(' / ')}`);
  if (value.presentation !== undefined && !(typeof value.presentation === 'string' && SLUG.test(value.presentation))) errors.push(`${at}.presentation 必须是 kebab-case 形态 id`);
  if (value.anchor !== undefined && (typeof value.anchor !== 'string' || !SLUG.test(value.anchor))) errors.push(`${at}.anchor 必须是 kebab-case 标识`);
}

function validateBinding(value: unknown, at: string, regionIds: ReadonlySet<string>, errors: string[], slotId?: ShellSlotId): void {
  if (!isRecord(value)) {
    errors.push(`${at} 必须是对象`);
    return;
  }
  // 落区只有一份：断点不改落区，写 `desktop/tablet/mobile` 是旧模型的字段，直接拒。
  for (const key of Object.keys(value)) {
    if (key !== 'default') errors.push(`${at}.${key} 不是允许的字段（断点不改落区，要换区就换布局档）`);
  }
  if (value.default === undefined) errors.push(`${at}.default 必填`);
  else validatePlacement(value.default, `${at}.default`, regionIds, errors, slotId);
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
  const regionById = new Map<string, Record<string, unknown>>();
  if (!Array.isArray(value.regions) || value.regions.length === 0) {
    errors.push('regions 必须是非空数组');
  } else {
    value.regions.forEach((region: unknown, index: number) => {
      const at = `regions[${index}]`;
      if (!isRecord(region)) { errors.push(`${at} 必须是对象`); return; }
      for (const key of Object.keys(region)) {
        if (key !== 'id' && key !== 'label' && key !== 'axis' && key !== 'scroll'
          && key !== 'sticky' && key !== 'safeArea' && key !== 'description') {
          errors.push(`${at}.${key} 不是允许的字段`);
        }
      }
      if (typeof region.id !== 'string' || !SLUG.test(region.id)) errors.push(`${at}.id 必须是 kebab-case 标识`);
      else if (regionIds.has(region.id)) errors.push(`${at}.id 重复：${region.id}`);
      else { regionIds.add(region.id); regionById.set(region.id, region); }
      if (typeof region.label !== 'string' || !region.label.trim()) errors.push(`${at}.label 不能为空`);
      if (typeof region.axis !== 'string' || !(SHELL_REGION_AXES as readonly string[]).includes(region.axis)) {
        errors.push(`${at}.axis 必须是 ${SHELL_REGION_AXES.join('/')}`);
      }
      if (region.scroll !== undefined && !(SHELL_REGION_SCROLLS as readonly string[]).includes(region.scroll as string)) {
        errors.push(`${at}.scroll 必须是 ${SHELL_REGION_SCROLLS.join('/')}`);
      }
      if (region.sticky !== undefined && !(SHELL_REGION_STICKY_EDGES as readonly string[]).includes(region.sticky as string)) {
        errors.push(`${at}.sticky 必须是 ${SHELL_REGION_STICKY_EDGES.join('/')}`);
      }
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

  // 主内容区：应用只认这一个位置。所以它的三件事必须全平台一致，不给各套外壳自由发挥——
  // 否则换一套外壳，应用就要跟着改，所谓「放哪个内容区都对」就不成立。
  const mainCapability = slots?.main;
  if (isRecord(mainCapability)) {
    if (mainCapability.state !== 'provided') {
      errors.push('slots.main 必须是 provided：每套外壳都要有主内容区，应用才有地方渲染');
    } else if (isRecord(mainCapability.binding)) {
      const placementRegions = Object.values(mainCapability.binding)
        .filter(isRecord)
        .map((placement) => placement.region)
        .filter((region): region is string => typeof region === 'string');
      const distinct = [...new Set(placementRegions)];
      if (distinct.length > 1) {
        errors.push(`slots.main 在各断点上落到了不同的区（${distinct.join(' / ')}）：主内容区跨断点必须是同一个，应用不该感知断点`);
      }
      const mainRegion = distinct[0];
      const region = mainRegion === undefined ? undefined : regionById.get(mainRegion);
      if (mainRegion !== undefined && region === undefined) errors.push(`slots.main 落的区 ${mainRegion} 不在 regions 里`);
      if (region !== undefined) {
        const id = String(region.id);
        if (region.scroll !== 'region') errors.push(`主内容区 ${id} 必须声明 scroll=region：主内容区自己滚，否则换外壳后整页会跟着滚`);
        if (region.sticky !== undefined) errors.push(`主内容区 ${id} 不得声明 sticky：主内容区不该钉在边上`);
        if (region.safeArea === true) errors.push(`主内容区 ${id} 不得声明 safeArea：安全区由外壳边框负责，不该压到内容上`);
      }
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

/**
 * 取槽位的生效位置：先解析降级链。
 *
 * 不看断点——断点只改尺寸与形态，不改落区。要换落区就换一套布局档，别指望在同一个档里按屏宽挪。
 */
export function placementFor(layout: ShellLayoutDeclaration, slot: ShellSlotId): ShellSlotPlacement | null {
  const resolved = resolveShellSlotIn(layout, slot);
  if (resolved.resolvedSlot === null) return null;
  const binding = layout.slots[resolved.resolvedSlot]?.binding;
  if (!binding) return null;
  const placement = binding.default;
  return { ...placement, order: placement.order ?? SHELL_SLOT_PRECEDENCE[resolved.resolvedSlot] };
}

export interface ShellRegionSlotEntry {
  slot: ShellSlotId;
  resolvedSlot: ShellSlotId;
  region: string;
  order: number;
}

/** 物理区域实际承接的槽位清单（按 order / 词典顺序排序），供布局适配器装配。 */
export function slotsInRegion(layout: ShellLayoutDeclaration, regionId: string): ShellRegionSlotEntry[] {
  const entries: Array<ShellRegionSlotEntry & { rank: number }> = [];
  SHELL_SLOT_DEFINITIONS.forEach((definition, index) => {
    const resolved = resolveShellSlotIn(layout, definition.id);
    // 显式降级槽位复用目标槽位的绑定，不重复占一个渲染位。
    if (resolved.resolvedSlot !== definition.id) return;
    const placement = placementFor(layout, definition.id);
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