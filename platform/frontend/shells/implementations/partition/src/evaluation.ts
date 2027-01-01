/**
 * 槽位求值：一次算出「每个槽位落在哪个容器、用了什么形态、排在第几、排除了谁、为什么」。
 *
 * 两件事分开做，顺序固定：先定落区（读声明：档级 > 族级 > 推导），再定形态（读契约判定）。
 * 这里不另写一套规则——判定仍在契约的 `presentationChoiceFor` 里，本模块只负责组装与记因。
 *
 * **这是槽位结论的唯一入口**：装配（`createPartitionModel`）、预览页、资产总览都读这里的结果，
 * 谁都不许另写一遍形态挑选或落区规则。诊断器（`diagnosis.ts`）也只经 `choiceContextFor` 与
 * `resolveChoice` 复用同一份组装，不自己决定哪些候选留下。
 */

import {
  SHELL_SLOT_PRECEDENCE,
  presentationChoiceFor,
  slotSectionOf,
  type ShellBreakpoint,
  type ShellCapabilityGrant,
  type ShellCapabilityId,
  type ShellContainerPosition,
  type ShellPresentationChoice,
  type ShellRegionAxis,
  type ShellSlotBudget,
  type ShellSlotCapability,
  type ShellSlotCapabilityRequirement,
  type ShellSlotId,
  type ShellSlotMountMode,
  type ShellSlotPlacement,
  type ShellSlotSection,
  type ShellSurface,
} from '../../../../../public/contracts/shell-slots/src/index.ts';
import type { ShellLayoutAlgorithm } from '../../../../../public/contracts/shell-layout/src/index.ts';
import { bindingsFor } from './binding-rules.ts';
import { algorithmOfLayout, type PartitionLayout, type PartitionRegionSpec } from './declaration.ts';
import { containerPositionOf, regionTrackBudget, resolvePartitionGrid } from './geometry.ts';

/** 落区从哪来：档级覆盖 / 族级声明 / 按容器推导。 */
export type ShellPlacementSource = 'layout' | 'family' | 'derived';

/**
 * 某一档真正生效的落区声明：断点覆盖优先，没写就回落 `binding.default`。
 *
 * 契约里 `binding.desktop/tablet/mobile` 是对 default 的**字段级覆盖**（区必填，`anchor`、`presentation`
 * 可省），所以合并而不是整块替换：只写 `region` 的覆盖不会把锚点丢掉。
 *
 * 这是落区唯一的读取口径：求值、诊断探针、替代落区、主内容区定位都读它。
 * 谁直接读 `binding.default`，谁就在断点覆盖生效时给出与别处不同的答案。
 */
export function placementAt(
  capability: ShellSlotCapability | undefined,
  breakpoint: ShellBreakpoint,
): ShellSlotPlacement | undefined {
  const binding = capability?.binding;
  if (binding === undefined) return undefined;
  const override = binding[breakpoint];
  return override === undefined ? binding.default : { ...binding.default, ...override };
}

export interface SlotEvaluation {
  readonly slot: string;
  readonly region: string;
  readonly placementSource: ShellPlacementSource;
  readonly presentation: string;
  readonly mount: ShellSlotMountMode;
  readonly surface?: ShellSurface;
  /** 区内段位与先后：渲染只按这两个事实摆，不自己重排。 */
  readonly section: ShellSlotSection;
  readonly order: number;
  /** 浮层借用某个区的坐标系、整块覆盖，不占格子也不参与按宽高挑形态。 */
  readonly floating: boolean;
  /** 每个没被选中的形态及原因，界面回答「为什么不是另一种样子」时直接读这里。 */
  readonly rejected: readonly { readonly id: string; readonly reason: string }[];
  /** 一个都放不下、被迫收进承载位。 */
  readonly forced: boolean;
  /** 应用授权放弃的某项能力，以及授权让它退到的形态；没走授权降级时为空。 */
  readonly granted?: readonly ShellCapabilityGrant[];
}

