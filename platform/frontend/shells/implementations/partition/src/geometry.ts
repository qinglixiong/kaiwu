/**
 * 分区几何：把布局算法的轨道策略落成 CSS，并按断点做阶梯降级。
 *
 * 尺寸只认两处：算法里的轨道（`layouts/<id>.json`）和 `layout-tracks` 契约的五档策略。
 * 这里只做「取哪一份栅格」——桌面原样、平板取算法声明的 tablet 档、手机走承载位 + 单列。
 *
 * 密度不再是声明字段：区在某档下有多紧，由它实际分到的宽度派生（`regionDensityOf`）。
 * 所以侧栏写 200 就是紧凑档、写 64 就是图标档，不需要在区声明里再抄一遍密度。
 *
 * 需要像素几何的消费方（资产中心画布、测试）用 `resolvePartitionRegions`，
 * 它和 CSS 用的是同一份轨道求解，不会一个说 232、一个说 240。
 */

import type { ShellBreakpoint, ShellContainerPosition, ShellSlotBudget, ShellSurface } from '../../../../../public/contracts/shell-slots/src/index.ts';
import { SHELL_BREAKPOINTS, SHELL_SURFACES, regionDensityOf, surfaceBudgetOf } from '../../../../../public/contracts/shell-slots/src/index.ts';
import type { LayoutRegionRect, LayoutTrack } from '../../../../../public/contracts/layout-tracks/src/index.ts';
import { LAYOUT_BREAKPOINT_REFERENCE_VIEWPORT, layoutTracksCss, resolveLayoutRegions } from '../../../../../public/contracts/layout-tracks/src/index.ts';
import type { ShellGrid, ShellLayoutAlgorithm } from '../../../../../public/contracts/shell-layout/src/index.ts';
import type { PartitionLayout, PartitionRegionSpec } from './declaration.ts';

export interface ResolvedPartitionGrid {
  readonly areas: readonly string[];
  readonly columns: readonly LayoutTrack[];
  readonly rows: readonly LayoutTrack[];
  /** 出现在栅格里的区域 id，顺序即声明顺序。 */
  readonly visibleRegions: readonly string[];
  /** 被移出栅格、改由承载位（抽屉/浮层）承接的区域。 */
  readonly drawerRegions: readonly string[];
  /** 可内联到 `style` 的几何声明。 */
  readonly style: string;
}

export interface PartitionGeometry {
  readonly layoutId: string;
  readonly algorithmId: string;
  readonly breakpoint: ShellBreakpoint;
  readonly grid: ResolvedPartitionGrid;
}

/**
 * 区自身的滚动与粘附：外壳一旦撑满视口，就该说清「谁滚」。
 * `region` 的区自己滚（面板不把整页顶走），`page` 的区随页滚；sticky 的区整页滚时钉边。
 */
export function regionCss(region: PartitionRegionSpec, density: string, breakpoint: ShellBreakpoint): string {
  const parts: string[] = [];
  if (region.scroll === 'region') {
    parts.push('overflow:auto', 'overscroll-behavior:contain', 'min-height:0');
  } else if (region.sticky) {
    const edge = region.sticky;
    parts.push('position:sticky', `z-index:${edge === 'bottom' ? 2 : 3}`, `${edge}:0`);
  }
  if (region.safeArea) {
    const edge = region.sticky === 'bottom' ? 'bottom' : 'top';
    parts.push(`padding-${edge}:max(var(--kw-shell-safe-${edge},0px), env(safe-area-inset-${edge}))`);
  }
  if (density === 'icon') parts.push('overflow-x:hidden');
  void breakpoint;
  return parts.join(';');
}

export function regionCssClass(regionId: string): string {
  return `kw-pt-${regionId}`;
}

function matrixOf(areas: readonly string[]): readonly (readonly string[])[] {
  return areas.map((row) => row.trim().split(/\s+/));
}

function cellTokens(matrix: readonly (readonly string[])[]): readonly string[] {
  return [...new Set(matrix.flat())];
}

const FLUID: LayoutTrack = Object.freeze({ kind: 'flex', weight: 1 });

/**
 * 这个档被收进抽屉的区。
 *
 * 抽屉只发生在窄屏，而且只针对「这套布局真正摆出来的区」：桌面没出现的容器是这套布局没用它，
 * 不是被收进了抽屉。按 `surfaces.drawer` 去猜会把没用到的容器也算成抽屉，装配时视角收不窄。
 * 装配、诊断、预算三处读同一份结论，不各自再推一遍。
 */
