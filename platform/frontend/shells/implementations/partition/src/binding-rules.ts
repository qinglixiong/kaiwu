/**
 * 槽位落区与呈现形态的推导规则。
 *
 * 一条布局只声明区域集合，槽位绑定按区域集合推出来：同一个语义槽位在侧区是导航树、
 * 在底带是图标条、在顶带是按钮加浮层——形态由区域能给出的空间形状决定，不由布局另写一遍。
 * 这样 13 种布局共用一套绑定规则，任一布局都不会漏掉某个槽位。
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

interface RegionIndex {
  readonly byRole: (role: PartitionRegionSpec['role']) => PartitionRegionSpec | undefined;
  /** 同角色可多次出现（双底带、三层上带）；给偏好 id 时优先取它。 */
  readonly pick: (role: PartitionRegionSpec['role'], preferredId?: string) => PartitionRegionSpec | undefined;
  readonly has: (role: PartitionRegionSpec['role']) => boolean;
}

function indexRegions(layout: PartitionLayout): RegionIndex {
  const first = (role: PartitionRegionSpec['role']): PartitionRegionSpec | undefined =>
    layout.regions.find((region) => region.role === role);
  const pick = (role: PartitionRegionSpec['role'], preferredId?: string): PartitionRegionSpec | undefined =>
    (preferredId === undefined ? undefined : layout.regions.find((region) => region.role === role && region.id === preferredId))
    ?? first(role);
  return { byRole: first, pick, has: (role) => first(role) !== undefined };
}

