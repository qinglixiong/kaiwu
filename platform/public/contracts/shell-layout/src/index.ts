/**
 * 布局算法契约（`kaiwu.shell-layout/1`）：一个外壳下面可以挂的 N 套独立算法。
 *
 * 外壳回答「有哪几个常驻容器」，这个契约回答「这些容器怎么摆、每个轨道给多少」。
 * 两者分开的直接后果：
 *  - 侧栏从 232 改成 200，只需要改这里的一个数字，外壳契约一个字都不动；
 *  - 顶栏通宽还是被侧栏切断，是同一壳下两套算法，不是两个外壳；
 *  - 同一个外壳下可以原地改一套算法，也可以再挂一套并列的，选择权在使用时，不在结构里。
 *
 * 动效也在这层：不同算法对同一个区的过渡要求本来就不同（232 侧栏和 48 图标条的展开不是一回事），
 * 所以「哪个部件要动、动哪一类、引用哪个 token」由算法声明；时长与曲线的实际值由主题定义。
 * 算法只引用 token 名，不写死数值，改动画与改布局互不牵动。
 */

import type { LayoutTrack } from '../../layout-tracks/src/index.ts';
import { validateLayoutTracks } from '../../layout-tracks/src/index.ts';

export const SHELL_LAYOUT_SCHEMA_ID = 'kaiwu.shell-layout/1' as const;

/**
 * 栅格：`areas` 沿用 CSS `grid-template-areas`（跨行跨列天然表达），
 * 轨道走 `layout-tracks` 的五档策略——固定像素 / 按权重分 / 内容自适应 / 上下界 / 不超上限。
 * 这里只存「用哪种算法 + 参数」，所以调宽度是改参数，换算法是换 kind。
 */
export interface ShellGrid {
  readonly areas: readonly string[];
  readonly columns: readonly LayoutTrack[];
  readonly rows: readonly LayoutTrack[];
}

/** 动效能作用的部件类型：常驻区、承载位。 */
export const SHELL_MOTION_KINDS = ['region-resize', 'rail-expand', 'drawer-slide', 'overlay-fade'] as const;
export type ShellMotionKind = (typeof SHELL_MOTION_KINDS)[number];

export interface ShellMotionDeclaration {
  /** 作用部件：区 id，或承载位名（`drawer` / `popover` / `sheet` / `dialog`）。 */
  readonly target: string;
  readonly kind: ShellMotionKind;
  /** 主题 token 名（如 `--kw-motion-duration-md`）；实际时长与曲线由主题定义，这里只引用。 */
  readonly token: string;
}

export interface ShellLayoutAlgorithm {
  readonly schema: typeof SHELL_LAYOUT_SCHEMA_ID;
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  /** 桌面基准栅格。 */
  readonly grid: ShellGrid;
  /** 平板档；缺省沿用桌面轨道，只让窄档折叠规则生效。 */
  readonly tablet?: ShellGrid;
  /** 手机档；缺省按单列 + 承载位推导。 */
  readonly mobile?: ShellGrid;
  /** 这个算法要哪些动效；空数组表示不做过渡。 */
  readonly motion?: readonly ShellMotionDeclaration[];
}

export interface ShellLayoutAlgorithmValidation {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

const SLUG = /^[a-z0-9][a-z0-9-]*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function gridErrors(value: unknown, at: string): string[] {
  if (!isRecord(value)) return [`${at} 必须是对象`];
  const errors: string[] = [];
  const areasRaw = value.areas;
  if (!Array.isArray(areasRaw) || areasRaw.length === 0) errors.push(`${at}.areas 必须是非空数组`);
  else if (areasRaw.some((row) => typeof row !== 'string')) errors.push(`${at}.areas 只能放字符串`);
  for (const axis of ['columns', 'rows'] as const) {
    const tracks = validateLayoutTracks(value[axis], `${at}.${axis}`);
    if (!tracks.ok) errors.push(...tracks.errors);
  }
  if (errors.length > 0) return errors;
  const areas = areasRaw as readonly string[];
  const columns = value.columns as readonly unknown[];
  const rows = value.rows as readonly unknown[];
  areas.forEach((row, index) => {
    const tokens = row.trim().split(/\s+/);
    if (tokens.length !== columns.length) errors.push(`${at}.areas 第 ${index + 1} 行有 ${tokens.length} 格，columns 有 ${columns.length} 列`);
  });
  if (areas.length !== rows.length) errors.push(`${at}.areas 有 ${areas.length} 行，rows 有 ${rows.length} 行`);
  return errors;
}

/** 一套布局算法的完整校验；未知字段、缺字段、行列对不齐都当场报错，不静默回退。 */
export function validateShellLayoutAlgorithm(value: unknown): ShellLayoutAlgorithmValidation {
  const errors: string[] = [];
  if (!isRecord(value)) return { ok: false, errors: ['布局算法必须是对象'] };
  if (value.schema !== SHELL_LAYOUT_SCHEMA_ID) errors.push(`schema 必须是 ${SHELL_LAYOUT_SCHEMA_ID}`);
  if (typeof value.id !== 'string' || !SLUG.test(value.id)) errors.push('id 必须是 kebab-case 标识');
  if (typeof value.title !== 'string' || !value.title.trim()) errors.push('title 不能为空');
  if (value.description !== undefined && typeof value.description !== 'string') errors.push('description 必须是字符串');
  errors.push(...gridErrors(value.grid, 'grid'));
  if (value.tablet !== undefined) errors.push(...gridErrors(value.tablet, 'tablet'));
  if (value.mobile !== undefined) errors.push(...gridErrors(value.mobile, 'mobile'));
  if (value.motion !== undefined) {
    if (!Array.isArray(value.motion)) errors.push('motion 必须是数组');
    else {
      value.motion.forEach((item: unknown, index: number) => {
        const at = `motion[${index}]`;
        if (!isRecord(item)) { errors.push(`${at} 必须是对象`); return; }
        if (typeof item.target !== 'string' || !SLUG.test(item.target)) errors.push(`${at}.target 必须是 kebab-case 标识`);
        if (typeof item.kind !== 'string' || !(SHELL_MOTION_KINDS as readonly string[]).includes(item.kind)) {
          errors.push(`${at}.kind 必须是 ${SHELL_MOTION_KINDS.join('/')}`);
        }
        if (typeof item.token !== 'string' || !item.token.trim()) errors.push(`${at}.token 必须是主题 token 名`);
      });
    }
  }
  return { ok: errors.length === 0, errors };
}