export function drawerRegionsOf(
  layout: PartitionLayout,
  algorithm: ShellLayoutAlgorithm,
  breakpoint: ShellBreakpoint,
): readonly string[] {
  if (breakpoint !== 'mobile') return [];
  const desktopTokens = cellTokens(matrixOf(algorithm.grid.areas));
  const declared = layout.surfaces ?? {};
  return layout.regions
    .map((region) => region.id)
    .filter((id) => SHELL_SURFACES.some((surface) => (declared[surface] ?? []).includes(id)) && desktopTokens.includes(id));
}

/** 某个区声明成了哪个承载位；没声明返回 undefined。 */
function surfaceOf(layout: PartitionLayout, regionId: string): ShellSurface | undefined {
  const declared = layout.surfaces ?? {};
  return SHELL_SURFACES.find((surface) => (declared[surface] ?? []).includes(regionId));
}

/**
 * 手机档收敛：把走承载位的区整列摘掉，剩下的层按原顺序排成一列。
 * 一列而不是「保留原列」——侧区走抽屉后不该再占着 232px 的空白列。
 *
 * 每行留谁：**弹性列上的区**（内容区就在弹性列），不是「这一行第一个活着的 token」。
 * 按顺序取首个会在同一条横带并排时把内容挤掉：`side content` 里 side 排前面，
 * 侧栏没声明抽屉的那几个档就只剩侧栏、连内容区都消失（推导连 main 都推不出来）。
 * 判据只用轨道事实，不问区叫什么名字。
 */
function singleColumn(grid: ShellGrid, drop: ReadonlySet<string>): ShellGrid {
  const matrix = matrixOf(grid.areas);
  const flexible = new Set<number>();
  grid.columns.forEach((track, index) => {
    if (track.kind === 'flex') flexible.add(index);
  });
  const representatives: string[] = [];
  const heights: LayoutTrack[] = [];
  matrix.forEach((row, index) => {
    const kept = row
      .map((token, column) => ({ token, column }))
      .filter((cell) => !drop.has(cell.token));
    const content = kept.find((cell) => flexible.has(cell.column)) ?? kept[0];
    if (content === undefined) return;
    if (representatives.includes(content.token)) return;
    representatives.push(content.token);
    heights.push(grid.rows[index] ?? FLUID);
  });
  if (representatives.length === 0) return grid;
  return { areas: representatives, columns: [FLUID], rows: heights };
}

export function gridAt(layout: PartitionLayout, algorithm: ShellLayoutAlgorithm, breakpoint: ShellBreakpoint): ShellGrid {
  if (breakpoint === 'desktop') return algorithm.grid;
  const declared = breakpoint === 'tablet' ? algorithm.tablet : algorithm.mobile;
  if (declared) return declared;
  if (breakpoint === 'mobile') return singleColumn(algorithm.grid, new Set(layout.surfaces.drawer ?? []));
  // 平板档：算法没声明 tablet 就沿用桌面轨道。
  return algorithm.grid;
}

function styleOf(grid: ShellGrid): string {
  const areas = grid.areas.map((row) => `"${row}"`).join(' ');
  return [
    `grid-template-areas:${areas}`,
    `grid-template-columns:${layoutTracksCss(grid.columns)}`,
    `grid-template-rows:${layoutTracksCss(grid.rows)}`,
  ].join(';');
}

/** 解析某个断点下的最终几何。 */
export function resolvePartitionGrid(
  layout: PartitionLayout,
  algorithm: ShellLayoutAlgorithm,
  breakpoint: ShellBreakpoint = 'desktop',
): ResolvedPartitionGrid {
  const grid = gridAt(layout, algorithm, breakpoint);
  const tokens = cellTokens(matrixOf(grid.areas));
  const declared = new Set(layout.regions.map((region) => region.id));
  const visibleRegions = layout.regions
    .map((region) => region.id)
    .filter((id) => tokens.includes(id) && declared.has(id));
  return { ...grid, visibleRegions, drawerRegions: drawerRegionsOf(layout, algorithm, breakpoint), style: styleOf(grid) };
}

