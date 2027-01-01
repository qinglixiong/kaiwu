/**
 * 外壳资产诊断：把「求值结论」翻译成「哪些地方有问题、属于哪一类、该谁修、依据是什么」。
 *
 * 分工固定，不许越界：
 *  - `evaluation.ts`：给出唯一求值结论（落区、形态、排除轨迹、被迫承载、授权降级）。
 *  - `geometry.ts`：给出几何事实（区预算、容器序位、本档画了哪些容器）。
 *  - 本模块：组织上面两处的输出，附加原始声明证据，归因并给出修复归属。**不重写任何判定**。
 *  - CLI（`platform/tools/check-shell-assets.ts`）：只加载、调用、分组渲染、给退出码。
 *
 * 三条硬约束：
 *  1. 不自己决定哪些候选留下：候选去留只从契约给出的 `rejected` 原因里读，形态挑选仍由 `resolveChoice` 做。
 *  2. 证据可追溯：每条诊断都带收窄前的原始声明（`declaredRegion`）与 `placementSource`。
 *  3. 报错不吞：某槽位定不出形态时，如实报出槽位、区、断点与原异常，不以「布局失败」概括。
 */

import {
  SHELL_SLOT_IDS,
  containerGeometryOf,
  presentationsOf,
  SHELL_AXIS_GEOMETRY,
  type ShellBreakpoint,
  type ShellSlotCapability,
  type ShellSlotCapabilityRequirement,
  type ShellSlotDefinition,
  type ShellPresentationDefinition,
  type ShellSlotId,
} from '../../../../../public/contracts/shell-slots/src/index.ts';
import type { ShellLayoutAlgorithm } from '../../../../../public/contracts/shell-layout/src/index.ts';
import { SHELL_INSERT_UNIT_PX } from '../../../../../public/contracts/shell-layout/src/index.ts';
import { LAYOUT_BREAKPOINT_REFERENCE_VIEWPORT } from '../../../../../public/contracts/layout-tracks/src/index.ts';
import { algorithmOfLayout, type PartitionLayout, type PartitionRegionSpec } from './declaration.ts';
import {
  choiceContextFor,
  finalizeEvaluations,
  presentedOf,
  resolveChoice,
  scopedLayoutFor,
  type ShellChoiceContext,
  type ShellPlacementSource,
  type SlotEvaluation,
  type SlotEvaluationDraft,
} from './evaluation.ts';
import { evaluateSlots, placementAt, placementFacts } from './evaluation.ts';
import { regionTrackBudget, resolvePartitionGrid, resolvePartitionRegions } from './geometry.ts';
import { bindingsFor } from './binding-rules.ts';

export type ShellDiagnosisCode =
  | 'loader-failure'
  | 'schema-invalid'
  | 'no-viable-presentation'
  /** 有入口形态，但入口自己就放不下（容器比入口还矮/还窄）。 */
  | 'entry-shortfall'
  /** 这个容器里没有属于它的形态：连可收成入口的形态都没有，或仅因高度超上限而不属于该容器。 */
  | 'unhostable'
  /** 空间不够但成因无法归入上面两类（今天为零；留存是为了不把混合成因硬塞进某一类）。 */
  | 'space-short-unclassified'
  /** 另有声明的降级/授权在起作用，几何事实照样记录，但不作为资产缺陷计入。 */
  | 'authorized-degradation'
  | 'absent-in-layout'
  | 'drawer-budget-unknown'
  | 'capability-uncovered'
  /** 入口形态声明了承载位、却没声明承载位里完整内容的最低可用尺寸：声明完整性提示，不是失败。 */
  | 'surface-unverified'
  /** 布局没声明主内容区、声明的容器不属于本外壳、或本档栅格根本没摆它。 */
  | 'main-container-missing'
  /** 声明的主内容区不是这个组合里面积最大的容器：声明与几何不一致。 */
  | 'main-container-not-largest'
  /** 非主容器的实测形状既不是横带也不是竖条，或与外壳声明的走向相反。 */
  | 'geometry-mismatch'
  /** 容器在自己的插入轴上不足一个标准插入单元（24px），连一个入口都放不下。 */
  | 'insert-unit-short';

export type ShellDiagnosisSeverity = 'error' | 'warn' | 'info';

/**
 * 只在「另有授权/声明兜底」时保留的归因；空间不足的成因已由 code 区分
 * （`entry-shortfall` / `unhostable` / `space-short-unclassified`），不再重复写一遍。
 */
export type ShellForcedVerdict = 'authorized-degradation';

/**
 * 谁该修：加载层 / 资产声明 / 求值几何 / 运行时接线 / 应用声明。
 * `loader-failure` 单独归加载层：读取或解析阶段就断了，此时连「声明是否合法」都无从判断，不能混进资产非法计数。
 */
export type ShellDiagnosisOwner = 'loader' | 'asset' | 'evaluation-geometry' | 'runtime-wiring' | 'application';

export interface ShellAssetDiagnosis {
  readonly code: ShellDiagnosisCode;
  readonly severity: ShellDiagnosisSeverity;
  readonly verdict?: ShellForcedVerdict;
  readonly layout: string;
  readonly algorithm: string;
  /** 具体断点；`'*'` 表示这条不针对某一档（族级检查，如能力覆盖与加载失败）。 */
  readonly breakpoint: ShellBreakpoint | '*';
  readonly slot?: string;
  readonly region?: string;
  readonly placementSource?: ShellPlacementSource;
  /** 收窄前的原始声明：档级优先，没有档级才取族级。证据链靠它回溯。 */
  readonly declaredRegion?: string;
  /** 原始声明来自档级覆盖还是族级声明：两者被过滤的原因不同，不能混成一句「原来在别处」。 */
  readonly declaredRegionSource?: 'layout' | 'family';
  readonly evidence: Readonly<Record<string, unknown>>;
  readonly repairOwner: ShellDiagnosisOwner;
  readonly message: string;
}

export interface ShellDiagnosisOptions {
  readonly requirements?: Readonly<Partial<Record<ShellSlotId, ShellSlotCapabilityRequirement>>>;
  /** 生产求值路径是否真的把 requirements 传下去了；由调用方核实后传入，本模块不读源码。 */
  readonly runtimeWiring?: { readonly requirementsWired: boolean; readonly declaredRequirements: number };
}

