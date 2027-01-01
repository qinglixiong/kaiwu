/**
 * 分区外壳模型：把「外壳 + 选定的布局算法 + 断点」变成一份可直接渲染的格子清单。
 *
 * 纯数据、不碰 DOM、不读全局，React / Vue 绑定都从这里取同一份模型。
 * 切换算法只换 algorithmId，切换外壳只换 layout，业务页面与绑定代码都不改。
 */

import {
  SHELL_SLOT_PRECEDENCE,
  presentationFor,
  slotSectionOf,
  type ShellBreakpoint,
  type ShellSlotId,
  type ShellSlotCapability,
  type ShellSlotMountMode,
  type ShellSlotSection,
  type ShellSurface,
  type ShellContainerPosition,
} from '../../../../../public/contracts/shell-slots/src/index.ts';
import type { ShellLayoutAlgorithm } from '../../../../../public/contracts/shell-layout/src/index.ts';
import type { PartitionLayout, PartitionRegionSpec } from './declaration.ts';
import { algorithmOfLayout } from './declaration.ts';
import { bindingsFor, declarationFor } from './binding-rules.ts';
import { containerPositionOf, densityAt, regionCss, regionCssClass, regionTrackBudget, resolvePartitionGrid } from './geometry.ts';

export interface PartitionSlotEntry {
  readonly id: string;
  readonly presentation: string;
  readonly order: number;
  /** 按哪种方式挂载：就地展开 / 收成入口走承载位 / 让位。 */
  readonly mount: ShellSlotMountMode;
  /** mount 为 trigger 时用的承载位。 */
  readonly surface?: ShellSurface;
  /** 区内段位：区首 / 主体 / 区尾，由契约的段位表决定，不由形状自己摆。 */
  readonly section: ShellSlotSection;
}

export interface PartitionCell {
  readonly regionId: string;
  readonly label: string;
  /** 区的走向：竖条或横带。渲染只按这个事实排版，不问它是侧栏还是顶栏。 */
  readonly axis: PartitionRegionSpec['axis'];
  /** 整页滚时钉哪一边；缺省随页滚走。 */
  readonly sticky?: PartitionRegionSpec['sticky'];
  /** 由区实际宽度派生的密度档，不是声明出来的。 */
  readonly density: string;
  readonly className: string;
  /** 区内联样式：滚动归属、粘附、安全区。与几何同源，不另写一份 CSS。 */
  readonly regionCss: string;
  readonly slots: readonly PartitionSlotEntry[];
}

export interface PartitionShellModel {
  readonly layoutId: string;
  readonly algorithmId: string;
  readonly title: string;
  readonly breakpoint: ShellBreakpoint;
  readonly style: string;
  readonly cells: readonly PartitionCell[];
  /** 窄屏被摘出栅格、改由承载位承接的区域。 */
  readonly drawers: readonly PartitionCell[];
  /** 浮层槽位：不占格子，覆盖在内容之上。 */
  readonly floating: readonly PartitionSlotEntry[];
}

function resolveSlotEntry(
  slot: string,
  region: PartitionRegionSpec,
  budget: { readonly width: number; readonly height: number },
  floating = false,
  sharesWithMain = false,
  preferred?: string,
  position?: ShellContainerPosition,
): PartitionSlotEntry {
  if (floating) {
    // 浮层是承载位、不是容器：它借某个区的坐标系，但整块覆盖、不参与那个区的排版，
    // 所以不走进「按区宽高挑形态」的判定——它只有一种长相，也不会因为区变窄而换形。
    return {
      id: slot,
      presentation: 'floating-layer',
      order: SHELL_SLOT_PRECEDENCE[slot as ShellSlotId] ?? 0,
      mount: 'yield',
      section: slotSectionOf(slot, region.axis),
    };
  }
  const resolution = presentationFor(slot as ShellSlotId, region.axis, budget, position, {
    sharesWithMain,
    ...(preferred === undefined ? {} : { preferred }),
  });
  return {
    id: slot,
    presentation: resolution.presentation,
    order: SHELL_SLOT_PRECEDENCE[slot as ShellSlotId] ?? 0,
    mount: resolution.mount,
    ...(resolution.surface === undefined ? {} : { surface: resolution.surface }),
    section: slotSectionOf(slot, region.axis),
  };
}