/** 某个断点 + 给定视口尺寸下，每个区的像素矩形。与 CSS 同一份轨道求解。 */
export function resolvePartitionRegions(
  layout: PartitionLayout,
  algorithm: ShellLayoutAlgorithm,
  breakpoint: ShellBreakpoint,
  size: { readonly width: number; readonly height: number; readonly gap?: number },
): readonly LayoutRegionRect[] {
  const grid = gridAt(layout, algorithm, breakpoint);
  return resolveLayoutRegions(grid.areas, grid.columns, grid.rows, size);
}

/**
 * 某区在本断点下能分到的空间，供槽位定形态。
 *
 * 不读浏览器实测：用断点基准视口跑同一份轨道求解，于是 `fixed` 轨道给精确像素（侧栏 232 就是 232），
 * `flex` 轨道给出该断点下的实际分配。所以侧栏写窄了、导航树自动收成紧凑树或图标轨，
 * 不需要为某套布局在规则里单开一条。区不在栅格里（走承载位）时返回无上限，由形态清单兜底。
 */
export function regionTrackBudget(
  layout: PartitionLayout,
  algorithm: ShellLayoutAlgorithm,
  regionId: string,
  breakpoint: ShellBreakpoint,
): ShellSlotBudget {
  const grid = gridAt(layout, algorithm, breakpoint);
  const size = LAYOUT_BREAKPOINT_REFERENCE_VIEWPORT[breakpoint];
  const rect = resolveLayoutRegions(grid.areas, grid.columns, grid.rows, size).find((item) => item.id === regionId);
  if (rect !== undefined) return { width: rect.width, height: rect.height };
  // 走承载位的区不在栅格里，没有轨道——但它的盒子由承载位本身确定，按盒子给预算。
  // 拿不到盒子才是「未知」，那时才回哨兵，调用方不许把哨兵当成够大。
  if (drawerRegionsOf(layout, algorithm, breakpoint).includes(regionId)) {
    const surface = surfaceOf(layout, regionId);
    const box = surface === undefined ? undefined : surfaceBudgetOf(surface, size);
    if (box !== undefined) return box;
  }
  return { width: Number.MAX_SAFE_INTEGER, height: Number.MAX_SAFE_INTEGER };
}

/**
 * 容器在这个档的文档流序位：由 `grid.areas` 按行优先、行内按列的顺序扫描，容器首次出现的格子就是它的位置。
 *
 * 三条硬规矩：一个容器跨多个格子只算一次；不看 `regions` 的候选池声明顺序；不看区的 id 或显示名。
 * 只有一个容器时它既是首个也是末个，所以钉在末位的形态在单容器外壳里同样成立。
 */
export function containerPositionsOf(areas: readonly string[]): ReadonlyMap<string, ShellContainerPosition> {
  const firstSeen = new Map<string, number>();
  for (const row of areas) {
    for (const token of row.trim().split(/\s+/)) {
      if (token.length === 0 || firstSeen.has(token)) continue;
      firstSeen.set(token, firstSeen.size);
    }
  }
  const ordered = [...firstSeen.entries()].sort((left, right) => left[1] - right[1]).map(([token]) => token);
  const positions = new Map<string, ShellContainerPosition>();
  ordered.forEach((token, index) => positions.set(token, Object.freeze({ isFirst: index === 0, isLast: index === ordered.length - 1 })));
  return positions;
}

/** 某个容器在某档的序位；这个容器在本档没出现时返回 undefined，判定按「不校验」处理。 */
export function containerPositionOf(
  layout: PartitionLayout,
  algorithm: ShellLayoutAlgorithm,
  regionId: string,
  breakpoint: ShellBreakpoint,
): ShellContainerPosition | undefined {
  return containerPositionsOf(gridAt(layout, algorithm, breakpoint).areas).get(regionId);
}

/** 区在某档下的密度：由它实际分到的宽度派生，不是声明出来的。 */
export function densityAt(
  layout: PartitionLayout,
  algorithm: ShellLayoutAlgorithm,
  regionId: string,
  breakpoint: ShellBreakpoint,
): string {
  return regionDensityOf(regionTrackBudget(layout, algorithm, regionId, breakpoint).width);
}

/** 外壳在某个断点下的列宽与行高，供资产中心展示「这套算法长什么样」。 */
export function partitionGeometry(
  layout: PartitionLayout,
  algorithm: ShellLayoutAlgorithm,
  breakpoint: ShellBreakpoint = 'desktop',
): PartitionGeometry {
  return { layoutId: layout.id, algorithmId: algorithm.id, breakpoint, grid: resolvePartitionGrid(layout, algorithm, breakpoint) };
}

void SHELL_BREAKPOINTS;