/** 抽屉区在 `regionTrackBudget` 里拿不到轨道时返回的哨兵：未知，不是无限空间。 */
const UNKNOWN_BUDGET = Number.MAX_SAFE_INTEGER;

const isUnknownBudget = (budget: { width: number; height: number }): boolean =>
  budget.width >= UNKNOWN_BUDGET || budget.height >= UNKNOWN_BUDGET;

const slotIdOf = (slot: string): ShellSlotId | undefined =>
  (SHELL_SLOT_IDS as readonly string[]).includes(slot) ? slot as ShellSlotId : undefined;

const definitionsOf = (slot: string): readonly ShellPresentationDefinition[] => {
  const id = slotIdOf(slot);
  return id === undefined ? [] : presentationsOf(id);
};

/** 该算法在任意断点的 `grid.areas` 里都画不出来的容器：这套布局根本没用它。 */
function regionDrawnAnywhere(layout: PartitionLayout, algorithm: ShellLayoutAlgorithm, regionId: string): boolean {
  return (['desktop', 'tablet', 'mobile'] as const).some((breakpoint) =>
    resolvePartitionGrid(layout, algorithm, breakpoint).visibleRegions.includes(regionId));
}

/**
 * 静态检查：只查「已解析对象内部自相矛盾」的声明。
 *
 * 文件读不到、JSON 坏掉、算法文件缺失、schema 不合、目录 id 与声明 id 不一致，都属加载层，
 * 由 CLI 复用 `loadShellLayout` / `readShellAlgorithmsWithErrors` 的 `errors[]` 报告，本模块不碰文件系统。
 */
export function staticChecks(layout: PartitionLayout, algorithmId: string): readonly ShellAssetDiagnosis[] {
  const out: ShellAssetDiagnosis[] = [];
  const regionIds = new Set(layout.regions.map((region) => region.id));
  const declarations: { slot: string; source: ShellPlacementSource; region: string; preferred?: string }[] = [];
  for (const [slot, capability] of Object.entries(layout.slots)) {
    const placement = capability?.binding?.default;
    if (placement === undefined) continue;
    declarations.push({ slot, source: 'family', region: placement.region, ...(placement.presentation === undefined ? {} : { preferred: placement.presentation }) });
  }
  for (const [slot, capability] of Object.entries(layout.layoutSlots?.[algorithmId] ?? {})) {
    const placement = capability?.binding?.default;
    if (placement === undefined) continue;
    declarations.push({ slot, source: 'layout', region: placement.region, ...(placement.presentation === undefined ? {} : { preferred: placement.presentation }) });
  }
  for (const declaration of declarations) {
    const base = {
      code: 'schema-invalid' as const,
      layout: layout.id,
      algorithm: algorithmId,
      breakpoint: '*' as const,
      slot: declaration.slot,
      region: declaration.region,
      placementSource: declaration.source,
      declaredRegion: declaration.region,
      repairOwner: 'asset' as const,
    };
    if (slotIdOf(declaration.slot) === undefined) {
      out.push({
        ...base,
        severity: 'error',
        evidence: { reason: 'unknown-slot' },
        message: `${layout.id}/${algorithmId} 声明了未知槽位 ${declaration.slot}（不在 SHELL_SLOT_IDS 里）`,
      });
      continue;
    }
    if (!regionIds.has(declaration.region)) {
      out.push({
        ...base,
        severity: 'error',
        evidence: { reason: 'unknown-region', knownRegions: [...regionIds] },
        message: `${layout.id}/${algorithmId} 的 ${declaration.slot} 指到不存在的容器 ${declaration.region}`,
      });
      continue;
    }
    if (declaration.preferred !== undefined) {
      const known = definitionsOf(declaration.slot).map((definition) => definition.id);
      if (!known.includes(declaration.preferred)) {
        out.push({
          ...base,
          severity: 'error',
          evidence: { reason: 'unknown-presentation', knownPresentations: known },
          message: `${layout.id}/${algorithmId} 的 ${declaration.slot} 钉了它没有的形态 ${declaration.preferred}`,
        });
      }
    }
  }
  out.push(...containerStructureChecks(layout, algorithmId));
  return out;
}

/**
 * 容器结构检查：主内容区、几何类别、插入单元。
 *
 * 三条都只看「声明 + 同一份几何求解」的产物，不引入第二套判定：
 *  - 主内容区由布局声明（`mainContainer`），面积最大只用来发现声明与几何不一致，不用来替换声明；
 *  - 非主容器只有横带与竖条两种形状，形状与外壳声明的走向必须一致，中间带一律非法；
 *  - 容器在自己的插入轴上至少要有一个 24px 插入单元的位置。
 */
