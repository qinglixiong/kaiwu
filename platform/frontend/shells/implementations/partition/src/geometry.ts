/**
 * 分区几何：把声明里的轨道策略落成 CSS，并按断点做阶梯降级。
 *
 * 尺寸不再手写像素字符串：轨道出自 `layout-tracks` 契约的五档策略，
 * 这里只做「取哪一份轨道」——桌面原样、平板收折叠档、手机走抽屉 + 单列。
 * 13 种形态的几何因此只有一套来源，不各写一份断点声明。
 *
 * 需要像素几何的消费方（资产中心画布、测试）用 `resolvePartitionRegions`，
 * 它和 CSS 用的是同一份轨道求解，不会一个说 232、一个说 240。
 */

import type { ShellBreakpoint, ShellSlotBudget } from '../../../../../public/contracts/shell-slots/src/index.ts';
import { SHELL_BREAKPOINTS, SHELL_REGION_DENSITY_WIDTH_PX } from '../../../../../public/contracts/shell-slots/src/index.ts';
import type { LayoutRegionRect, LayoutTrack } from '../../../../../public/contracts/layout-tracks/src/index.ts';
import { LAYOUT_BREAKPOINT_REFERENCE_VIEWPORT, layoutTracksCss, resolveLayoutRegions } from '../../../../../public/contracts/layout-tracks/src/index.ts';
import type { PartitionGrid, PartitionLayout, PartitionRegionSpec } from './declaration.ts';

export interface ResolvedPartitionGrid {
  readonly areas: readonly string[];
  readonly columns: readonly LayoutTrack[];
  readonly rows: readonly LayoutTrack[];
  /** 出现在 grid 里的区域 id，顺序即声明顺序。 */
  readonly visibleRegions: readonly string[];
  /** 被移出 grid、改由抽屉承载的区域。 */
  readonly drawerRegions: readonly string[];
  /** 可内联到 `style` 的几何声明。 */
  readonly style: string;
}

export interface PartitionGeometry {
  readonly layoutId: string;
  readonly breakpoint: ShellBreakpoint;
  readonly grid: ResolvedPartitionGrid;
}

/**
 * 区自身的滚动与粘附：外壳一旦撑满视口，就该说清「谁滚」。
 * `region` 的区自己滚（面板不把整页顶走），`page` 的区随页滚；sticky 的区整页滚时钉边。
 */
