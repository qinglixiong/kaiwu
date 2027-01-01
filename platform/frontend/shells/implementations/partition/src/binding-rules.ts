/**
 * 每档的槽位清单与能力事实。
 *
 * 落区不再推导：`layouts/<id>.json` 的 `containers` 就是这一档的落区声明，这里只做两件事——
 * 把「这一档到底有没有这个槽位」说清楚，和从容器集合派生这套壳具备哪些**能力**（收放、抽屉、页签）。
 *
 * 推导退出历史的原因：按「有没有竖条、有几条带」去猜槽位落哪，等于在代码里藏一份没人写过的声明；
 * 换成声明之后，把搜索从菜单栏挪到工具栏就是改一个数组位置，不需要改任何规则。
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
import { algorithmOfLayout } from './declaration.ts';

/**
 * 某一档真正生效的槽位表：档里列了的按档，没列的**这一档就没有**（不是「回落到别处」）。
 *
 * 这是求值、诊断、装配共用的唯一入口：三处各算一次就会出现三个答案，
 * 而「这一档到底放不放得下这个槽位」必须只有一个答案。
 */
export function bindingsFor(
  layout: PartitionLayout,
  algorithmId: string = layout.defaultLayout,
): Readonly<Record<ShellSlotId, ShellSlotCapability>> {
  const declared = layout.layoutSlots[algorithmId];
  if (declared === undefined) throw new Error(`外壳 ${layout.id} 没有算法 ${algorithmId} 的落区声明`);
  const slots: Partial<Record<ShellSlotId, ShellSlotCapability>> = {};
  for (const slot of SHELL_SLOT_IDS) {
    slots[slot] = declared[slot] ?? { state: 'unsupported' };
  }
  return slots as Record<ShellSlotId, ShellSlotCapability>;
}

/** 这一档的主内容区 id：由布局档自己声明，不按面积猜。 */
function mainContainerOf(layout: PartitionLayout, algorithmId: string = layout.defaultLayout): string {
  return algorithmOfLayout(layout, algorithmId).mainContainer;
}

function indexRegions(layout: PartitionLayout, algorithmId: string = layout.defaultLayout): {
  readonly content: () => PartitionRegionSpec | undefined;
  readonly sideBar: () => PartitionRegionSpec | undefined;
  readonly topBands: () => readonly PartitionRegionSpec[];
  readonly bottomBand: () => PartitionRegionSpec | undefined;
} {
  const contentId = mainContainerOf(layout, algorithmId);
  const rows = layout.regions.filter((region) => region.axis === 'row');
  const pinnedTop = rows.filter((region) => region.sticky === 'top');
  const topBands = pinnedTop.length > 0 ? pinnedTop : rows;
  return {
    content: () => layout.regions.find((region) => region.id === contentId),
    // 竖条区只算「副区」：主内容区同样是 column，但它是业务落点，不是可以收放的侧栏。
    sideBar: () => layout.regions.find((region) => region.axis === 'column' && region.id !== contentId),
    topBands: () => topBands,
    bottomBand: () => rows.find((region) => region.sticky === 'bottom'),
  };
}

/** 能力声明：有侧区就能收放，声明了抽屉承载位就有抽屉，有页签带才声明页签。 */
export function featuresFor(layout: PartitionLayout, algorithmId: string = layout.defaultLayout): Readonly<Record<ShellFeatureId, ShellFeatureCapability>> {
  const index = indexRegions(layout, algorithmId);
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

/**
 * 合成一份可交给外壳契约校验的完整声明（`kaiwu.shell-slots/5`，某一档的合并视图）。
 *
 * 这一档里没有的槽位一律 `unsupported`——合并视图只描述「这一档有什么」，
 * 外壳层「能力上支持」不等于这一档会摆出来。
 */
export function declarationFor(layout: PartitionLayout, version: string, algorithmId: string = layout.defaultLayout): ShellLayoutDeclaration {
  const bindings = bindingsFor(layout, algorithmId);
  return {
    schema: 'kaiwu.shell-slots/5',
    layout: layout.id,
    version,
    title: layout.title,
    description: layout.summary,
    adapter: 'native',
    regions: layout.regions,
    slots: bindings,
    features: featuresFor(layout, algorithmId),
    layouts: layout.layouts.map((algorithm) => algorithm.id),
    defaultLayout: layout.defaultLayout,
    ...(Object.keys(layout.surfaces).length === 0 ? {} : { surfaces: layout.surfaces }),
  };
}
