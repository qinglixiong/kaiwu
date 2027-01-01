/**
 * 槽位求值：一次算出「每个槽位落在哪个容器、用了什么形态、排除了谁、为什么」。
 *
 * 两件事分开做，顺序固定：先定落区（读声明：档级 > 族级 > 推导），再定形态（读契约判定）。
 * 这里不另写一套规则——判定仍在契约的 `presentationChoiceFor` 里，本模块只负责组装与记因。
 */

import {
  presentationChoiceFor,
  type ShellBreakpoint,
  type ShellCapabilityGrant,
  type ShellSlotCapabilityRequirement,
  type ShellSlotId,
  type ShellSlotMountMode,
  type ShellSurface,
} from '../../../../../public/contracts/shell-slots/src/index.ts';
import { bindingsFor } from './binding-rules.ts';
import { algorithmOfLayout, type PartitionLayout } from './declaration.ts';
import { containerPositionOf, regionTrackBudget, resolvePartitionGrid } from './geometry.ts';

/** 落区从哪来：档级覆盖 / 族级声明 / 按容器推导。 */
export type ShellPlacementSource = 'layout' | 'family' | 'derived';

export interface SlotEvaluation {
  readonly slot: string;
  readonly region: string;
  readonly placementSource: ShellPlacementSource;
  readonly presentation: string;
  readonly mount: ShellSlotMountMode;
  readonly surface?: ShellSurface;
  /** 每个没被选中的形态及原因，界面回答「为什么不是另一种样子」时直接读这里。 */
  readonly rejected: readonly { readonly id: string; readonly reason: string }[];
  /** 一个都放不下、被迫收进承载位。 */
  readonly forced: boolean;
  /** 应用授权放弃的某项能力，以及授权让它退到的形态；没走授权降级时为空。 */
  readonly granted?: readonly ShellCapabilityGrant[];
}

/**
 * 算一套外壳在某个布局档、某个断点下的全部槽位结论。
 * 纯函数：只读声明与几何，不读浏览器，所以服务端预渲染与预览页拿到的是同一份。
 */
export function evaluateSlots(
  layout: PartitionLayout,
  breakpoint: ShellBreakpoint = 'desktop',
  algorithmId: string = layout.defaultLayout,
  requirements?: Readonly<Partial<Record<ShellSlotId, ShellSlotCapabilityRequirement>>>,
): readonly SlotEvaluation[] {
  const algorithm = algorithmOfLayout(layout, algorithmId);
  const capabilities = bindingsFor(layout, algorithm.id);
  const regionById = new Map(layout.regions.map((region) => [region.id, region]));
  const perLayout = layout.layoutSlots?.[algorithm.id] ?? {};
  const family = layout.slots ?? {};
  // 主内容落在哪个区，那个区里其它槽位就不许占位——与装配同一条规则，判定仍在一处。
  const mainRegion = capabilities.main?.binding?.default?.region;
  // 只算这一档真画出来的容器：声明指向本档没画的区，那一条在本档不存在（与装配同口径）。
  const resolved = resolvePartitionGrid(layout, algorithm, breakpoint);
  const used = new Set<string>([...resolved.visibleRegions, ...resolved.drawerRegions]);
  const out: SlotEvaluation[] = [];
  for (const [slot, capability] of Object.entries(capabilities)) {
    const placement = capability.binding?.default;
    if (placement === undefined) continue;
    const region = regionById.get(placement.region);
    if (region === undefined || !used.has(region.id)) continue;
    const placementSource: ShellPlacementSource = perLayout[slot] !== undefined
      ? 'layout'
      : family[slot] !== undefined ? 'family' : 'derived';
    // 浮层借某个区的坐标系、整块覆盖，不参与按宽高挑形态：它只有一种长相。
    if (placement.anchor === 'overlay') {
      out.push({ slot, region: region.id, placementSource, presentation: 'floating-layer', mount: 'yield', rejected: [], forced: false });
      continue;
    }
    const budget = regionTrackBudget(layout, algorithm, region.id, breakpoint);
    const requirement = requirements?.[slot as ShellSlotId];
    const position = containerPositionOf(layout, algorithm, region.id, breakpoint);
    const choice = presentationChoiceFor(slot as never, region.axis, budget, position, {
      sharesWithMain: mainRegion === region.id,
      ...(requirement?.requires === undefined ? {} : { requires: requirement.requires }),
      ...(requirement?.allow === undefined ? {} : { allow: requirement.allow }),
    });
    out.push({
      slot,
      region: region.id,
      placementSource,
      presentation: choice.resolution.presentation,
      mount: choice.resolution.mount,
      ...(choice.resolution.surface === undefined ? {} : { surface: choice.resolution.surface }),
      rejected: choice.rejected,
      forced: choice.forced,
      ...(choice.granted === undefined ? {} : { granted: choice.granted }),
    });
  }
  return out.sort((left, right) => left.slot.localeCompare(right.slot));
}
