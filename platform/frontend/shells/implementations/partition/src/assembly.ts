/**
 * 分区外壳模型：把「外壳 + 选定的布局算法 + 断点」变成一份可直接渲染的格子清单。
 *
 * 纯数据、不碰 DOM、不读全局，React / Vue 绑定都从这里取同一份模型。
 * 切换算法只换 algorithmId，切换外壳只换 layout，业务页面与绑定代码都不改。
 *
 * **槽位结论不在本文件里算**：落区、形态、段位、排除原因全部来自 `evaluateSlots`，
 * 这里只把它们按区分桶、配上几何（轨道宽度、密度、类名）。装配如果自己挑形态，
 * 预览页和真实页面就会给出两个答案，所以这条线不许再长回去。
 */

import {
  type ShellBreakpoint,
  type ShellCapabilityGrant,
  type ShellSlotCapabilityRequirement,
  type ShellSlotId,
  type ShellSlotMountMode,
  type ShellSlotSection,
  type ShellSurface,
} from '../../../../../public/contracts/shell-slots/src/index.ts';
import type { ShellLayoutAlgorithm } from '../../../../../public/contracts/shell-layout/src/index.ts';
import type { PartitionLayout, PartitionRegionSpec } from './declaration.ts';
import { algorithmOfLayout } from './declaration.ts';
import { declarationFor } from './binding-rules.ts';
import { evaluateSlots, presentedOf, scopedLayoutFor, type SlotOutcome } from './evaluation.ts';
import { densityAt, regionCss, regionCssClass, resolvePartitionGrid } from './geometry.ts';

export interface PartitionSlotEntry {
  readonly id: string;
  /** 求值结论原文：预览要回答「为什么是这样」时只读它，不另存副本。 */
  readonly outcome: SlotOutcome;
  /** 选中形态；不可承载时没有——渲染层据此不许把它当正常形态挂上去。 */
  readonly presentation?: string;
  readonly order: number;
  /** 按哪种方式挂载：就地展开 / 收成入口走承载位 / 让位。取自形态声明，不取自求值。 */
  readonly mount?: ShellSlotMountMode;
  /** mount 为 trigger 时用的承载位。 */
  readonly surface?: ShellSurface;
  /** 区内段位：区首 / 主体 / 区尾，由契约的段位表决定，不由形状自己摆。 */
  readonly section: ShellSlotSection;
  /** 这一格分到的尺寸（像素），来自求值器的共享预算。 */
  readonly share: { readonly width: number; readonly height: number };
  /** 没被选中的形态与原因：预览页回答「为什么不是另一种样子」直接读这里。 */
  readonly rejected: readonly { readonly id: string; readonly reason: string }[];
  /** 静态空间证据强度：共享预算时是 shared-unknown，预览不许声称「已证明放得下」。 */
  readonly spaceCertainty: string;
  /** 这个结论能不能当空间可行性证明。 */
  readonly feasibility: string;
  /** 应用授权放弃的某项能力与退到的形态。 */
  readonly granted?: readonly ShellCapabilityGrant[];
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
  /** 外观档：这套布局用哪套外观语汇（令牌覆盖 + 结构差异由 `appearance/profiles/<id>.css` 提供）。 */
  readonly profile: string;
  /** 密度档：同一外观语汇下的松紧，由布局声明，不由运行时按宽度猜。 */
  readonly appearanceDensity: string;
  /** 这套布局声明的动效种类（去重）：渲染层写进 `data-kw-motion`，CSS 只对声明过的部件做过渡。 */
  readonly motion: readonly string[];
  readonly style: string;
  readonly cells: readonly PartitionCell[];
  /** 窄屏被摘出栅格、改由承载位承接的区域。 */
  readonly drawers: readonly PartitionCell[];
  /** 浮层槽位：不占格子，覆盖在内容之上。 */
  readonly floating: readonly PartitionSlotEntry[];
}

function cellOf(
  layout: PartitionLayout,
  algorithm: ShellLayoutAlgorithm,
  region: PartitionRegionSpec,
  breakpoint: ShellBreakpoint,
  byRegion: ReadonlyMap<string, readonly PartitionSlotEntry[]>,
): PartitionCell {
  const density = densityAt(layout, algorithm, region.id, breakpoint);
  return {
    regionId: region.id,
    label: region.label,
    axis: region.axis,
    ...(region.sticky === undefined ? {} : { sticky: region.sticky }),
    density,
    className: regionCssClass(region.id),
    regionCss: regionCss(region, density, breakpoint),
    // 段位与先后由求值器给，这里只按 order 摆整齐。
    slots: [...(byRegion.get(region.id) ?? [])].sort((left, right) => left.order - right.order),
  };
}

export function createPartitionModel(
  layout: PartitionLayout,
  breakpoint: ShellBreakpoint = 'desktop',
  algorithmId: string = layout.defaultLayout,
  requirements?: Readonly<Partial<Record<ShellSlotId, ShellSlotCapabilityRequirement>>>,
): PartitionShellModel {
  const algorithm = algorithmOfLayout(layout, algorithmId);
  const resolved = resolvePartitionGrid(layout, algorithm, breakpoint);
  // 只算这一档真画出来的容器：声明指向本档没画的区，那一条在本档不存在。
  const scoped = scopedLayoutFor(layout, algorithm.id, breakpoint);
  const regionById = new Map(scoped.regions.map((region) => [region.id, region]));
  const floating: PartitionSlotEntry[] = [];
  const byRegion = new Map<string, PartitionSlotEntry[]>();
  for (const evaluation of evaluateSlots(layout, breakpoint, algorithm.id, requirements)) {
    const presented = presentedOf(evaluation);
    const entry: PartitionSlotEntry = {
      id: evaluation.slot,
      outcome: evaluation.outcome,
      ...(presented === undefined ? {} : { presentation: presented.presentation }),
      order: evaluation.order,
      ...(presented === undefined ? {} : { mount: presented.mount }),
      ...(presented?.surface === undefined ? {} : { surface: presented.surface }),
      section: evaluation.section,
      share: evaluation.share,
      rejected: evaluation.rejected,
      spaceCertainty: evaluation.spaceCertainty,
      feasibility: evaluation.feasibility,
      ...(evaluation.granted === undefined ? {} : { granted: evaluation.granted }),
    };
    // 浮层不占格子：槽位自己声明了浮层锚点，就整块覆盖在它借坐标系的区之上。
    if (evaluation.floating) {
      floating.push(entry);
      continue;
    }
    const bucket = byRegion.get(evaluation.region) ?? [];
    bucket.push(entry);
    byRegion.set(evaluation.region, bucket);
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
    profile: algorithm.appearance.profile,
    appearanceDensity: algorithm.appearance.density ?? 'standard',
    motion: [...new Set((algorithm.motion ?? []).map((item) => item.kind))].sort(),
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
