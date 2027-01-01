import type { LayoutTrack } from '../layout-tracks/contract.d.ts';

export declare const SHELL_LAYOUT_SCHEMA_ID: 'kaiwu.shell-layout/2';

/** 标准插入单元：容器里摆一个通用入口的最小行高/行宽（见 src 里的实测依据）。 */
export declare const SHELL_INSERT_UNIT_PX: 24;

export interface ShellGrid {
  readonly areas: readonly string[];
  readonly columns: readonly LayoutTrack[];
  readonly rows: readonly LayoutTrack[];
}

export declare const SHELL_MOTION_KINDS: readonly ['region-resize', 'rail-expand', 'drawer-slide', 'overlay-fade'];
export type ShellMotionKind = 'region-resize' | 'rail-expand' | 'drawer-slide' | 'overlay-fade';

export interface ShellMotionDeclaration {
  readonly target: string;
  readonly kind: ShellMotionKind;
  readonly token: string;
}

export declare const SHELL_LAYOUT_SOURCE_KINDS: readonly ['spec', 'measured', 'chosen'];
export type ShellLayoutSourceKind = 'spec' | 'measured' | 'chosen';

export interface ShellLayoutSource {
  readonly product: string;
  readonly kind: ShellLayoutSourceKind;
  readonly basis: string;
  readonly url?: string;
}

export interface ShellLayoutAlgorithm {
  readonly schema: 'kaiwu.shell-layout/2';
  readonly id: string;
  readonly title: string;
  /** 主内容区容器 id：由布局显式声明，不由运行时按面积猜。 */
  readonly mainContainer: string;
  readonly source: ShellLayoutSource;
  readonly description?: string;
  readonly grid: ShellGrid;
  readonly tablet?: ShellGrid;
  readonly mobile?: ShellGrid;
  readonly motion?: readonly ShellMotionDeclaration[];
}

export interface ShellLayoutAlgorithmValidation {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

export declare function validateShellLayoutAlgorithm(value: unknown): ShellLayoutAlgorithmValidation;
