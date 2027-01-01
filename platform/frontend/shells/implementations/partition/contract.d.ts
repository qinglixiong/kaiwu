/**
 * 分区外壳契约面。
 *
 * 13 种外壳级布局共用一套声明形状：一条布局只说「有哪几个区、各占哪块格子」，
 * 槽位落区与呈现形态由区域集合推导，几何按断点从同一份声明收敛。
 */

import type {
  ShellBreakpoint,
  ShellFeatureCapability,
  ShellFeatureId,
  ShellLayoutDeclaration,
  ShellRegionRole,
  ShellSlotCapability,
  ShellSlotId,
} from '../../../../../public/contracts/shell-slots/src/index.ts';

export type PartitionLayoutId =
  | 'full-canvas'
  | 'header-content'
  | 'sidebar-content'
  | 'rail-content'
  | 'rail-panel-content'
  | 'header-sidebar-content'
  | 'header-full-sidebar-content'
  | 'header-sidebar-content-footer'
  | 'header-tabs-content'
  | 'header-tabs-sidebar-content-footer'
  | 'header-content-bottomnav'
  | 'sidebar-content-panel-footer'
  | 'header3-sidebar-content-footer';

export interface PartitionGrid {
  readonly areas: readonly string[];
  readonly columns: readonly string[];
  readonly rows: readonly string[];
}

export interface PartitionRegionSpec {
  readonly id: string;
  readonly label: string;
  readonly role: ShellRegionRole;
  readonly description: string;
}

export interface PartitionLayout {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly regions: readonly PartitionRegionSpec[];
  readonly grid: PartitionGrid;
  readonly tablet?: PartitionGrid;
  readonly mobile?: PartitionGrid;
  readonly drawerRegions?: readonly string[];
}

export interface ResolvedPartitionGrid {
  readonly areas: readonly string[];
  readonly columns: readonly string[];
  readonly rows: readonly string[];
  readonly visibleRegions: readonly string[];
  readonly drawerRegions: readonly string[];
  readonly style: string;
}

export interface PartitionSlotEntry {
  readonly id: string;
  readonly presentation: string;
  readonly order: number;
}

export interface PartitionCell {
  readonly regionId: string;
  readonly label: string;
  readonly role: ShellRegionRole;
  readonly className: string;
  readonly slots: readonly PartitionSlotEntry[];
}

export interface PartitionShellModel {
  readonly layoutId: string;
  readonly title: string;
  readonly breakpoint: ShellBreakpoint;
  readonly style: string;
  readonly cells: readonly PartitionCell[];
  readonly drawers: readonly PartitionCell[];
  readonly floating: readonly PartitionSlotEntry[];
}

export interface PartitionReactApi {
  readonly createElement: (type: unknown, props?: unknown, ...children: unknown[]) => unknown;
  readonly Fragment: unknown;
}

export interface PartitionShellProps {
  readonly layout: PartitionLayout;
  readonly breakpoint?: ShellBreakpoint;
}

export declare const PARTITION_LAYOUTS: readonly PartitionLayout[];
export declare function partitionLayoutById(id: string): PartitionLayout | undefined;
export declare function bindingsFor(layout: PartitionLayout): Readonly<Record<ShellSlotId, ShellSlotCapability>>;
export declare function featuresFor(layout: PartitionLayout): Readonly<Record<ShellFeatureId, ShellFeatureCapability>>;
export declare function declarationFor(layout: PartitionLayout, version: string): ShellLayoutDeclaration;
export declare function resolvePartitionGrid(layout: PartitionLayout, breakpoint?: ShellBreakpoint): ResolvedPartitionGrid;
export declare function partitionGeometry(layout: PartitionLayout, breakpoint?: ShellBreakpoint): { layoutId: string; breakpoint: ShellBreakpoint; grid: ResolvedPartitionGrid };
export declare function regionCssClass(regionId: string): string;
export declare function createPartitionModel(layout: PartitionLayout, breakpoint?: ShellBreakpoint): PartitionShellModel;
export declare function shellDeclarationOf(layout: PartitionLayout, version?: string): ShellLayoutDeclaration;
export declare function createPartitionShellBinding(React: PartitionReactApi): (props: PartitionShellProps) => unknown;