function containerStructureChecks(layout: PartitionLayout, algorithmId: string): readonly ShellAssetDiagnosis[] {
  const out: ShellAssetDiagnosis[] = [];
  const algorithm = algorithmOfLayout(layout, algorithmId);
  const regionIds = new Set(layout.regions.map((region) => region.id));
  const mainContainer = algorithm.mainContainer;
  const base = {
    layout: layout.id,
    algorithm: algorithmId,
    repairOwner: 'asset' as const,
  };
  if (mainContainer === undefined || mainContainer === '') {
    out.push({
      ...base,
      code: 'main-container-missing',
      severity: 'error',
      breakpoint: '*',
      evidence: { reason: 'undeclared' },
      message: `${layout.id}/${algorithmId} 没有声明主内容区：每套布局必须显式说出哪个容器承载应用内容`,
    });
    return out;
  }
  if (!regionIds.has(mainContainer)) {
    out.push({
      ...base,
      code: 'main-container-missing',
      severity: 'error',
      breakpoint: '*',
      region: mainContainer,
      evidence: { reason: 'not-a-container', knownRegions: [...regionIds] },
      message: `${layout.id}/${algorithmId} 的主内容区 ${mainContainer} 不是这套外壳声明的容器`,
    });
    return out;
  }
  // 主内容区有两个来源：布局显式声明的 `mainContainer`，与 `main` 槽位的落区。
  // 后者是外壳声明的硬约束（必须 provided、跨断点同一个区），两者不一致就是两份事实，当场报出来。
  const mainSlotRegion = layout.layoutSlots?.[algorithmId]?.main?.binding?.default?.region
    ?? layout.slots.main?.binding?.default?.region;
  if (mainSlotRegion !== undefined && mainSlotRegion !== mainContainer) {
    out.push({
      ...base,
      code: 'main-container-missing',
      severity: 'error',
      breakpoint: '*',
      slot: 'main',
      region: mainContainer,
      placementSource: layout.layoutSlots?.[algorithmId]?.main === undefined ? 'family' : 'layout',
      declaredRegion: mainSlotRegion,
      evidence: { reason: 'disagrees-with-main-slot', mainContainer, mainSlotRegion },
      message: `${layout.id}/${algorithmId} 声明的容器 ${mainContainer} 与 main 槽位落区 ${mainSlotRegion} 不是同一个：主内容区只能有一份声明`,
    });
  }
  const axisOf = new Map(layout.regions.map((region) => [region.id, region.axis]));
  for (const breakpoint of ['desktop', 'tablet', 'mobile'] as const) {
    const drawn = resolvePartitionGrid(layout, algorithm, breakpoint).visibleRegions;
    if (!drawn.includes(mainContainer)) {
      out.push({
        ...base,
        code: 'main-container-missing',
        severity: 'error',
        breakpoint,
        region: mainContainer,
        evidence: { reason: 'absent-from-grid', drawnContainers: drawn },
        message: `${layout.id}/${algorithmId} 在 ${breakpoint} 档没有摆出主内容区 ${mainContainer}`,
      });
      continue;
    }
    const rects = resolvePartitionRegions(layout, algorithm, breakpoint, LAYOUT_BREAKPOINT_REFERENCE_VIEWPORT[breakpoint]);
    const byArea = [...rects].sort((left, right) => right.width * right.height - left.width * left.height);
    const largest = byArea[0];
    const declared = rects.find((rect) => rect.id === mainContainer);
    if (largest !== undefined && declared !== undefined && largest.id !== mainContainer) {
      out.push({
        ...base,
        code: 'main-container-not-largest',
        severity: 'warn',
        breakpoint,
        region: mainContainer,
        evidence: {
          reason: 'area-leader-differs',
          declared: { container: mainContainer, width: declared.width, height: declared.height },
          largest: { container: largest.id, width: largest.width, height: largest.height },
        },
        message: `${layout.id}/${algorithmId} 在 ${breakpoint} 档声明的主内容区 ${mainContainer} 不是面积最大的容器（${largest.id} 更大）：先看轨道是不是写反了`,
      });
    }
    for (const rect of rects) {
      const axis = axisOf.get(rect.id);
      if (axis === undefined) continue;
      if (rect.id !== mainContainer) {
        const geometry = containerGeometryOf(rect);
        if (geometry === 'square') {
          out.push({
            ...base,
            code: 'geometry-mismatch',
            severity: 'error',
            breakpoint,
            region: rect.id,
            evidence: { reason: 'unclassifiable', width: rect.width, height: rect.height, ratio: Number((rect.width / rect.height).toFixed(3)) },
            message: `${layout.id}/${algorithmId}/${breakpoint} 的 ${rect.id}（${rect.width}×${rect.height}）既不是横带也不是竖条：非主容器必须有确定走向`,
          });
        } else if (geometry !== SHELL_AXIS_GEOMETRY[axis]) {
          out.push({
            ...base,
            code: 'geometry-mismatch',
            severity: 'error',
            breakpoint,
            region: rect.id,
            evidence: { reason: 'axis-disagreement', declaredAxis: axis, measuredGeometry: geometry, width: rect.width, height: rect.height },
            message: `${layout.id}/${algorithmId}/${breakpoint} 的 ${rect.id} 声明走向 ${axis}，实测形状是 ${geometry}（${rect.width}×${rect.height}）`,
          });
        }
      }
      const shortSide = axis === 'row' ? rect.height : rect.width;
      if (shortSide < SHELL_INSERT_UNIT_PX) {
        out.push({
          ...base,
          code: 'insert-unit-short',
          severity: 'error',
          breakpoint,
          region: rect.id,
          evidence: { reason: 'below-insert-unit', axis, insertAxisSize: shortSide, insertUnit: SHELL_INSERT_UNIT_PX, width: rect.width, height: rect.height },
          message: `${layout.id}/${algorithmId}/${breakpoint} 的 ${rect.id} 在 ${axis === 'row' ? '行高' : '列宽'}上只有 ${shortSide}px，不足一个 ${SHELL_INSERT_UNIT_PX}px 插入单元`,
        });
      }
    }
  }
  return out;
}

/** 逐槽调用契约的产物，字段与 `SlotEvaluation` 一一对应，用来和求值器做漂移自检（测试与本模块自检共用）。 */
interface PerSlotProbe {
  readonly evaluation?: SlotEvaluation;
  readonly failure?: { readonly slot: string; readonly region: string; readonly message: string };
}