/** 锚点是语义槽位标记（默认等于槽位 id），不是呈现形态名——形态由 presentation 单独表达。 */
function provided(slot: ShellSlotId, region: string, presentation: string, order: number): ShellSlotCapability {
  return { state: 'provided', binding: { default: { region, presentation, order, anchor: slot } } };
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
 */
function primaryNavPlacement(index: RegionIndex): { region: string; presentation: string } | undefined {
  const side = index.byRole('side');
  const footer = index.pick('footer', 'footer');
  const header = index.byRole('header');
  const content = index.byRole('content');
  if (side) return { region: side.id, presentation: 'side-nav-tree' };
  if (footer) return { region: footer.id, presentation: 'bottom-nav-icons' };
  if (header) return { region: header.id, presentation: 'header-nav-button' };
  if (content) return { region: content.id, presentation: 'nav-button' };
  return undefined;
}

/** 品牌与账号优先顶带；没有顶带时落侧区；连侧区都没有就浮在内容区。 */
function anchorPlacement(
  index: RegionIndex,
  presentation: string,
): { region: string; presentation: string } | undefined {
  const header = index.byRole('header');
  const side = index.byRole('side');
  const content = index.byRole('content');
  const target = header ?? side ?? content;
  return target ? { region: target.id, presentation } : undefined;
}

/** 按区域集合推导 16 个语义槽位的完整绑定；`undefined` 表示该布局连内容区都没有（声明非法）。 */
export function bindingsFor(layout: PartitionLayout): Readonly<Record<ShellSlotId, ShellSlotCapability>> {
  const index = indexRegions(layout);
  const content = index.byRole('content');
  const tabs = index.byRole('tabs');
  const footer = index.pick('footer', 'footer');
  const nav = primaryNavPlacement(index);
  // 品牌标记并进项目切换器，是平台既定口径：品牌不单独占一块空间，13 种布局一致。
  const account = anchorPlacement(index, 'account-menu');

  const slots: Partial<Record<ShellSlotId, ShellSlotCapability>> = {};

  if (content) {
    slots.main = provided('main', content.id, 'main-content', 10);
    slots['page-header'] = provided('page-header', content.id, 'page-header', 20);
    // 浮层不占 grid 格子，落点取顶带优先、其次侧区，实际渲染为覆盖层。
    slots.overlay = provided('overlay', (index.byRole('header') ?? index.byRole('side') ?? content).id, 'floating-layer', 90);
  }
  slots.brand = degradedTo('project-switcher');
  if (account) slots['user-menu'] = provided('user-menu', account.region, account.presentation, 40);
  // 全局搜索与帮助、设置都优先顶带；没有顶带的窄形态就地并进更靠外的入口，不各自造一条带。
  slots.search = index.has('header')
    ? provided('search', index.byRole('header')!.id, 'search-field', 45)
    : degradedTo('primary-nav', 'inline');
  slots.help = index.has('header')
    ? provided('help', index.byRole('header')!.id, 'help-menu', 65)
    : degradedTo('user-menu', 'inline');
  slots.settings = index.has('header')
    ? provided('settings', index.byRole('header')!.id, 'settings-entry', 68)
    : degradedTo('user-menu', 'inline');
  slots.notifications = index.has('header')
    ? provided('notifications', index.byRole('header')!.id, 'notifications-bell', 50)
    : degradedTo('user-menu');
  // 顶栏动作带：有顶带就落在第一条顶带的动作位，没有顶带时并进页头动作区。
  slots.topbar = index.has('header')
    ? provided('topbar', index.byRole('header')!.id, 'top-actions', 55)
    : degradedTo('page-header', 'inline');
  if (nav) {
    slots['primary-nav'] = provided('primary-nav', nav.region, nav.presentation, 60);
    slots['project-switcher'] = provided('project-switcher', nav.region, 'project-switcher', 70);
  }
  // 二级导航只在有侧区时独立成块（侧栏的二级树）；落到顶带或底带的形态没有纵向空间，
  // 并进主导航就地展开，而不是硬塞进一条横向的带里。
  slots['secondary-nav'] = index.has('side')
    ? provided('secondary-nav', index.byRole('side')!.id, 'side-subnav', 62)
    : degradedTo('primary-nav', 'inline');
  slots.tabs = tabs ? provided('tabs', tabs.id, 'tab-strip', 80) : degradedTo('main', 'replace');
  slots.footer = footer ? provided('footer', footer.id, 'status-bar', 100) : unsupportedTo();
  // 详情栏只在某些页面出现，属页面布局的从区；外壳不占常驻副区。
  slots['detail-panel'] = unsupportedTo();

  const missing = SHELL_SLOT_IDS.filter((slot) => slots[slot] === undefined);
  if (missing.length > 0) {
    throw new Error(`布局 ${layout.id} 无法为槽位 ${missing.join('、')} 推出落点：缺少内容区声明`);
  }
  // 声明优先、推导兜底：形态自己写了槽位就用它（落区、呈现形态、区内顺序都以声明为准），
  // 没写的槽位才沿用上面的推导，所以同一件事不会在两处各写一份而互相矛盾。
  const declared = layout.slots ?? {};
  for (const slot of SHELL_SLOT_IDS) {
    const override = declared[slot];
    if (override !== undefined) slots[slot] = override;
  }
  return slots as Record<ShellSlotId, ShellSlotCapability>;
}

/** 能力声明：有侧区就能收放，有抽屉区域就有抽屉，有页签带才声明页签。 */
export function featuresFor(layout: PartitionLayout): Readonly<Record<ShellFeatureId, ShellFeatureCapability>> {
  const index = indexRegions(layout);
  const yes: ShellFeatureCapability = { state: 'provided' };
  const no: ShellFeatureCapability = { state: 'unsupported' };
  return {
    'rail-collapse': index.has('side') ? yes : no,
    drawer: (layout.drawerRegions?.length ?? 0) > 0 ? yes : no,
    tabs: index.has('tabs') ? yes : no,
    'project-switcher': yes,
    'right-overlay': yes,
    'bottom-status': index.has('footer') ? yes : no,
    'theme-toggle': yes,
    'dock-bar': no,
    'flush-layout': yes,
    'keyboard-shortcuts': yes,
    'motion-reduce': yes,
    'settings-center': yes,
  };
}

/** 合成一份可交给外壳契约校验的完整声明（`kaiwu.shell-slots/2`）。 */
export function declarationFor(layout: PartitionLayout, version: string): ShellLayoutDeclaration {
  return {
    schema: 'kaiwu.shell-slots/2',
    layout: layout.id,
    version,
    title: layout.title,
    description: layout.summary,
    adapter: 'native',
    regions: layout.regions,
    slots: bindingsFor(layout),
    features: featuresFor(layout),
  };
}
