/**
 * 分区几何：把声明里的 grid 落成 CSS，并在窄屏把侧区从 grid 摘出去转抽屉。
 *
 * 窄屏不做第二套声明：所有布局共用同一条收敛规则——整列都是可抽屉区的列直接摘掉、
 * 因此变空的行跟着删。这样 13 种布局在三种断点下都只有一条几何来源。
 */

import type { ShellBreakpoint } from '../../../../../public/contracts/shell-slots/src/index.ts';
import type { PartitionGrid, PartitionLayout } from './declaration.ts';

export interface ResolvedPartitionGrid {
  readonly areas: readonly string[];
  readonly columns: readonly string[];
  readonly rows: readonly string[];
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

function matrixOf(areas: readonly string[]): string[][] {
  return areas.map((row) => row.trim().split(/\s+/));
}

function cellTokens(matrix: readonly (readonly string[])[]): readonly string[] {
  return [...new Set(matrix.flat())];
}

/**
 * 窄屏收敛：把被抽屉化的区从每层摘掉，剩下的层按原顺序排成一列。
 * 一列而不是「保留原列」——侧区走抽屉后不该再占着 232px 的空白列。
 */
function singleColumn(grid: PartitionGrid, drop: ReadonlySet<string>): PartitionGrid {
  const matrix = matrixOf(grid.areas);
  const representatives: string[] = [];
  const heights: string[] = [];
  matrix.forEach((row, index) => {
    const kept = row.filter((token) => !drop.has(token));
    if (kept.length === 0) return;
    const head = kept[0];
    if (head === undefined) return;
    if (representatives.includes(head)) return;
    representatives.push(head);
    heights.push(grid.rows[index] ?? '1fr');
  });
  if (representatives.length === 0) return grid;
  return { areas: representatives, columns: ['1fr'], rows: heights };
}

function gridFor(layout: PartitionLayout, breakpoint: ShellBreakpoint): PartitionGrid {
  if (breakpoint === 'desktop') return layout.grid;
  const declared = breakpoint === 'tablet' ? layout.tablet : layout.mobile;
  if (declared) return declared;
  const drop = new Set(layout.drawerRegions ?? []);
  if (drop.size === 0) return layout.grid;
  return singleColumn(layout.grid, drop);
}

function styleOf(grid: PartitionGrid): string {
  const areas = grid.areas.map((row) => `"${row}"`).join(' ');
  return [
    `grid-template-areas:${areas}`,
    `grid-template-columns:${grid.columns.join(' ')}`,
    `grid-template-rows:${grid.rows.join(' ')}`,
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

export function partitionGeometry(
  layout: PartitionLayout,
  breakpoint: ShellBreakpoint = 'desktop',
): PartitionGeometry {
  return { layoutId: layout.id, breakpoint, grid: resolvePartitionGrid(layout, breakpoint) };
}