function cellOf(
  layout: PartitionLayout,
  algorithm: ShellLayoutAlgorithm,
  region: PartitionRegionSpec,
  breakpoint: ShellBreakpoint,
  byRegion: ReadonlyMap<string, readonly { id: string; order: number; presentation?: string }[]>,
): PartitionCell {
  // 区的可用空间取自算法的轨道：fixed 轨道是精确像素（侧栏 232 就是 232），
  // flex 轨道按该断点的基准视口求出实际分配。密度与形态都由这个宽度派生。
  const budget = regionTrackBudget(layout, algorithm, region.id, breakpoint);
  // 序位是这一档的布局事实：同一个区在不同档可能落在文档流的首位或中间，所以按档算，不缓存到区上。
  const position = containerPositionOf(layout, algorithm, region.id, breakpoint);
  const regionSlots = byRegion.get(region.id) ?? [];
  // 这个区里除了主内容还塞了别的东西吗？塞了就都不许占位，只能收成入口——主内容区不被分走一寸。
  const sharesWithMain = regionSlots.some((slot) => slot.id === 'main');
  const slots = [...regionSlots]
    .map((slot) => ({
      ...resolveSlotEntry(slot.id, region, budget, false, sharesWithMain, slot.presentation, position),
      order: slot.order,
    }))
    .sort((left, right) => left.order - right.order);
  return {
    regionId: region.id,
    label: region.label,
    axis: region.axis,
    ...(region.sticky === undefined ? {} : { sticky: region.sticky }),
    density: densityAt(layout, algorithm, region.id, breakpoint),
    className: regionCssClass(region.id),
    regionCss: regionCss(region, densityAt(layout, algorithm, region.id, breakpoint), breakpoint),
    slots,
  };
}

export function createPartitionModel(
  layout: PartitionLayout,
  breakpoint: ShellBreakpoint = 'desktop',
  algorithmId: string = layout.defaultLayout,
): PartitionShellModel {
  const algorithm = algorithmOfLayout(layout, algorithmId);
  const resolved = resolvePartitionGrid(layout, algorithm, breakpoint);
  // 一套外壳可以挂多套布局：每套只用到其中几个容器位。这里把视角收窄成本次真正出现的区，
  // 否则槽位会被绑到这套布局根本没画的容器上、整块消失。指向未出现容器的声明失效，退回推导。
  const used = new Set<string>([...resolved.visibleRegions, ...resolved.drawerRegions]);
  const inUse = (capability: ShellSlotCapability | undefined): boolean => {
    const region = capability?.binding?.default?.region;
    return region === undefined || used.has(region);
  };
  const scoped: PartitionLayout = used.size === 0 || used.size === layout.regions.length
    ? layout
    : {
        ...layout,
        regions: layout.regions.filter((region) => used.has(region.id)),
        slots: Object.fromEntries(Object.entries(layout.slots).filter(([, capability]) => inUse(capability))),
        // 档级覆盖同样要按本档出现的容器收窄：指向这套布局没画的容器的覆盖失效，退回族级与推导。
        layoutSlots: Object.fromEntries(Object.entries(layout.layoutSlots ?? {}).map(([id, override]) => [
          id,
          Object.fromEntries(Object.entries(override).filter(([, capability]) => inUse(capability))),
        ])),
      };
  const capabilities = bindingsFor(scoped, algorithm.id);
  const regionById = new Map(scoped.regions.map((region) => [region.id, region]));
  const byRegion = new Map<string, { id: string; order: number; presentation?: string }[]>();
  const floating: PartitionSlotEntry[] = [];
  for (const [id, capability] of Object.entries(capabilities)) {
    const placement = capability.binding?.default;
    if (!placement) continue;
    const region = regionById.get(placement.region);
    if (region === undefined) continue;
    // 浮层不占格子：槽位自己声明了浮层锚点，就整块覆盖在它借坐标系的区之上。
    // 判定看槽位的锚点而不是区角色——外壳里根本没有「浮层区」，浮层本来就不进栅格。
    if (placement.anchor === 'overlay') {
      floating.push(resolveSlotEntry(id, region, { width: Number.MAX_SAFE_INTEGER, height: Number.MAX_SAFE_INTEGER }, true));
      continue;
    }
    const order = placement.order ?? SHELL_SLOT_PRECEDENCE[id as ShellSlotId] ?? 0;
    const bucket = byRegion.get(placement.region) ?? [];
    bucket.push({ id, order, ...(placement.presentation === undefined ? {} : { presentation: placement.presentation }) });
    byRegion.set(placement.region, bucket);
  }
  const pick = (id: string): PartitionCell | undefined => {
    const region = regionById.get(id);
    return region ? cellOf(scoped, algorithm, region, breakpoint, byRegion) : undefined;
  };
  return {
    layoutId: layout.id,
    algorithmId: algorithm.id,
    title: layout.title,
    breakpoint,
    style: resolved.style,
    cells: resolved.visibleRegions.map(pick).filter((cell): cell is PartitionCell => cell !== undefined),
    drawers: resolved.drawerRegions.map(pick).filter((cell): cell is PartitionCell => cell !== undefined),
    floating,
  };
}

/** 供外壳契约校验用的完整声明（`kaiwu.shell-slots/4`）。 */
export function shellDeclarationOf(layout: PartitionLayout, version = '0.1.0') {
  return declarationFor(layout, version);
}
