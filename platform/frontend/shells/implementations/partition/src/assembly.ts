/**
 * 分区外壳模型：把「布局声明 + 断点」变成一份可直接渲染的格子清单。
 *
 * 纯数据、不碰 DOM、不读全局，React / Vue 绑定都从这里取同一份模型，
 * 所以切换布局只换 layoutId，业务页面与绑定代码都不改。
 */

import { SHELL_REGION_DENSITY_WIDTH_PX, SHELL_SLOT_PRECEDENCE, collapsePresentationFor, slotSectionOf, type ShellBreakpoint, type ShellSlotId, type ShellSlotSection } from '../../../../../public/contracts/shell-slots/src/index.ts';
import type { PartitionLayout, PartitionRegionSpec } from './declaration.ts';
import { bindingsFor, declarationFor } from './binding-rules.ts';
import { densityAt, regionCss, regionCssClass, resolvePartitionGrid } from './geometry.ts';

export interface PartitionSlotEntry {
  readonly id: string;
  readonly presentation: string;
  readonly order: number;
  /** 区内段位：区首 / 主体 / 区尾，由契约的段位表决定，不由形状自己摆。 */
  readonly section: ShellSlotSection;
}

export interface PartitionCell {
  readonly regionId: string;
  readonly label: string;
  readonly role: PartitionRegionSpec['role'];
  readonly density: PartitionRegionSpec['density'];
  readonly className: string;
  /** 区内联样式：滚动归属、粘附、安全区。与几何同源，不另写一份 CSS。 */
  readonly regionCss: string;
  readonly slots: readonly PartitionSlotEntry[];
}

export interface PartitionShellModel {
  readonly layoutId: string;
  readonly title: string;
  readonly breakpoint: ShellBreakpoint;
  readonly style: string;
  readonly cells: readonly PartitionCell[];
  /** 窄屏被摘出 grid、改由抽屉承载的区域。 */
  readonly drawers: readonly PartitionCell[];
  /** 浮层槽位：不占格子，覆盖在内容之上。 */
  readonly floating: readonly PartitionSlotEntry[];
}

function cellOf(
  layout: PartitionLayout,
  region: PartitionRegionSpec,
  breakpoint: ShellBreakpoint,
  byRegion: ReadonlyMap<string, readonly PartitionSlotEntry[]>,
): PartitionCell {
  const density = densityAt(layout, region.id, breakpoint) as PartitionRegionSpec['density'];
  // 区域密度档即可用宽度（regular 不限、compact 200、icon 48），换算后按收拢链求本档形态：
  // 声明给首选，区不够宽时逐档收拢，切布局与切窗口都走这一条，不各写一套。
  const densityWidth = SHELL_REGION_DENSITY_WIDTH_PX[density ?? 'regular'];
  const availableWidth = densityWidth === 0 ? Number.MAX_SAFE_INTEGER : densityWidth;
  const slots = [...(byRegion.get(region.id) ?? [])]
    .map((slot) => ({
      ...slot,
      presentation: collapsePresentationFor(slot.id as ShellSlotId, [region.id, region.role], availableWidth, slot.presentation),
      section: slotSectionOf(slot.id, region.role),
    }))
    .sort((left, right) => left.order - right.order);
  return {
    regionId: region.id,
    label: region.label,
    role: region.role,
    // 密度按断点算：折叠档命中就换成更紧的一档，槽位内容据此退化（导航成图标条）。
    density,
    className: regionCssClass(region.id),
    // 区自己的滚动 / 粘附 / 安全区：写在该区元素上，不新增全局 CSS 分支。
    regionCss: regionCss(region, breakpoint),
    slots,
  };
}

export function createPartitionModel(
  layout: PartitionLayout,
  breakpoint: ShellBreakpoint = 'desktop',
): PartitionShellModel {
  const resolved = resolvePartitionGrid(layout, breakpoint);
  const capabilities = bindingsFor(layout);
  const byRegion = new Map<string, PartitionSlotEntry[]>();
  const floating: PartitionSlotEntry[] = [];
  for (const [id, capability] of Object.entries(capabilities)) {
    const placement = capability.binding?.default;
    if (!placement) continue;
    const entry: PartitionSlotEntry = {
      id,
      presentation: placement.presentation,
      // 段位在入区时先按主体占位，`cellOf` 拿到区域角色后统一重算。
      section: 'body',
      // 区内次序不在形态声明里各写一遍：没写就用契约的统一次序兜底。
      order: placement.order ?? SHELL_SLOT_PRECEDENCE[id as ShellSlotId] ?? 0,
    };
    if (placement.presentation === 'floating-layer') {
      floating.push(entry);
      continue;
    }
    const bucket = byRegion.get(placement.region) ?? [];
    bucket.push(entry);
    byRegion.set(placement.region, bucket);
  }
  const regionById = new Map(layout.regions.map((region) => [region.id, region]));
  const pick = (id: string): PartitionCell | undefined => {
    const region = regionById.get(id);
    return region ? cellOf(layout, region, breakpoint, byRegion) : undefined;
  };
  return {
    layoutId: layout.id,
    title: layout.title,
    breakpoint,
    style: resolved.style,
    cells: resolved.visibleRegions.map(pick).filter((cell): cell is PartitionCell => cell !== undefined),
    drawers: resolved.drawerRegions.map(pick).filter((cell): cell is PartitionCell => cell !== undefined),
    floating,
  };
}

/** 供外壳契约校验用的完整声明（`kaiwu.shell-slots/2`）。 */
export function shellDeclarationOf(layout: PartitionLayout, version = '0.1.0') {
  return declarationFor(layout, version);
}