export function probeRun(
  layout: PartitionLayout,
  algorithm: ShellLayoutAlgorithm,
  breakpoint: ShellBreakpoint,
  options: ShellDiagnosisOptions,
): readonly PerSlotProbe[] {
  const used = new Set<string>([
    ...resolvePartitionGrid(layout, algorithm, breakpoint).visibleRegions,
    ...resolvePartitionGrid(layout, algorithm, breakpoint).drawerRegions,
  ]);
  const scoped = scopedLayoutFor(layout, algorithm.id, breakpoint);
  const capabilities = bindingsFor(scoped, algorithm.id);
  const regionById = new Map(scoped.regions.map((region) => [region.id, region]));
  const mainRegion = placementAt(capabilities.main, breakpoint)?.region;
  // 中间态先攒着：共享组要按「全部槽位落定后」的占位集合一次性算，逐槽边算边定会漏。
  const drafts: SlotEvaluationDraft[] = [];
  const failures: { readonly slot: string; readonly region: string; readonly message: string }[] = [];
  for (const [slot, capability] of Object.entries(capabilities)) {
    const placement = placementAt(capability, breakpoint);
    if (placement === undefined) continue;
    const region = regionById.get(placement.region);
    if (region === undefined || !used.has(region.id)) continue;
    const placementSource: ShellPlacementSource = scoped.layoutSlots?.[algorithm.id]?.[slot] !== undefined
      ? 'layout'
      : scoped.slots?.[slot] !== undefined ? 'family' : 'derived';
    const { section, order } = placementFacts(slot, region.axis, placement);
    if (placement.anchor === 'overlay') {
      drafts.push({
        slot, region: region.id, placementSource, outcome: { kind: 'chosen', presentation: 'floating-layer' },
        section, order, floating: true, rejected: [],
      });
      continue;
    }
    try {
      const context: ShellChoiceContext = choiceContextFor(layout, algorithm, region, slot, placement, {
        breakpoint,
        ...(mainRegion === undefined ? {} : { mainRegion }),
        ...(options.requirements === undefined ? {} : { requirements: options.requirements }),
      });
      const choice = resolveChoice(slot, region.axis, context);
      const selected = choice.resolution.presentation;
      drafts.push({
        slot,
        region: region.id,
        placementSource,
        // 与正式求值同一条判定：契约给出违约就没有可挂载结论。
        outcome: choice.infeasible || choice.violations.length > 0
          ? { kind: 'infeasible', nearest: [selected], violations: choice.violations }
          : { kind: 'chosen', presentation: selected },
        section,
        order,
        floating: false,
        rejected: choice.rejected,
        ...(choice.granted === undefined ? {} : { granted: choice.granted }),
      });
    } catch (error) {
      failures.push({ slot, region: region.id, message: (error as Error).message });
    }
  }
  // 收口只做一次，且与求值器同一个函数：诊断器与求值器拿到的是同一份空间证据强度。
  const byslot = new Map(finalizeEvaluations(drafts).map((item) => [item.slot, item]));
  const out: PerSlotProbe[] = [...byslot.values()].map((evaluation) => ({ evaluation }));
  return [...out, ...failures.map((failure) => ({ failure }))];
}

const DRIFT_KEYS = ['slot', 'region', 'placementSource', 'outcome', 'section', 'order', 'floating', 'spaceCertainty', 'feasibility'] as const;

/** 求值器与诊断器必须给出同一份结论：不一致就是诊断器自己漂移了，当场失败，不产出半真报告。 */
export function assertNoDrift(
  probes: readonly PerSlotProbe[],
  baseline: readonly SlotEvaluation[],
  where: string,
): void {
  const byslot = new Map(baseline.map((item) => [item.slot, item]));
  const probed = new Set(probes.flatMap((item) => item.evaluation === undefined ? [] : [item.evaluation.slot]));
  // 集合本身也要一致：多一个或少一个槽位，逐字段比较都会「恰好跳过」，反而看不出漏结论。
  for (const item of baseline) {
    if (!probed.has(item.slot)) throw new Error(`诊断器漏结论（${where} / ${item.slot}）：求值器给了这个槽位，诊断器没给`);
  }
  for (const slot of probed) {
    if (!byslot.has(slot)) throw new Error(`诊断器多结论（${where} / ${slot}）：求值器里没有这个槽位，诊断器却给了`);
  }
  for (const probeItem of probes) {
    if (probeItem.evaluation === undefined) continue;
    const mine = probeItem.evaluation;
    const theirs = byslot.get(mine.slot);
    if (theirs === undefined) continue;
    for (const key of DRIFT_KEYS) {
      if (JSON.stringify(mine[key]) !== JSON.stringify(theirs[key])) {
        throw new Error(`诊断器与求值器结论不一致（${where} / ${mine.slot} / ${key}）：诊断=${JSON.stringify(mine[key])} 求值=${JSON.stringify(theirs[key])}`);
      }
    }
    if (JSON.stringify(mine.rejected) !== JSON.stringify(theirs.rejected)) {
      throw new Error(`诊断器与求值器结论不一致（${where} / ${mine.slot} / rejected）`);
    }
    if (JSON.stringify(mine.granted) !== JSON.stringify(theirs.granted)) {
      throw new Error(`诊断器与求值器结论不一致（${where} / ${mine.slot} / granted）`);
    }
  }
}

/** 前置淘汰（与空间无关）：这些原因说明候选在形状/序位/能力上就不适配，不能算「差几个像素」。 */
const PRE_ELIMINATED = new Set(['axis', 'ordinal', 'capability', 'shares-with-main']);

interface SpaceFacts {
  readonly eligible: readonly ShellPresentationDefinition[];
  /** 非尺寸过滤之后仍存在的入口形态：判定「入口放不下」与「根本没有入口」的分水岭。 */
  readonly eligibleTrigger: readonly string[];
  readonly gapWidth: number;
  readonly gapHeight: number;
  readonly heightExceed: number;
  readonly allRejectedByArea: boolean;
  readonly allRejectedByShape: boolean;
}

/**
 * 空间事实：只读契约给出的 `rejected` 原因与候选自身声明的下限，不重新判候选。
 * 缺口只对「前置淘汰之外」的最小候选计算，避免拿本来就不适配的形态当解。
 */
function spaceFactsOf(slot: string, evaluation: SlotEvaluation, budget: { width: number; height: number }): SpaceFacts {
  const reasons = new Map(evaluation.rejected.map((item) => [item.id, item.reason]));
  const definitions = definitionsOf(slot);
  const eligible = definitions.filter((definition) => {
    const reason = reasons.get(definition.id);
    return reason === undefined || !PRE_ELIMINATED.has(reason);
  });
  const ordered = [...eligible].sort((left, right) => (left.minWidth + left.minHeight) - (right.minWidth + right.minHeight));
  const smallest = ordered[0];
  const gapWidth = smallest === undefined ? 0 : Math.max(0, smallest.minWidth - budget.width);
  const gapHeight = smallest === undefined ? 0 : Math.max(0, smallest.minHeight - budget.height);
  const heightExceed = smallest === undefined || smallest.maxHeight === undefined
    ? 0
    : Math.max(0, budget.height - smallest.maxHeight);
  const allRejectedByArea = eligible.length > 0 && eligible.every((definition) =>
    budget.width < definition.minWidth || budget.height < definition.minHeight
    || (definition.maxHeight !== undefined && budget.height > definition.maxHeight));
  const allRejectedByShape = eligible.length > 0 && eligible.every((definition) => {
    const fitsArea = budget.width >= definition.minWidth && budget.height >= definition.minHeight;
    return fitsArea && definition.maxHeight !== undefined && budget.height > definition.maxHeight;
  });
  const eligibleTrigger = eligible.filter((definition) => definition.mount === 'trigger').map((definition) => definition.id);
  return { eligible, eligibleTrigger, gapWidth, gapHeight, heightExceed, allRejectedByArea, allRejectedByShape };
}

