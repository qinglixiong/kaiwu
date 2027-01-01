/**
 * 槽位落区的推导规则。
 *
 * 一条外壳只声明区域集合，槽位落区按区域集合推出来，13 套外壳共用一套推导，任一外壳都不会漏掉某个槽位。
 * 这里只推「落在哪个区」——**不推形态**。形态由区角色、区方向、区宽高在装配时算出来（`presentationFor`），
 * 所以同一份落区配上不同的布局算法会得到不同形态，不需要在推导里为每套算法各写一遍。
 */

import {
  SHELL_SLOT_IDS,
  type ShellFeatureCapability,
  type ShellFeatureId,
  type ShellLayoutDeclaration,
  type ShellSlotCapability,
  type ShellSlotId,
} from '../../../../../public/contracts/shell-slots/src/index.ts';
import type { PartitionLayout, PartitionRegionSpec } from './declaration.ts';

/**
 * 区索引只按物理事实找区：走向（竖条 / 横带）+ 是否钉边，不看区叫什么名字。
 * 外壳不说「这一块是侧栏、那一块是顶栏」，所以推导槽位落区时也只能问「有没有竖条、有几条带」。
 */
interface RegionIndex {
  /** 第一条竖条区：树、图标轨这类纵向槽位天然挂这里。 */
  readonly sideBar: () => PartitionRegionSpec | undefined;
  /** 钉上沿的横带，按声明顺序；一条都没钉住时退回所有横带。 */
  readonly topBands: () => readonly PartitionRegionSpec[];
  /** 第一条顶带。 */
  readonly topBand: () => PartitionRegionSpec | undefined;
  /** 钉下沿的横带。 */
  readonly bottomBand: () => PartitionRegionSpec | undefined;
  /** 不钉边的横带：主内容区。 */
  readonly plainBand: () => PartitionRegionSpec | undefined;
  /** 主内容区：声明里 main 落的区优先，没写才按「不钉边的横带」兜底。 */
  readonly content: () => PartitionRegionSpec | undefined;
}

function indexRegions(layout: PartitionLayout): RegionIndex {
  const rows = layout.regions.filter((region) => region.axis === 'row');
  const pinnedTop = rows.filter((region) => region.sticky === 'top');
  const topBands = pinnedTop.length > 0 ? pinnedTop : rows;
  const plainBand = (): PartitionRegionSpec | undefined => rows.find((region) => region.sticky === undefined);
  const declaredMain = layout.slots?.main;
  const declaredMainRegion = declaredMain?.state === 'provided' ? declaredMain.binding?.default?.region : undefined;
  const content = (): PartitionRegionSpec | undefined =>
    (declaredMainRegion === undefined ? undefined : layout.regions.find((region) => region.id === declaredMainRegion))
    ?? plainBand();
  return {
    // 竖条区只算「副区」。主内容区现在是纵向流（业务页面从上往下排），它同样是 column，
    // 但它是业务落点，不是可以收放的侧栏——把它算成侧栏会让单区外壳凭空多出「导航可收放」能力。
    sideBar: () => layout.regions.find((region) => region.axis === 'column' && region.id !== content()?.id),
    topBands: () => topBands,
    topBand: () => topBands[0],
    bottomBand: () => rows.find((region) => region.sticky === 'bottom'),
    plainBand,
    content,
  };
}

/** 锚点是语义槽位标记（默认等于槽位 id），与形态无关；形态在装配时算。 */
function provided(slot: ShellSlotId, region: string, order: number): ShellSlotCapability {
  return { state: 'provided', binding: { default: { region, order, anchor: slot } } };
}

function degradedTo(target: ShellSlotId, mode: 'inline' | 'replace' = 'replace'): ShellSlotCapability {
  return { state: 'degraded', degradation: { target, mode } };
}

/** 契约口径：`unsupported` 不得声明 degradation，只有 `degraded` 才带降级目标。 */
function unsupportedTo(): ShellSlotCapability {
  return { state: 'unsupported' };
}

/**
 * 主导航的落区优先级：侧区 > 底带 > 顶带 > 内容。
 * 底带优先于顶带，是因为带底带的布局就是「底部导航」形态，导航本来就该落在那条带上。
 * 落到哪里只决定它贴在壳的哪一面，具体长成树、图标轨还是入口按钮由那一面的宽高算。
 */
function primaryNavRegion(index: RegionIndex): string | undefined {
  // 一个副区都没有的单区外壳，只能把导航放进主内容区里的承载位（入口按钮 + 浮层）。
  return (index.sideBar() ?? index.bottomBand() ?? index.topBand() ?? index.plainBand() ?? index.content())?.id;
}

/** 品牌与账号优先顶带；没有顶带时落侧区；连侧区都没有就浮在内容区。 */
function anchorRegion(index: RegionIndex): string | undefined {
  return (index.topBand() ?? index.sideBar() ?? index.plainBand() ?? index.content())?.id;
}

/**
 * 按区域集合推导 16 个语义槽位的完整落区；`undefined` 表示该外壳连内容区都没有（声明非法）。
 *
 * 声明优先级：**档级 `layoutSlots[algorithmId]` > 族级 `slots` > 推导**。
 * 档级必须能覆盖族级，因为同一族不同档的容器身份本就不同：驾驶舱的侧栏装树，
 * VS Code 档的图标条只装一级入口、树落到旁边的侧栏——一族一份声明表达不了这件事。
 */
