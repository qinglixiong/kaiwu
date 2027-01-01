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
  type ShellSizeViolation,
  type ShellSlotMountMode,
  type ShellSlotPlacement,
  type ShellSlotSection,
  type ShellSurface,
  presentationById,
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

/**
 * 求值真正选了什么：用哪个形态、差在哪几个字段、还是根本没有可挂载的形态。
 *
 * 三个分支互相排斥，且没有第四种「暂定」——空间证据够不够是 `spaceCertainty` 的事，
 * 混进这里就会出现「同一个对象同时维护 outcome 和一个可能漂移的布尔」。
 */
export type SlotOutcome =
  | { readonly kind: 'chosen'; readonly presentation: string }
  | { readonly kind: 'forced'; readonly presentation: string; readonly violations: readonly ShellSizeViolation[] }
  | { readonly kind: 'infeasible'; readonly nearest: readonly string[]; readonly violations: readonly ShellSizeViolation[] };

/**
 * 静态空间证据够不够：
 *  - `certain`：这个槽位单独占容器，预算就是它能用的空间；
 *  - `shared-unknown`：同区同段还有别的就地占位槽位在分 flex 空间，静态无法证明各自最终拿到多少；
 *  - `unmeasured`：浮层这类本来就不占格子，没有可比的预算。
 */
export type SpaceCertainty = 'certain' | 'shared-unknown' | 'unmeasured';

/** 当前结论能不能当空间可行性证明。空间证据不足时只能是 `provisional`/`unknown`，不许升格成 `proven`。 */
export type SlotFeasibility = 'proven' | 'provisional' | 'failed' | 'unknown';

export interface SlotEvaluation {
  readonly slot: string;
  readonly region: string;
  readonly placementSource: ShellPlacementSource;
  /** 唯一一处「选了什么」：挂载方式与承载位不在结果里重复写，一律回形态表读。 */
  readonly outcome: SlotOutcome;
  /** 区内段位与先后：渲染只按这两个事实摆，不自己重排。 */
  readonly section: ShellSlotSection;
  readonly order: number;
  /** 浮层借用某个区的坐标系、整块覆盖，不占格子也不参与按宽高挑形态。 */
  readonly floating: boolean;
  /** 每个没被选中的形态及原因，界面回答「为什么不是另一种样子」时直接读这里。 */
  readonly rejected: readonly { readonly id: string; readonly reason: string }[];
  /** 静态空间证据强度；与 `outcome` 正交，不替换选中结果。 */
  readonly spaceCertainty: SpaceCertainty;
  /** 由 `outcome` 与 `spaceCertainty` 派生，仅此一处计算。 */
  readonly feasibility: SlotFeasibility;
  /** 应用授权放弃的某项能力，以及授权让它退到的形态；没走授权降级时为空。 */
  readonly granted?: readonly ShellCapabilityGrant[];
}

/** 求值中间态：还没算空间证据强度，因此不许当结论用。 */
export type SlotEvaluationDraft = Omit<SlotEvaluation, 'spaceCertainty' | 'feasibility'>;

/**
 * 选中的形态与挂载方式；不可承载时没有，绝不补一个假的可挂载结论。
 * 挂载方式与承载位一律从形态表读：求值器不写出这两个字段，也就不可能伪造。
 */
export function presentedOf(evaluation: SlotEvaluation): {
  readonly presentation: string;
  readonly mount: ShellSlotMountMode;
  readonly surface?: ShellSurface;
} | undefined {
  const outcome = evaluation.outcome;
  if (outcome.kind === 'infeasible') return undefined;
  const definition = presentationById(outcome.presentation);
  if (definition === undefined) return undefined;
  return Object.freeze({
    presentation: definition.id,
    mount: definition.mount,
    ...(definition.surface === undefined ? {} : { surface: definition.surface }),
  });
}

/** 同区同段里，实际落定为就地占位的槽位是否在分同一份 flex 空间。 */
export interface BudgetSharingFact {
  readonly region: string;
  readonly section: ShellSlotSection;
  /** 实际落定为就地占位的槽位（outcome 落定且形态声明 mount 为 inline），不含入口形态与不可承载槽位。 */
  readonly slots: readonly string[];
}