/** 结果里没有 presentation 字段时的可读名：不可承载时点出「最近的声明」，不假装选中了它。 */
function labelOf(evaluation: SlotEvaluation): string {
  const presented = presentedOf(evaluation);
  if (presented !== undefined) return presented.presentation;
  return evaluation.outcome.kind === 'infeasible' ? `（不可承载，最近：${evaluation.outcome.nearest.join(' / ')}）` : '（未知）';
}

function violationsText(evaluation: SlotEvaluation): string {
  if (evaluation.outcome.kind === 'chosen') return '';
  return evaluation.outcome.violations
    .map((violation) => `${violation.field} 需 ${violation.required}、实有 ${violation.available}`)
    .join('，');
}

/**
 * 空间装不下的成因分类，三类互斥，判定条件只看「非尺寸过滤后还剩谁」和「谁因尺寸失败」：
 *  - `entry-shortfall`：还有入口形态，且入口形态全部只因尺寸失败（入口自己放不下）；
 *  - `unhostable`：一个入口形态都不剩，就地形态也全部因尺寸失败（这个容器里没有属于它的形状）；
 *  - `space-short-unclassified`：其余混合成因（今天为零，不让它冒充上面两类）。
 * 判定只读契约给出的原因，不重新算几何。
 */
function classifyShortfall(evaluation: SlotEvaluation, facts: SpaceFacts): { code: ShellDiagnosisCode; reason: string } {
  const reasons = new Map(evaluation.rejected.map((item) => [item.id, item.reason]));
  const bySize = (definition: ShellPresentationDefinition): boolean => {
    const reason = reasons.get(definition.id);
    return reason === 'min-size' || reason === 'max-height';
  };
  const triggers = facts.eligible.filter((definition) => definition.mount === 'trigger');
  const detail = violationsText(evaluation);
  if (triggers.length > 0 && triggers.every(bySize)) {
    return {
      code: 'entry-shortfall',
      reason: `有入口形态（${triggers.map((definition) => definition.id).join(' / ')}），但入口本身就放不下：${detail}`,
    };
  }
  if (triggers.length === 0 && facts.eligible.length > 0 && facts.eligible.every(bySize)) {
    return {
      code: 'unhostable',
      reason: `没有任何入口形态，就地形态也放不下：${detail}`,
    };
  }
  return {
    code: 'space-short-unclassified',
    reason: `没有可用形态，但成因无法归入「入口放不下」或「无承载形态」：${detail}`,
  };
}

/**
 * 同档其它容器里，这个槽位能不能成立：只问契约，不改落区规则。
 *
 * 三条边界，缺一条就会把「其实不行」当成可行替代，进而把声明误判成错位：
 *   - 主内容所在的区不参与竞争：那里不许别的槽位占位，判定与求值器同一条规则；
 *   - 预算未知的区（抽屉哨兵值）不算「装得下」，未知就是不可判定；
 *   - 只问本档真正出现的容器，声明里存在但这一档没画的容器不算替代。
 */
function alternativesFor(
  layout: PartitionLayout,
  algorithm: ShellLayoutAlgorithm,
  breakpoint: ShellBreakpoint,
  slot: string,
  placement: { region: string; order?: number; anchor?: string; presentation?: string },
  regionIds: readonly string[],
  mainRegion: string | undefined,
  options: ShellDiagnosisOptions,
): readonly { readonly region: string; readonly presentation: string }[] {
  const regionById = new Map(layout.regions.map((region) => [region.id, region]));
  const found: { region: string; presentation: string }[] = [];
  for (const regionId of regionIds) {
    const region: PartitionRegionSpec | undefined = regionById.get(regionId);
    if (region === undefined || regionId === placement.region) continue;
    if (isUnknownBudget(regionTrackBudget(layout, algorithm, region.id, breakpoint))) continue;
    try {
      const context = choiceContextFor(layout, algorithm, region, slot, placement, {
        breakpoint,
        ...(mainRegion === undefined ? {} : { mainRegion }),
        ...(options.requirements === undefined ? {} : { requirements: options.requirements }),
      });
      const choice = resolveChoice(slot, region.axis, context);
      if (choice.violations.length === 0 && !choice.infeasible) {
        found.push({ region: regionId, presentation: choice.resolution.presentation });
      }
    } catch {
      // 这个容器里装不下也没关系：替代落区只是证据之一，不改变任何结论。
    }
  }
  return found;
}

/**
 * 声明层降级是否真的被承载：目标槽位在本次求值结果里存在，才算落实。
 * 档级槽位覆盖整条能力（含 degradation），所以先读本档、再读族级，不拿 defaultLayout 顶替。
 */
function degradationRealized(
  layout: PartitionLayout,
  algorithmId: string,
  baseline: readonly SlotEvaluation[],
  slot: string,
): { readonly target?: string; readonly realized: boolean } {
  const capability = layout.layoutSlots?.[algorithmId]?.[slot] ?? layout.slots?.[slot];
  const target = capability?.degradation?.target;
  if (target === undefined) return { realized: false };
  const carrier = baseline.find((item) => item.slot === target);
  return { target, realized: carrier !== undefined };
}

export interface ShellRunDiagnosis {
  readonly items: readonly ShellAssetDiagnosis[];
  readonly failures: readonly { readonly slot: string; readonly region: string; readonly message: string }[];
}

