/**
 * 分区外壳模型：把「布局声明 + 断点」变成一份可直接渲染的格子清单。
 *
 * 纯数据、不碰 DOM、不读全局，React / Vue 绑定都从这里取同一份模型，
 * 所以切换布局只换 layoutId，业务页面与绑定代码都不改。
 */

import { SHELL_SLOT_PRECEDENCE, type ShellBreakpoint, type ShellSlotId } from '../../../../../public/contracts/shell-slots/src/index.ts';
import type { PartitionLayout, PartitionRegionSpec } from './declaration.ts';
import { bindingsFor, declarationFor } from './binding-rules.ts';
import { regionCssClass, resolvePartitionGrid } from './geometry.ts';

export interface PartitionSlotEntry {
  readonly id: string;
  readonly presentation: string;
  readonly order: number;
}

export interface PartitionCell {
  readonly regionId: string;
  readonly label: string;
  readonly role: PartitionRegionSpec['role'];
  readonly density: PartitionRegionSpec['density'];
  readonly className: string;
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

function cellOf(region: PartitionRegionSpec, byRegion: ReadonlyMap<string, readonly PartitionSlotEntry[]>): PartitionCell {
  const slots = [...(byRegion.get(region.id) ?? [])].sort((left, right) => left.order - right.order);
  return {
    regionId: region.id,
    label: region.label,
    role: region.role,
    density: region.density,
    className: regionCssClass(region.id),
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
    return region ? cellOf(region, byRegion) : undefined;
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