function isOccupying(item: SlotEvaluationDraft): boolean {
  if (item.floating || item.outcome.kind === 'infeasible') return false;
  return presentationById(item.outcome.presentation)?.mount === 'inline';
}

/**
 * 共享组是**组级**派生事实，只算一次；槽位级的 `spaceCertainty` 从它投影出来，各槽位不重复算。
 *
 * 成员只来自实际落定的就地占位槽位：入口形态、不可承载、浮层都不参与。
 * 两个就地槽位挤同一段时，它们分的是同一份 flex 空间，静态求值给不出各自最终尺寸——
 * 这不是「未知的失败」，是「空间可行性证明不成立」，所以只降低结论强度，不替换结论。
 */
export function budgetSharingOf(evaluations: readonly SlotEvaluationDraft[]): readonly BudgetSharingFact[] {
  const groups = new Map<string, { region: string; section: ShellSlotSection; slots: string[] }>();
  for (const item of evaluations) {
    if (!isOccupying(item)) continue;
    const key = `${item.region}\u0000${item.section}`;
    const group = groups.get(key) ?? { region: item.region, section: item.section, slots: [] };
    group.slots.push(item.slot);
    groups.set(key, group);
  }
  return [...groups.values()]
    .filter((group) => group.slots.length >= 2)
    .map((group) => Object.freeze({ ...group, slots: Object.freeze([...group.slots].sort()) }));
}

function feasibilityOf(outcome: SlotOutcome, certainty: SpaceCertainty): SlotFeasibility {
  if (outcome.kind === 'infeasible') return 'failed';
  if (outcome.kind === 'forced') {
    // 整容器预算已是这个槽位能用空间的上界：共享只会更紧，所以失败结论成立。
    // 但 violations 里的 available 是上界、不是实际占用——它不能当作该槽位独占空间的证据。
    return certainty === 'unmeasured' ? 'unknown' : 'failed';
  }
  if (certainty === 'certain') return 'proven';
  return certainty === 'shared-unknown' ? 'provisional' : 'unknown';
}

/** 把中间态收成结论：共享组只算一次，`spaceCertainty` 与 `feasibility` 在这里唯一确定。 */
export function finalizeEvaluations(drafts: readonly SlotEvaluationDraft[]): readonly SlotEvaluation[] {
  const shared = new Set(budgetSharingOf(drafts).flatMap((fact) => fact.slots));
  return drafts.map((draft) => {
    const spaceCertainty: SpaceCertainty = draft.floating ? 'unmeasured' : shared.has(draft.slot) ? 'shared-unknown' : 'certain';
    return { ...draft, spaceCertainty, feasibility: feasibilityOf(draft.outcome, spaceCertainty) };
  });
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
  const out: SlotEvaluationDraft[] = [];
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
        slot, region: region.id, placementSource, outcome: { kind: 'chosen', presentation: 'floating-layer' },
        section, order, floating: true, rejected: [],
      });
      continue;
    }
    const context = choiceContextFor(layout, algorithm, region, slot, placement, {
      breakpoint,
      ...(mainRegion === undefined ? {} : { mainRegion }),
      ...(requirements === undefined ? {} : { requirements }),
    });
    const choice = resolveChoice(slot, region.axis, context);
    const selected = choice.resolution.presentation;
    const outcome: SlotOutcome = choice.infeasible
      ? { kind: 'infeasible', nearest: [selected], violations: choice.violations }
      : choice.violations.length > 0
        ? { kind: 'forced', presentation: selected, violations: choice.violations }
        : { kind: 'chosen', presentation: selected };
    out.push({
      slot,
      region: region.id,
      placementSource,
      outcome,
      section,
      order,
      floating: false,
      rejected: choice.rejected,
      ...(choice.granted === undefined ? {} : { granted: choice.granted }),
    });
  }
  return finalizeEvaluations([...out].sort((left, right) => left.slot.localeCompare(right.slot)));
}
