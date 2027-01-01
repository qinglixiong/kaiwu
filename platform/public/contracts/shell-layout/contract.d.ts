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

export declare const SHELL_LAYOUT_SECTIONS: readonly ['leading', 'body', 'trailing'];
export type ShellLayoutSection = 'leading' | 'body' | 'trailing';

/** 一个容器收哪些槽位里的一条：数组顺序即位置；`section` 缺省 body，`anchor` 缺省等于槽位 id。 */
export interface ShellLayoutSlotEntry {
  readonly slot: string;
  readonly section?: ShellLayoutSection;
  readonly anchor?: string;
  readonly presentation?: string;
}

/** 这一档里谁顶替谁：没位置放原槽位时，用 `target` 顶上。 */
export interface ShellLayoutDegradation {
  readonly target: string;
  readonly mode?: 'inline' | 'replace';
}

export interface ShellLayoutAlgorithm {
  readonly schema: 'kaiwu.shell-layout/2';
  readonly id: string;
  readonly title: string;
  /** 主内容区容器 id：由布局显式声明，不由运行时按面积猜。 */
  readonly mainContainer: string;
  readonly source: ShellLayoutSource;
  /** 参数档：继承同一外壳内另一套算法，只写要变的轴。 */
  readonly extends?: string;
  readonly description?: string;
  readonly grid: ShellGrid;
  readonly tablet?: ShellGrid;
  readonly mobile?: ShellGrid;
  /** 每个容器收哪些槽位、按什么顺序、落在哪一段。没列出的容器这一档不收槽位。 */
  readonly containers: Readonly<Record<string, readonly ShellLayoutSlotEntry[]>>;
  /** 这一档里谁顶替谁；没写的槽位不会被顶替。 */
  readonly degraded?: Readonly<Record<string, ShellLayoutDegradation>>;
  readonly motion?: readonly ShellMotionDeclaration[];
}

export interface ShellLayoutAlgorithmValidation {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

export declare function validateShellLayoutAlgorithm(value: unknown): ShellLayoutAlgorithmValidation;

export interface ShellAlgorithmResolution {
  readonly ok: boolean;
  readonly algorithm: ShellLayoutAlgorithm | null;
  readonly errors: readonly string[];
}

/** 把参数档展开成完整算法：自身写了的轴优先，没写的继承；链最多 4 层、不许成环。 */
export declare function resolveShellAlgorithm(id: string, all: readonly ShellLayoutAlgorithm[]): ShellAlgorithmResolution;