/** 一个「布局族 × 算法 × 断点」的全部诊断。 */
export function diagnoseRun(
  layout: PartitionLayout,
  algorithmId: string,
  breakpoint: ShellBreakpoint,
  options: ShellDiagnosisOptions = {},
): ShellRunDiagnosis {
  const algorithm = algorithmOfLayout(layout, algorithmId);
  const grid = resolvePartitionGrid(layout, algorithm, breakpoint);
  // 求值整体失败时（某槽位定不出形态）不产出半真报告：只报失败槽位，其余结论标为不可得。
  let baseline: readonly SlotEvaluation[] = [];
  let evaluationError: string | undefined;
  try {
    baseline = evaluateSlots(layout, breakpoint, algorithmId, options.requirements);
  } catch (error) {
    evaluationError = (error as Error).message;
  }
  const probes = probeRun(layout, algorithm, breakpoint, options);
  if (evaluationError === undefined) assertNoDrift(probes, baseline, `${layout.id}/${algorithmId}/${breakpoint}`);

  const items: ShellAssetDiagnosis[] = [];
  const failures = probes.flatMap((item) => item.failure === undefined ? [] : [item.failure]);
  const base = { layout: layout.id, algorithm: algorithmId, breakpoint };

  // 定不出形态：如实点名槽位与容器，不概括成「布局失败」。
  for (const failure of failures) {
    items.push({
      ...base,
      code: 'no-viable-presentation',
      severity: 'error',
      slot: failure.slot,
      region: failure.region,
      repairOwner: 'asset',
      evidence: { message: failure.message },
      message: `${layout.id}/${algorithmId}/${breakpoint} 的 ${failure.slot} 在 ${failure.region} 里没有任何可用形态：${failure.message}`,
    });
  }

  // 求值整体失败时，落区结论无从核对：如实说明，不拿空结果反推成「所有槽位都缺席」。
  if (evaluationError !== undefined) {
    items.push({
      ...base,
      code: 'no-viable-presentation',
      severity: 'error',
      repairOwner: 'asset',
      evidence: { evaluationFailed: true, message: evaluationError, failedSlots: failures.map((item) => item.slot) },
      message: `${layout.id}/${algorithmId}/${breakpoint} 求值整体失败（${failures.map((item) => item.slot).join('、')}），落区与承载结论本次不可得`,
    });
    return { items, failures };
  }

  const regionIds = grid.visibleRegions;
  // 替代落区的候选范围：本档真正出现的容器（常驻 + 收进承载位），以及主内容区归属。
  const alternateRegions = [...new Set([...grid.visibleRegions, ...grid.drawerRegions])];
  const runMainRegion = placementAt(bindingsFor(scopedLayoutFor(layout, algorithmId, breakpoint), algorithmId).main, breakpoint)?.region;
  for (const evaluation of baseline) {
    // 归因要读本档真正生效的声明：断点覆盖存在时，读 default 会把「这一档换了落区」记成漂移。
    const placement = placementAt(
      layout.layoutSlots?.[algorithmId]?.[evaluation.slot] ?? layout.slots?.[evaluation.slot],
      breakpoint,
    );
    const budget = regionTrackBudget(layout, algorithm, evaluation.region, breakpoint);

    // 抽屉承载位：预算拿不到轨道时是「未知」，不是「够大」。只记录，不动几何。
    if (grid.drawerRegions.includes(evaluation.region)) {
      if (isUnknownBudget(budget)) {
        const last = definitionsOf(evaluation.slot).at(-1)?.id;
        items.push({
          ...base,
          code: 'drawer-budget-unknown',
          severity: 'error',
          slot: evaluation.slot,
          region: evaluation.region,
          placementSource: evaluation.placementSource,
          ...(placement?.region === undefined ? {} : { declaredRegion: placement.region }),
          ...(layout.layoutSlots?.[algorithmId]?.[evaluation.slot]?.binding?.default !== undefined
            ? { declaredRegionSource: 'layout' as const }
            : layout.slots?.[evaluation.slot]?.binding?.default === undefined ? {} : { declaredRegionSource: 'family' as const }),
          repairOwner: 'evaluation-geometry',
          evidence: {
            budgetKnown: false,
            budgetSentinel: 'unknown',
            presentation: labelOf(evaluation),
            overOptimistic: last !== undefined && labelOf(evaluation) !== last,
          },
          message: `${layout.id}/${algorithmId}/${breakpoint} 的 ${evaluation.slot} 落在承载位 ${evaluation.region}：预算未知（哨兵值），形态「${labelOf(evaluation)}」未经真实空间验证`,
        });
      }
    }

    // 空间装不下（outcome 落定为 forced 或 infeasible）：按「为什么」拆成互斥三类，不重复计数。
    if (evaluation.outcome.kind !== 'chosen') {
      const facts = spaceFactsOf(evaluation.slot, evaluation, budget);
      const degradation = degradationRealized(layout, algorithmId, baseline, evaluation.slot);
      const alternatives = placement === undefined
        ? []
        : alternativesFor(layout, algorithm, breakpoint, evaluation.slot, placement, alternateRegions, runMainRegion, options);
      const classification = classifyShortfall(evaluation, facts);
      const authorized = evaluation.granted !== undefined && evaluation.granted.length > 0;
      // 只有一种降级是「确实被授权的」：应用写了放弃授权且求值带回了 granted。
      // 其余都只是装不下——声明里写了降级链不等于这条链在本档接上了（那是 binding-mismatch 的事）。
      const verdict: ShellForcedVerdict | undefined = authorized ? 'authorized-degradation' : undefined;
      const code: ShellDiagnosisCode = authorized
        ? 'authorized-degradation'
        : classification.code;
      items.push({
        ...base,
        code,
        severity: authorized ? 'info' : 'warn',
        ...(verdict === undefined ? {} : { verdict }),
        slot: evaluation.slot,
        region: evaluation.region,
        placementSource: evaluation.placementSource,
        ...(placement?.region === undefined ? {} : { declaredRegion: placement.region }),
        ...(layout.layoutSlots?.[algorithmId]?.[evaluation.slot]?.binding?.default !== undefined
          ? { declaredRegionSource: 'layout' as const }
          : layout.slots?.[evaluation.slot]?.binding?.default === undefined ? {} : { declaredRegionSource: 'family' as const }),
        repairOwner: authorized ? 'application' : 'asset',
        evidence: {
          outcome: evaluation.outcome.kind,
          budget: { width: budget.width, height: budget.height },
          budgetKnown: !isUnknownBudget(budget),
          spaceCertainty: evaluation.spaceCertainty,
          // 共享预算时的缺口是按「整容器」算的上界，不是该槽位实际能用的空间——标出来，别当独占证据。
          gapBasis: evaluation.spaceCertainty === 'shared-unknown' ? 'container-upper-bound' : 'exclusive',
          presentation: labelOf(evaluation),
          violations: evaluation.outcome.violations,
          gapPx: { width: facts.gapWidth, height: facts.gapHeight },
          heightExceedPx: facts.heightExceed,
          eligible: facts.eligible.map((definition) => definition.id),
          eligibleTrigger: facts.eligibleTrigger,
          rejected: evaluation.rejected,
          alternatives,
          ...(evaluation.granted === undefined ? {} : { granted: evaluation.granted }),
          ...(degradation.target === undefined ? {} : { degradationTarget: degradation.target, degradationRealized: degradation.realized }),
        },
        message: `${layout.id}/${algorithmId}/${breakpoint} 的 ${evaluation.slot} 在 ${evaluation.region}（${budget.width}×${budget.height}）${classification.reason}`,
      });
    }
  }

  // 落区声明与求值结论的四种关系：必须看收窄前的原始声明（档级优先、族级兜底）与 placementSource。
  const declaredSlots = new Set<string>([
    ...Object.keys(layout.slots).filter((slot) => layout.slots[slot]?.binding !== undefined),
    ...Object.keys(layout.layoutSlots?.[algorithmId] ?? {}).filter((slot) => layout.layoutSlots?.[algorithmId]?.[slot]?.binding !== undefined),
  ]);
  const byslot = new Map(baseline.map((item) => [item.slot, item]));
  for (const slot of declaredSlots) {
    const layoutDecl = placementAt(layout.layoutSlots?.[algorithmId]?.[slot], breakpoint);
    const familyDecl = placementAt(layout.slots?.[slot], breakpoint);
    const declaredRegion = (layoutDecl?.region ?? familyDecl?.region) as string | undefined;
    if (declaredRegion === undefined) continue;
    const placementSource: ShellPlacementSource = layoutDecl !== undefined ? 'layout' : 'family';
    const result = byslot.get(slot);
    const evidenceBase = { declaredRegion, familyRegion: familyDecl?.region, layoutRegion: layoutDecl?.region };
    if (result === undefined) {
      const missingFromLayout = !regionDrawnAnywhere(layout, algorithm, declaredRegion);
      const collapsed = grid.drawerRegions.includes(declaredRegion);
      items.push({
        ...base,
        code: 'absent-in-layout',
        severity: missingFromLayout ? 'info' : collapsed ? 'info' : 'warn',
        slot,
        region: declaredRegion,
        placementSource,
        declaredRegion,
        declaredRegionSource: layoutDecl !== undefined ? 'layout' : 'family',
        repairOwner: 'asset',
        evidence: {
          ...evidenceBase,
          reason: missingFromLayout ? 'region-absent-from-algorithm' : collapsed ? 'collapsed-to-drawer' : 'binding-mismatch',
          visibleRegions: grid.visibleRegions,
          drawerRegions: grid.drawerRegions,
        },
        message: missingFromLayout
          ? `${layout.id}/${algorithmId}/${breakpoint} 的 ${slot} 指向这套布局从不使用的容器 ${declaredRegion}`
          : collapsed
            ? `${layout.id}/${algorithmId}/${breakpoint} 的 ${slot} 由承载位 ${declaredRegion} 收纳`
            : `${layout.id}/${algorithmId}/${breakpoint} 的 ${slot} 声明在 ${declaredRegion}，但这一档画不出这个容器`,
      });
      continue;
    }
    if (result.region !== declaredRegion) {
      const reason = result.placementSource === 'layout'
        ? 'layout-region-mismatch'
        : result.placementSource === 'family' ? 'family-inherited' : 'derived-fallback';
      items.push({
        ...base,
        code: 'absent-in-layout',
        severity: reason === 'derived-fallback' || reason === 'layout-region-mismatch' ? 'warn' : 'info',
        slot,
        region: result.region,
        placementSource: result.placementSource,
        declaredRegion,
        declaredRegionSource: layoutDecl !== undefined ? 'layout' : 'family',
        repairOwner: 'asset',
        evidence: { ...evidenceBase, reason, from: declaredRegion, to: result.region },
        message: `${layout.id}/${algorithmId}/${breakpoint} 的 ${slot} 原声明在 ${declaredRegion}，最终落在 ${result.region}（${result.placementSource}）`,
      });
    }
  }
  return { items, failures };
}