export function regionCss(region: PartitionRegionSpec, breakpoint: ShellBreakpoint): string {
  const parts: string[] = [];
  if (region.scroll === 'region') {
    parts.push('overflow:auto', 'overscroll-behavior:contain', 'min-height:0');
  } else if (region.sticky) {
    parts.push('position:sticky', `z-index:${region.role === 'footer' ? 2 : 3}`);
    if (region.role === 'footer') parts.push('bottom:0');
    else parts.push('top:0');
  }
  if (region.safeArea) {
    const edge = region.role === 'footer' ? 'bottom' : 'top';
    parts.push(`padding-${edge}:max(var(--kw-shell-safe-${edge},0px), env(safe-area-inset-${edge}))`);
  }
  if (densityAt({ regions: [region] } as unknown as PartitionLayout, region.id, breakpoint) === 'icon') {
    parts.push('overflow-x:hidden');
  }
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
 * 手机档收敛：把走抽屉的区整列摘掉，剩下的层按原顺序排成一列。
 * 一列而不是「保留原列」——侧区走抽屉后不该再占着 232px 的空白列。
 */
function singleColumn(grid: PartitionGrid, drop: ReadonlySet<string>): PartitionGrid {
  const matrix = matrixOf(grid.areas);
  const representatives: string[] = [];
  const heights: LayoutTrack[] = [];
  matrix.forEach((row, index) => {
    const kept = row.filter((token) => !drop.has(token));
    if (kept.length === 0) return;
    const head = kept[0];
    if (head === undefined) return;
    if (representatives.includes(head)) return;
    representatives.push(head);
    heights.push(grid.rows[index] ?? FLUID);
  });
  if (representatives.length === 0) return grid;
  return { areas: representatives, columns: [FLUID], rows: heights };
}

/**
 * 折叠档是否在这一档生效：`at` 表示「这一档及更窄」。
 * 桌面永远不折叠；tablet 在平板与手机生效；mobile 只在手机生效。
 */
export function collapseActiveAt(
  collapse: { readonly at: ShellBreakpoint } | undefined,
  breakpoint: ShellBreakpoint,
): boolean {
  if (collapse === undefined) return false;
  const order = SHELL_BREAKPOINTS.indexOf(breakpoint);
  const from = SHELL_BREAKPOINTS.indexOf(collapse.at);
  return order >= 0 && from >= 0 && order <= from;
}

/** 某档下这个区实际用的密度：折叠档命中就换成更紧的那一档。 */
export function densityAt(layout: PartitionLayout, regionId: string, breakpoint: ShellBreakpoint): string {
  const region = layout.regions.find((item) => item.id === regionId);
  if (region === undefined) return 'regular';
  if (region.collapse && collapseActiveAt(region.collapse, breakpoint)) return region.collapse.density;
  return region.density;
}

/**
 * 折叠档的像素落实：把属于这个区的那几列换成密度档固定宽，其余轨道不动。
 * 列的归属按 grid areas 判定——某行第 i 格写的就是这个区，那第 i 列就是它的。
 */
function applyCollapse(grid: PartitionGrid, layout: PartitionLayout, breakpoint: ShellBreakpoint): PartitionGrid {
  const targets = new Map<number, number>();
  matrixOf(grid.areas).forEach((row) => {
    row.forEach((token, index) => {
      if (token === '.') return;
      const density = densityAt(layout, token, breakpoint);
      const px = SHELL_REGION_DENSITY_WIDTH_PX[density as 'regular' | 'compact' | 'icon'];
      if (px > 0) targets.set(index, px);
    });
  });
  if (targets.size === 0) return grid;
  const columns = grid.columns.map((track, index) => {
    const px = targets.get(index);
    if (px === undefined) return track;
    return Object.freeze({ kind: 'fixed' as const, px });
  });
  return { ...grid, columns };
}

function gridFor(layout: PartitionLayout, breakpoint: ShellBreakpoint): PartitionGrid {
  if (breakpoint === 'desktop') return layout.grid;
  const declared = breakpoint === 'tablet' ? layout.tablet : layout.mobile;
  if (declared) return applyCollapse(declared, layout, breakpoint);
  if (breakpoint === 'mobile') return applyCollapse(singleColumn(layout.grid, new Set(layout.drawerRegions ?? [])), layout, breakpoint);
  // 平板档：没声明 tablet 就沿用桌面轨道，但折叠档照常生效（侧栏收成图标条）。
  return applyCollapse(layout.grid, layout, breakpoint);
}

function styleOf(grid: PartitionGrid): string {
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
  breakpoint: ShellBreakpoint = 'desktop',
): ResolvedPartitionGrid {
  const grid = gridFor(layout, breakpoint);
  const tokens = cellTokens(matrixOf(grid.areas));
  const declared = new Set(layout.regions.map((region) => region.id));
  const visibleRegions = layout.regions
    .map((region) => region.id)
    .filter((id) => tokens.includes(id) && declared.has(id));
  const drawerRegions = layout.regions
    .map((region) => region.id)
    .filter((id) => !tokens.includes(id));
  return { ...grid, visibleRegions, drawerRegions, style: styleOf(grid) };
}

/** 某个断点 + 给定视口尺寸下，每个区的像素矩形。与 CSS 同一份轨道求解。 */
export function resolvePartitionRegions(
  layout: PartitionLayout,
  breakpoint: ShellBreakpoint,
  size: { readonly width: number; readonly height: number; readonly gap?: number },
): readonly LayoutRegionRect[] {
  const grid = gridFor(layout, breakpoint);
  return resolveLayoutRegions(grid.areas, grid.columns, grid.rows, size);
}

/**
 * 某区在本断点下能分到的空间，供槽位形态定档。
 *
 * 不读浏览器实测：用断点基准视口跑同一份轨道求解，于是 `fixed` 轨道给精确像素（侧栏 232 就是 232），
 * `flex` 轨道给出该断点下的实际分配。所以侧栏写宽了、导航树就自动收成紧凑树，
 * 不需要为某套布局在收拢链里单开一条。区不在网格里（走抽屉 / 浮层）时返回无上限，由区角色兜底形态。
 */
export function regionTrackBudget(grid: PartitionGrid, regionId: string, breakpoint: ShellBreakpoint): ShellSlotBudget {
  const size = LAYOUT_BREAKPOINT_REFERENCE_VIEWPORT[breakpoint];
  const rect = resolveLayoutRegions(grid.areas, grid.columns, grid.rows, size).find((item) => item.id === regionId);
  if (rect === undefined) return { width: Number.MAX_SAFE_INTEGER, height: Number.MAX_SAFE_INTEGER };
  return { width: rect.width, height: rect.height };
}

export function partitionGeometry(
  layout: PartitionLayout,
  breakpoint: ShellBreakpoint = 'desktop',
): PartitionGeometry {
  return { layoutId: layout.id, breakpoint, grid: resolvePartitionGrid(layout, breakpoint) };
}
