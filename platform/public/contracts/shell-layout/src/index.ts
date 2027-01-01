/**
 * 布局算法契约（`kaiwu.shell-layout/2`）：一个外壳下面可以挂的 N 套独立算法。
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

export const SHELL_LAYOUT_SCHEMA_ID = 'kaiwu.shell-layout/2' as const;

/**
 * 标准插入单元：容器里摆一个通用入口所占的最小行高（宽容器里是行高，竖容器里是行宽）。
 *
 * 24 不是抄来的数字，是全仓 266 个容器实例的实测下界：现有轨道里最矮的底栏是 22，
 * 其余横带都在 40 以上、竖条都在 48 以上；低于 24 的容器连一个入口都放不下
 * （诊断里 `entry-shortfall` 的 28/32 入口下限就是这个下界被突破的后果）。
 *
 * 它是**插入单元**，不是点击热区的标准：可访问热区可以更大，但不能反过来把行高撑到超过容器。
 */
export const SHELL_INSERT_UNIT_PX = 24 as const;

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

/**
 * 这套档的尺寸出处。真对标与仿写的分界就在这里：
 * `spec` 是设计系统或产品文档写明的值，`measured` 是在产品里量出来的值（没有文档可引），
 * `chosen` 是官方本来没有这个数、本平台按密度定的值。没有出处的档不许存在。
 */
export const SHELL_LAYOUT_SOURCE_KINDS = ['spec', 'measured', 'chosen'] as const;
export type ShellLayoutSourceKind = (typeof SHELL_LAYOUT_SOURCE_KINDS)[number];

export interface ShellLayoutSource {
  /** 行业产品名，与 title 用同一套叫法。 */
  readonly product: string;
  readonly kind: ShellLayoutSourceKind;
  /** 具体取的是哪个值：规范条目、文档字段名，或量测的是产品里哪个部位。 */
  readonly basis: string;
  /** 可核对地址（设计系统文档页）。`chosen` 档可以没有。 */
  readonly url?: string;
}