/**
 * 一套外壳的全局诊断：每个算法 × 三个断点各跑一次，再补应用侧的接线事实。
 * 应用侧三件事分开记，禁止合并成一个数字：声明了几条要求、运行时有没有接、声明降级与求值授权各多少。
 */
export function diagnoseShell(
  layout: PartitionLayout,
  options: ShellDiagnosisOptions = {},
): readonly ShellAssetDiagnosis[] {
  const items: ShellAssetDiagnosis[] = [];
  for (const algorithm of layout.layouts) {
    items.push(...staticChecks(layout, algorithm.id));
    for (const breakpoint of ['desktop', 'tablet', 'mobile'] as const) {
      items.push(...diagnoseRun(layout, algorithm.id, breakpoint, options).items);
    }
  }
  const declaredRequirements = options.runtimeWiring?.declaredRequirements ?? 0;
  const runtimeWired = options.runtimeWiring?.requirementsWired ?? false;
  // 能力声明按「每套算法的有效声明」统计：档级覆盖优先，没覆盖才回落族级。
  // 只看 layout.slots 会漏掉只有某套算法声明了降级的情况。
  const effectiveOf = (algorithmId: string, slot: string): ShellSlotCapability | undefined =>
    layout.layoutSlots?.[algorithmId]?.[slot] ?? layout.slots[slot];
  const slotsOfAlgorithm = (algorithmId: string): readonly string[] =>
    [...new Set([...Object.keys(layout.slots), ...Object.keys(layout.layoutSlots?.[algorithmId] ?? {})])].sort();
  const declaredByAlgorithm: Record<string, string[]> = {};
  for (const algorithm of layout.layouts) {
    declaredByAlgorithm[algorithm.id] = slotsOfAlgorithm(algorithm.id)
      .filter((slot) => effectiveOf(algorithm.id, slot)?.state === 'degraded');
  }
  const declaredTotal = Object.values(declaredByAlgorithm).reduce((total, slots) => total + slots.length, 0);
  // 同一族级降级会在每套算法里各生效一次，124 与 24 不是一回事，两个数都要给，避免读成 124 个不同槽位。
  const declaredDistinct = new Set(Object.values(declaredByAlgorithm).flat()).size;

  // 逐档求值在这里只为统计；某档求不出来时记「不可判定」，不许把异常抛给整族诊断——
  // 那会让前面已经定位好的逐槽结论一起丢掉（真实资产一旦出现定不出形态的槽位就会这样）。
  const runsByAlgorithm = layout.layouts.map((algorithm) => ({
    algorithm: algorithm.id,
    runs: (['desktop', 'tablet', 'mobile'] as const).map((breakpoint) => {
      try {
        return { items: evaluateSlots(layout, breakpoint, algorithm.id, options.requirements) as readonly SlotEvaluation[] | null };
      } catch {
        return { items: null };
      }
    }),
  }));
  const flatRuns = runsByAlgorithm.flatMap((entry) => entry.runs);
  const known = flatRuns.filter((run): run is { items: readonly SlotEvaluation[] } => run.items !== null);
  const evaluationUnavailable = known.length === flatRuns.length ? undefined : `${flatRuns.length - known.length} 档求值失败`;
  const grantedCount = evaluationUnavailable === undefined
    ? known.reduce((total, run) => total + run.items.filter((item) => item.granted !== undefined).length, 0)
    : null;
  const unrealized: string[] = [];
  const undecidable: string[] = [];
  for (const entry of runsByAlgorithm) {
    for (const slot of declaredByAlgorithm[entry.algorithm] ?? []) {
      const target = effectiveOf(entry.algorithm, slot)?.degradation?.target;
      if (target === undefined) { unrealized.push(`${entry.algorithm}/${slot}`); continue; }
      const carried = entry.runs.some((run) => run.items?.some((item) => item.slot === target) === true);
      if (carried) continue;
      (entry.runs.every((run) => run.items !== null) ? unrealized : undecidable).push(`${entry.algorithm}/${slot}`);
    }
  }
  items.push({
    code: 'capability-uncovered',
    severity: 'info',
    layout: layout.id,
    algorithm: '*',
    breakpoint: '*',
    repairOwner: 'application',
    evidence: {
      declaredRequirements,
      runtimeWired,
      declaredDegraded: declaredTotal,
      declaredDegradedDistinctSlots: declaredDistinct,
      declaredDegradedByAlgorithm: declaredByAlgorithm,
      runtimeGranted: grantedCount,
      declaredDegradedUnrealized: unrealized,
      declaredDegradedUndecidable: undecidable,
      ...(evaluationUnavailable === undefined ? {} : { evaluationUnavailable }),
      note: '声明层 degraded 与求值层 granted 是两种语义，禁止合并计数；runtimeGranted 为 null 表示求值不可得',
    },
    message: `${layout.id}：应用声明能力要求 ${declaredRequirements} 条，运行时${runtimeWired ? '已' : '未'}接入；声明降级 ${declaredTotal} 条（按 ${layout.layouts.length} 套算法的有效声明计，去重后 ${declaredDistinct} 个槽位）、求值授权降级 ${grantedCount === null ? '不可判定' : `${grantedCount} 条`}（两套语义）`,
  });
  // 声明完整性提示：入口形态声明了承载位，却没声明「承载位里完整内容的最低可用尺寸」。
  // 这不是失败、也不进修复清单——静态层拿它判不了任何结论，只把还没量过的地方如实记账。
  // 一个形态在多少套算法里被绑都一样，所以按 (槽位, 形态) 去重，挂在族级（algorithm '*'）。
  const declaredSlotsAll = new Set<string>([
    ...Object.keys(layout.slots),
    ...layout.layouts.flatMap((algorithm) => Object.keys(layout.layoutSlots?.[algorithm.id] ?? {})),
  ]);
  for (const slot of [...declaredSlotsAll].sort()) {
    const id = slotIdOf(slot);
    if (id === undefined) continue;
    for (const definition of presentationsOf(id)) {
      if (definition.mount !== 'trigger' || definition.surface === undefined || definition.surfaceMin !== undefined) continue;
      items.push({
        code: 'surface-unverified',
        severity: 'info',
        layout: layout.id,
        algorithm: '*',
        breakpoint: '*',
        slot,
        repairOwner: 'asset',
        evidence: { presentation: definition.id, surface: definition.surface, surfaceMin: null },
        message: `${layout.id}：${slot} 的入口形态「${definition.id}」声明了承载位 ${definition.surface}，但没声明承载位里完整内容的最低可用尺寸——运行时尚无法判定内容是否放得下`,
      });
    }
  }
  return items;
}