/** 本档真正画出来的容器：常驻区 + 收进承载位的区。 */
function usedRegions(layout: PartitionLayout, algorithmId: string, breakpoint: ShellBreakpoint): Set<string> {
  const algorithm = algorithmOfLayout(layout, algorithmId);
  const resolved = resolvePartitionGrid(layout, algorithm, breakpoint);
  return new Set<string>([...resolved.visibleRegions, ...resolved.drawerRegions]);
}

/**
 * 把外壳收窄成本档真正出现的容器。
 *
 * 一套外壳挂多套布局，每套只用到其中几个容器位。不收窄的话，槽位会被绑到这套布局根本没画的容器上，
 * 整块消失；指向未出现容器的声明也必须失效，否则「声明优先」会把槽位留在不存在的区里。
 *
 * 装配、求值、预览都用这一份收窄结果：三种消费者各收窄一次，就会出现三个答案。
 * 某一档连内容区都没画时，推导会在这里如实抛错（资产非法），不静默退回一个假落区。
 */
export function scopedLayoutFor(
  layout: PartitionLayout,
  algorithmId: string,
  breakpoint: ShellBreakpoint,
): PartitionLayout {
  const used = usedRegions(layout, algorithmId, breakpoint);
  if (used.size === 0 || used.size === layout.regions.length) return layout;
  const inUse = (capability: ShellSlotCapability | undefined): boolean => {
    const region = placementAt(capability, breakpoint)?.region;
    return region === undefined || used.has(region);
  };
  return {
    ...layout,
    regions: layout.regions.filter((region) => used.has(region.id)),
    slots: Object.fromEntries(Object.entries(layout.slots).filter(([, capability]) => inUse(capability))),
    layoutSlots: Object.fromEntries(Object.entries(layout.layoutSlots ?? {}).map(([id, override]) => [
      id,
      Object.fromEntries(Object.entries(override).filter(([, capability]) => inUse(capability))),
    ])),
  };
}

/**
 * 定形态需要的全部上下文，一次给齐。
 *
 * 这里是「预算、序位、共享主区、钉住的形态、能力要求与授权」唯一的组装处：求值器与诊断器都读它，
 * 诊断器因此不可能自己决定哪些候选留下，也不会出现两份组装各算一次预算。
 * 预算与序位仍取自几何事实（`regionTrackBudget` / `containerPositionOf`），不另算。
 */
export interface ShellChoiceContext {
  readonly budget: ShellSlotBudget;
  /** 容器序位：只有单一容器时契约可以缺省，这里如实透传，不补一个假的。 */
  readonly position: ShellContainerPosition | undefined;
  readonly sharesWithMain: boolean;
  readonly preferred?: string;
  readonly requires?: readonly ShellCapabilityId[];
  readonly allow?: readonly ShellCapabilityGrant[];
}

export function choiceContextFor(
  layout: PartitionLayout,
  algorithm: ShellLayoutAlgorithm,
  region: PartitionRegionSpec,
  slot: string,
  placement: ShellSlotPlacement,
  options: {
    readonly breakpoint: ShellBreakpoint;
    readonly mainRegion?: string;
    readonly requirements?: Readonly<Partial<Record<ShellSlotId, ShellSlotCapabilityRequirement>>>;
  },
): ShellChoiceContext {
  const requirement = options.requirements?.[slot as ShellSlotId];
  return {
    budget: regionTrackBudget(layout, algorithm, region.id, options.breakpoint),
    position: containerPositionOf(layout, algorithm, region.id, options.breakpoint),
    sharesWithMain: options.mainRegion === region.id,
    ...(placement.presentation === undefined ? {} : { preferred: placement.presentation }),
    ...(requirement?.requires === undefined ? {} : { requires: requirement.requires }),
    ...(requirement?.allow === undefined ? {} : { allow: requirement.allow }),
  };
}

