import type { LayoutTrack } from '../layout-tracks/contract.d.ts';

export declare const SHELL_LAYOUT_SCHEMA_ID: 'kaiwu.shell-layout/3';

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

/** 对标许可证白名单：只列可商业闭源使用的（Apache-2.0 另需保留 NOTICE）；`proprietary` 表示自有无对标。 */
export declare const SHELL_LAYOUT_LICENSES: readonly ['MIT', 'Apache-2.0', 'BSD-3-Clause', 'proprietary'];
export type ShellLayoutLicense = 'MIT' | 'Apache-2.0' | 'BSD-3-Clause' | 'proprietary';

export interface ShellLayoutSource {
  readonly product: string;
  readonly kind: ShellLayoutSourceKind;
  readonly basis: string;
  readonly url?: string;
  /** 必填；自有无对标写 `proprietary`。缺失即校验失败，避免来源不明的档进层。 */
  readonly license: ShellLayoutLicense;
  /** 除 `proprietary` 外必填，保证许可证可复核。 */
  readonly licenseUrl?: string;
}

export declare const SHELL_APPEARANCE_PROFILES: readonly ['ant-design', 'github', 'atlassian', 'carbon', 'vs-code', 'material', 'kaiwu'];
export type ShellAppearanceProfile = 'ant-design' | 'github' | 'atlassian' | 'carbon' | 'vs-code' | 'material' | 'kaiwu';

export declare const SHELL_APPEARANCE_DENSITIES: readonly ['comfortable', 'standard', 'compact'];
export type ShellAppearanceDensity = 'comfortable' | 'standard' | 'compact';

/** 外观档：令牌覆盖 + 少量结构差异；几何仍由 grid 决定。 */
export interface ShellLayoutAppearance {
  readonly profile: ShellAppearanceProfile;
  readonly density?: ShellAppearanceDensity;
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
  readonly schema: 'kaiwu.shell-layout/3';
  readonly id: string;
  readonly title: string;
  /** 主内容区容器 id：由布局显式声明，不由运行时按面积猜。 */
  readonly mainContainer: string;
  readonly source: ShellLayoutSource;
  /** 这套布局的外观语汇与密度；必填。 */
  readonly appearance: ShellLayoutAppearance;
  /** 参数档：继承同一外壳内另一套算法，只写要变的轴。 */
  readonly extends?: string;
  readonly description?: string;
  readonly grid: ShellGrid;
  /** 平板档：必填，不接受「沿用桌面」缺省。 */
  readonly tablet: ShellGrid;
  /** 手机档：必填。 */
  readonly mobile: ShellGrid;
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