/**
 * 替代落区证据：这个槽位在别处装得下吗。诊断归因要它作证，审查人也要能单独复核，
 * 所以给一个薄封装，而不是让人去猜 forced 条目里的 alternatives 是怎么算的。
 */
export function alternativesOf(
  layout: PartitionLayout,
  algorithmId: string,
  breakpoint: ShellBreakpoint,
  slot: string,
  options: ShellDiagnosisOptions = {},
): readonly { readonly region: string; readonly presentation: string }[] {
  const algorithm = algorithmOfLayout(layout, algorithmId);
  const grid = resolvePartitionGrid(layout, algorithm, breakpoint);
  const placement = placementAt(
    layout.layoutSlots?.[algorithmId]?.[slot] ?? layout.slots?.[slot],
    breakpoint,
  );
  if (placement === undefined) return [];
  const mainRegion = placementAt(bindingsFor(scopedLayoutFor(layout, algorithmId, breakpoint), algorithmId).main, breakpoint)?.region;
  return alternativesFor(
    layout, algorithm, breakpoint, slot, placement,
    [...new Set([...grid.visibleRegions, ...grid.drawerRegions])], mainRegion, options,
  );
}

/** 只需要「本档某槽位落在哪、为什么」时读这里；返回的是求值结论，不是诊断。 */
export function evaluationOf(layout: PartitionLayout, algorithmId: string, breakpoint: ShellBreakpoint, slot: string): SlotEvaluation | undefined {
  return evaluateSlots(layout, breakpoint, algorithmId).find((item) => item.slot === slot);
}