/** 按上下文问一次契约：唯一一处把 `ShellChoiceContext` 翻译成 `presentationChoiceFor` 入参。 */
export function resolveChoice(
  slot: string,
  regionAxis: ShellRegionAxis,
  context: ShellChoiceContext,
): ShellPresentationChoice {
  return presentationChoiceFor(slot as never, regionAxis, context.budget, context.position, {
    sharesWithMain: context.sharesWithMain,
    ...(context.preferred === undefined ? {} : { preferred: context.preferred }),
    ...(context.requires === undefined ? {} : { requires: context.requires }),
    ...(context.allow === undefined ? {} : { allow: context.allow }),
  });
}

/**
 * 区内摆位事实：段位与先后只看「槽位自身 + 它落的容器轴」，两者都来自契约，不按容器名字分派。
 * 求值器与诊断器共用这一个函数——诊断器自己算一遍就是第二个求值器，漂移也抓不到。
 */
export function placementFacts(
  slot: string,
  regionAxis: ShellRegionAxis,
  placement: ShellSlotPlacement,
): { readonly order: number; readonly section: ShellSlotSection } {
  return {
    order: placement.order ?? SHELL_SLOT_PRECEDENCE[slot as ShellSlotId] ?? 0,
    section: slotSectionOf(slot, regionAxis),
  };
}

/**
 * 算一套外壳在某个布局档、某个断点下的全部槽位结论。
 * 纯函数：只读声明与几何，不读浏览器，所以服务端预渲染、预览页、资产总览拿到的是同一份。
 */
export function evaluateSlots(
  layout: PartitionLayout,
  breakpoint: ShellBreakpoint = 'desktop',
  algorithmId: string = layout.defaultLayout,
  requirements?: Readonly<Partial<Record<ShellSlotId, ShellSlotCapabilityRequirement>>>,
): readonly SlotEvaluation[] {
  const algorithm = algorithmOfLayout(layout, algorithmId);
  const used = usedRegions(layout, algorithm.id, breakpoint);
  const scoped = scopedLayoutFor(layout, algorithm.id, breakpoint);
  const capabilities = bindingsFor(scoped, algorithm.id);
  const regionById = new Map(scoped.regions.map((region) => [region.id, region]));
  const perLayout = scoped.layoutSlots?.[algorithm.id] ?? {};
  const family = scoped.slots ?? {};
  // 主内容落在哪个区，那个区里其它槽位就不许占位——与装配同一条规则，判定仍在一处。
  const mainRegion = placementAt(capabilities.main, breakpoint)?.region;
  const out: SlotEvaluation[] = [];
  for (const [slot, capability] of Object.entries(capabilities)) {
    const placement = placementAt(capability, breakpoint);
    if (placement === undefined) continue;
    const region = regionById.get(placement.region);
    // 声明指到本档没画的容器：这一条在本档不存在（与装配同口径）。
    if (region === undefined || !used.has(region.id)) continue;
    const placementSource: ShellPlacementSource = perLayout[slot] !== undefined
      ? 'layout'
      : family[slot] !== undefined ? 'family' : 'derived';
    const { order, section } = placementFacts(slot, region.axis, placement);
    // 浮层借某个区的坐标系、整块覆盖，不占格子也不参与按宽高挑形态：它只有一种长相。
    if (placement.anchor === 'overlay') {
      out.push({
        slot, region: region.id, placementSource, presentation: 'floating-layer', mount: 'yield',
        section, order, floating: true, rejected: [], forced: false,
      });
      continue;
    }
    const context = choiceContextFor(layout, algorithm, region, slot, placement, {
      breakpoint,
      ...(mainRegion === undefined ? {} : { mainRegion }),
      ...(requirements === undefined ? {} : { requirements }),
    });
    const choice = resolveChoice(slot, region.axis, context);
    out.push({
      slot,
      region: region.id,
      placementSource,
      presentation: choice.resolution.presentation,
      mount: choice.resolution.mount,
      ...(choice.resolution.surface === undefined ? {} : { surface: choice.resolution.surface }),
      section,
      order,
      floating: false,
      rejected: choice.rejected,
      forced: choice.forced,
      ...(choice.granted === undefined ? {} : { granted: choice.granted }),
    });
  }
  return out.sort((left, right) => left.slot.localeCompare(right.slot));
}