export interface ShellLayoutAlgorithm {
  readonly schema: typeof SHELL_LAYOUT_SCHEMA_ID;
  readonly id: string;
  readonly title: string;
  /**
   * 主内容区：这套布局里承载应用真正工作内容的那个容器 id。
   *
   * 必须由布局显式声明、不许运行时按面积猜：实测里主内容区的宽高比从 0.46 到 1.85 都有，
   * 横向纵向两种形状都出现过，靠形状分类认不出来；反过来它的面积在所有组合里都排第一，
   * 所以「面积最大」只用来校验声明对不对，不用来替换声明。
   */
  readonly mainContainer: string;
  readonly source: ShellLayoutSource;
  /**
   * 参数档：继承同一外壳内另一套算法，只写要变的轴（grid / tablet / mobile / motion 任一给出即整体覆盖那一轴）。
   * 调宽度、调行高就是加一个参数档，不复制整份栅格声明。
   */
  readonly extends?: string;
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
  if (typeof value.description !== 'string' && value.description !== undefined) errors.push('description 必须是字符串');
  if (value.source === undefined) {
    errors.push('source 必填：这套档的尺寸出自哪个规范、哪次量测，或说明是平台自定');
  } else if (!isRecord(value.source)) {
    errors.push('source 必须是对象');
  } else {
    const source = value.source;
    if (typeof source.product !== 'string' || !source.product.trim()) errors.push('source.product 不能为空');
    if (typeof source.kind !== 'string' || !(SHELL_LAYOUT_SOURCE_KINDS as readonly string[]).includes(source.kind)) {
      errors.push(`source.kind 必须是 ${SHELL_LAYOUT_SOURCE_KINDS.join('/')}`);
    }
    if (typeof source.basis !== 'string' || !source.basis.trim()) errors.push('source.basis 不能为空');
    if (source.url !== undefined && (typeof source.url !== 'string' || !/^https?:\/\/.+/.test(source.url))) {
      errors.push('source.url 若给出必须是 http(s) 地址');
    }
  }
  if (typeof value.mainContainer !== 'string' || !SLUG.test(value.mainContainer)) {
    errors.push('mainContainer 必填：这套布局的主内容区容器 id（kebab-case）');
  }
  errors.push(...gridErrors(value.grid, 'grid'));
  if (value.tablet !== undefined) errors.push(...gridErrors(value.tablet, 'tablet'));
  if (value.mobile !== undefined) errors.push(...gridErrors(value.mobile, 'mobile'));
  if (typeof value.mainContainer === 'string' && SLUG.test(value.mainContainer)) {
    for (const [at, grid] of [['grid', value.grid], ['tablet', value.tablet], ['mobile', value.mobile]] as const) {
      if (!isRecord(grid) || !Array.isArray(grid.areas)) continue;
      const tokens = new Set((grid.areas as readonly string[]).flatMap((row) => row.trim().split(/\s+/)));
      if (!tokens.has(value.mainContainer)) {
        errors.push(`${at}.areas 里没有主内容区 ${value.mainContainer}：声明的容器必须真的被这套布局摆出来`);
      }
    }
  }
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

/** 参数档解析结果：合并后的算法，或逐条可读的错误。 */
export interface ShellAlgorithmResolution {
  readonly ok: boolean;
  readonly algorithm: ShellLayoutAlgorithm | null;
  readonly errors: readonly string[];
}

const MAX_EXTENDS_DEPTH = 4;

/**
 * 把参数档展开成完整算法：自身写了的轴优先，没写的继承被继承者；
 * 链最多 4 层、不许成环、被继承者必须存在。错误逐条返回，不静默降级成半份声明。
 */
export function resolveShellAlgorithm(id: string, all: readonly ShellLayoutAlgorithm[]): ShellAlgorithmResolution {
  const byId = new Map(all.map((item) => [item.id, item]));
  const chain: ShellLayoutAlgorithm[] = [];
  const seen = new Set<string>();
  let current = byId.get(id);
  if (current === undefined) return { ok: false, algorithm: null, errors: ["算法 " + id + " 不在声明里"] };
  for (let depth = 0; ; depth += 1) {
    if (seen.has(current.id)) return { ok: false, algorithm: null, errors: ["参数档成环：" + [...seen, current.id].join(" -> ")] };
    if (depth > MAX_EXTENDS_DEPTH) return { ok: false, algorithm: null, errors: ["参数档继承超过 " + MAX_EXTENDS_DEPTH + " 层：" + id] };
    seen.add(current.id);
    chain.push(current);
    const parentId = current.extends;
    if (parentId === undefined) break;
    const parent = byId.get(parentId);
    if (parent === undefined) return { ok: false, algorithm: null, errors: ["算法 " + current.id + " 继承的 " + parentId + " 不存在"] };
    current = parent;
  }
  const merged: ShellLayoutAlgorithm = { ...chain[chain.length - 1]!, id, title: chain[0]!.title, source: chain[0]!.source ?? chain[chain.length - 1]!.source };
  for (let index = chain.length - 2; index >= 0; index -= 1) {
    const own = chain[index]!;
    // 场级合并：参数档可以只写 rows 或 columns，没写的字段继续继承，避免整份栅格抄一遍。
    Object.assign(merged, {
      ...(own.description === undefined ? {} : { description: own.description }),
      ...(own.mainContainer === undefined ? {} : { mainContainer: own.mainContainer }),
      // 展开后仍保留 extends，展示层才能说明它继承的是哪套基线。
      ...(own.extends === undefined ? {} : { extends: own.extends }),
      ...(own.grid === undefined ? {} : { grid: { ...merged.grid, ...own.grid } }),
      ...(own.tablet === undefined ? {} : { tablet: own.tablet }),
      ...(own.mobile === undefined ? {} : { mobile: own.mobile }),
      ...(own.motion === undefined ? {} : { motion: own.motion }),
    });
  }
  const validation = validateShellLayoutAlgorithm({ ...merged, extends: undefined });
  if (!validation.ok) return { ok: false, algorithm: null, errors: validation.errors };
  return { ok: true, algorithm: merged, errors: [] };
}
