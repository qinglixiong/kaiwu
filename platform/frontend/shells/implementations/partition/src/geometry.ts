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

import type { ShellBreakpoint } from '../../../../../public/contracts/shell-slots/src/index.ts';
import type { LayoutRegionRect, LayoutTrack } from '../../../../../public/contracts/layout-tracks/src/index.ts';
import { layoutTracksCss, resolveLayoutRegions } from '../../../../../public/contracts/layout-tracks/src/index.ts';
import type { PartitionGrid, PartitionLayout } from './declaration.ts';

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

function gridFor(layout: PartitionLayout, breakpoint: ShellBreakpoint): PartitionGrid {
  if (breakpoint === 'desktop') return layout.grid;
  const declared = breakpoint === 'tablet' ? layout.tablet : layout.mobile;
  if (declared) return declared;
  if (breakpoint === 'mobile') return singleColumn(layout.grid, new Set(layout.drawerRegions ?? []));
  // 平板档：形态没声明 tablet 就先沿用桌面轨道；收窄要连带切密度档，属于下一批的折叠档。
  return layout.grid;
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

export function partitionGeometry(
  layout: PartitionLayout,
  breakpoint: ShellBreakpoint = 'desktop',
): PartitionGeometry {
  return { layoutId: layout.id, breakpoint, grid: resolvePartitionGrid(layout, breakpoint) };
}