export function bindingsFor(
  layout: PartitionLayout,
  algorithmId: string = layout.defaultLayout,
): Readonly<Record<ShellSlotId, ShellSlotCapability>> {
  const index = indexRegions(layout);
  const content = index.content();
  const footer = index.bottomBand();
  const navRegion = primaryNavRegion(index);
  // 品牌标记并进项目切换器，是平台既定口径：品牌不单独占一块空间，13 套外壳一致。
  const accountRegion = anchorRegion(index);

  const slots: Partial<Record<ShellSlotId, ShellSlotCapability>> = {};

  if (content) {
    slots.main = provided('main', content.id, 10);
    slots['page-header'] = provided('page-header', content.id, 20);
    // 浮层不占 grid 格子，落点取顶带优先、其次侧区，实际渲染为覆盖层。
    slots.overlay = provided('overlay', anchorRegion(index) ?? content.id, 90);
  }
  slots.brand = degradedTo('project-switcher');
  if (accountRegion) slots['user-menu'] = provided('user-menu', accountRegion, 40);
  // 全局搜索与帮助、设置都优先顶带；没有顶带的窄形态就地并进更靠外的入口，不各自造一条带。
  slots.search = index.topBand() !== undefined
    ? provided('search', index.topBand()!.id, 45)
    : degradedTo('primary-nav', 'inline');
  slots.help = index.topBand() !== undefined
    ? provided('help', index.topBand()!.id, 65)
    : degradedTo('user-menu', 'inline');
  slots.settings = index.topBand() !== undefined
    ? provided('settings', index.topBand()!.id, 68)
    : degradedTo('user-menu', 'inline');
  slots.notifications = index.topBand() !== undefined
    ? provided('notifications', index.topBand()!.id, 50)
    : degradedTo('user-menu');
  // 顶栏动作带：有顶带就落在第一条顶带的动作位，没有顶带时并进页头动作区。
  slots.topbar = index.topBand() !== undefined
    ? provided('topbar', index.topBand()!.id, 55)
    : degradedTo('page-header', 'inline');
  if (navRegion) {
    slots['primary-nav'] = provided('primary-nav', navRegion, 60);
    slots['project-switcher'] = provided('project-switcher', navRegion, 70);
  }
  // 二级导航只在有侧区时独立成块（侧栏的二级树）；落到顶带或底带的形态没有纵向空间，
  // 并进主导航就地展开，而不是硬塞进一条横向的带里。
  slots['secondary-nav'] = index.sideBar() !== undefined
    ? provided('secondary-nav', index.sideBar()!.id, 62)
    : degradedTo('primary-nav', 'inline');
  slots.tabs = index.topBands().length > 1 ? provided('tabs', index.topBands()[1]!.id, 80) : degradedTo('main', 'replace');
  slots.footer = footer ? provided('footer', footer.id, 100) : unsupportedTo();
  // 详情栏只在某些页面出现，属页面布局的从区；外壳不占常驻副区。
  slots['detail-panel'] = unsupportedTo();

  const missing = SHELL_SLOT_IDS.filter((slot) => slots[slot] === undefined);
  if (missing.length > 0) {
    throw new Error(`外壳 ${layout.id} 无法为槽位 ${missing.join('、')} 推出落点：缺少内容区声明`);
  }
  // 声明优先、推导兜底：档级覆盖 > 族级声明 > 推导。
  // 只写差异就不会有两处各写一份而互相矛盾：档里没写的槽位自动继承族级。
  const declared = layout.slots ?? {};
  const perLayout = layout.layoutSlots?.[algorithmId] ?? {};
  for (const slot of SHELL_SLOT_IDS) {
    const override = perLayout[slot] ?? declared[slot];
    if (override !== undefined) slots[slot] = override;
  }
  return slots as Record<ShellSlotId, ShellSlotCapability>;
}

/** 能力声明：有侧区就能收放，声明了抽屉承载位就有抽屉，有页签带才声明页签。 */
export function featuresFor(layout: PartitionLayout): Readonly<Record<ShellFeatureId, ShellFeatureCapability>> {
  const index = indexRegions(layout);
  const yes: ShellFeatureCapability = { state: 'provided' };
  const no: ShellFeatureCapability = { state: 'unsupported' };
  return {
    'rail-collapse': index.sideBar() !== undefined ? yes : no,
    drawer: (layout.surfaces.drawer?.length ?? 0) > 0 ? yes : no,
    tabs: index.topBands().length > 1 ? yes : no,
    'project-switcher': yes,
    'right-overlay': yes,
    'bottom-status': index.bottomBand() !== undefined ? yes : no,
    'theme-toggle': yes,
    'dock-bar': no,
    'flush-layout': yes,
    'keyboard-shortcuts': yes,
    'motion-reduce': yes,
    'settings-center': yes,
  };
}

/** 合成一份可交给外壳契约校验的完整声明（`kaiwu.shell-slots/4`）。 */
export function declarationFor(layout: PartitionLayout, version: string): ShellLayoutDeclaration {
  return {
    schema: 'kaiwu.shell-slots/4',
    layout: layout.id,
    version,
    title: layout.title,
    description: layout.summary,
    adapter: 'native',
    regions: layout.regions,
    slots: bindingsFor(layout),
    features: featuresFor(layout),
    layouts: layout.layouts.map((algorithm) => algorithm.id),
    defaultLayout: layout.defaultLayout,
    ...(Object.keys(layout.surfaces).length === 0 ? {} : { surfaces: layout.surfaces }),
  };
}
