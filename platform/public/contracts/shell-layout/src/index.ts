/**
 * 布局算法契约（`kaiwu.shell-layout/2`）：一个外壳下面可以挂的 N 套独立算法。
 *
 * 外壳回答「有哪几个常驻容器」，这个契约回答三件事：
 *  1. 这些容器怎么摆、每个轨道给多少；
 *  2. **哪一个容器是主内容区**（`mainContainer`）；
 *  3. **每个容器收哪些槽位、按什么顺序、落在区的哪一段**（`containers`），以及这一档里谁顶替谁（`degraded`）。
 *
 * 槽位落区放在这里、不放在外壳也不放在槽位定义里，是因为「能放哪」只有在壳和这一档的几何都确定之后才存在：
 * 同一个搜索槽位，在 VS Code 档落菜单栏、在工作台档落工具栏，槽位定义一个字都不该改。
 *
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

export const SHELL_LAYOUT_SCHEMA_ID = 'kaiwu.shell-layout/3' as const;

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
 * 段内相邻槽位之间的间距，与段与段之间的间距（像素）。
 *
 * 带子的宽度是声明给的，槽位分到的是「带宽 - 间距」而不是整条带：
 * 顶栏里五个图标入口之间各有 4px、三段之间还有 8px，这些间距不占声明尺寸，
 * 但确实占画面——不扣掉，最后一个槽位就会被挤出带外 20~30px。
 * 这两个值和 `partition/appearance/shell.css` 里横带/竖条的 `gap` 是同一组数，改一处必须改另一处。
 */
export const SHELL_BAND_GAP_PX = 4 as const;
export const SHELL_SECTION_GAP_PX = 8 as const;

/**
 * 竖条里区首/区尾段自带的纵向内边距与分隔线（12 + 8 + 1px，取两者较大者）。
 *
 * 它是「区头」的装饰，不是槽位，但同样吃掉高度；竖条的高度是声明给的，
 * 不扣掉这一段，最下面那一格就会在视觉上压到边界线上（2~8px 的裁切）。
 * 与 `partition/appearance/shell.css` 里 column 段的 `padding-block` + `border-block` 同源。
 */
export const SHELL_SECTION_INSET_PX = 21 as const;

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

/** 区里的三段：区首、主体、区尾。主体吃剩余空间，区首尾按内容高度钉住。 */
export const SHELL_LAYOUT_SECTIONS = ['leading', 'body', 'trailing'] as const;
export type ShellLayoutSection = (typeof SHELL_LAYOUT_SECTIONS)[number];

/**
 * 一个容器收哪些槽位里的**一条**：顺序即位置（数组第 1 个就是这一段的第 1 个）。
 *
 * 不写数字序号：序号是「同一段里有几个」的冗余，数组顺序已经表达了它，两处可写就会互相矛盾。
 * `section` 缺省 `body`；`anchor` 是活样例 DOM 上的 `data-kw-slot` 标记，缺省等于槽位 id。
 */
export interface ShellLayoutSlotEntry {
  readonly slot: string;
  readonly section?: ShellLayoutSection;
  readonly anchor?: string;
  /** 钉住的形态 id；写了就只许用这一种，和槽位定义里的形态清单对齐。 */
  readonly presentation?: string;
}

/** 这一档里谁顶替谁：没位置放原槽位时，用 `target` 顶上。 */
export interface ShellLayoutDegradation {
  readonly target: string;
  readonly mode?: 'inline' | 'replace';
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

/**
 * 允许的对标许可证白名单。只列已核实可用于商业闭源产品的许可证：
 * MIT / Apache-2.0 / BSD-3-Clause 都允许闭源商用，Apache-2.0 另需保留 NOTICE。
 * 不在白名单的许可证（GPL 系、CC-BY-NC 等）一律不许进资产层。
 */
export const SHELL_LAYOUT_LICENSES = ['MIT', 'Apache-2.0', 'BSD-3-Clause', 'proprietary'] as const;
export type ShellLayoutLicense = (typeof SHELL_LAYOUT_LICENSES)[number];

export interface ShellLayoutSource {
  /** 行业产品名，与 title 用同一套叫法。 */
  readonly product: string;
  readonly kind: ShellLayoutSourceKind;
  /** 具体取的是哪个值：规范条目、文档字段名，或量测的是产品里哪个部位。 */
  readonly basis: string;
  /** 可核对地址（设计系统文档页）。`chosen` 档可以没有。 */
  readonly url?: string;
  /**
   * 对标实现的开源许可证。必填，自有没有对标的档写 `proprietary`——
   * 留空等于「来源不明」，而那正是这次专项要杜绝的东西，所以缺失即校验失败。
   */
  readonly license: ShellLayoutLicense;
  /** 许可证原文地址；除 `proprietary` 外必填，保证许可证可以被复核而不是被声称。 */
  readonly licenseUrl?: string;
}

/**
 * 外观档：一套经过验证的产品外观语汇，不是「换个颜色」。
 *
 * 每个档位对应一个真实产品的设计体系（见 profiles/<id>.css 顶部的出处注释），
 * 落地方式是**令牌覆盖 + 少量结构差异**：几何仍由 grid 决定，外观只回答
 * 「同样的格子，这个产品的控件密度、圆角、边界、激活态长什么样」。
 */
export const SHELL_APPEARANCE_PROFILES = ['ant-design', 'github', 'atlassian', 'carbon', 'vs-code', 'material', 'kaiwu'] as const;
export type ShellAppearanceProfile = (typeof SHELL_APPEARANCE_PROFILES)[number];

/** 密度档：同一外观语汇下的三档松紧，由布局自己声明，不由运行时按宽度猜。 */
export const SHELL_APPEARANCE_DENSITIES = ['comfortable', 'standard', 'compact'] as const;
export type ShellAppearanceDensity = (typeof SHELL_APPEARANCE_DENSITIES)[number];

export interface ShellLayoutAppearance {
  readonly profile: ShellAppearanceProfile;
  /** 缺省 `standard`：不写就取该外观档的标准密度，不静默取最大值。 */
  readonly density?: ShellAppearanceDensity;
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
  /** 这套布局用哪套外观语汇、多紧。必填：没有外观档的档位等于没有设计。 */
  readonly appearance: ShellLayoutAppearance;
  /**
   * 参数档：继承同一外壳内另一套算法，只写要变的轴（grid / tablet / mobile / motion / mainContainer / containers / degraded 任一给出即整体覆盖那一轴）。
   * 调宽度、调行高就是加一个参数档，不复制整份栅格声明。
   */
  readonly extends?: string;
  readonly description?: string;
  /** 桌面基准栅格。 */
  readonly grid: ShellGrid;
  /**
   * 平板档：必填。三端逐档声明是这一层的硬约束——「平板沿用桌面」的缺省会让
   * 87 组合验收里的平板那一行失去意义，所以缺口不许由运行时兜底，必须由声明补齐。
   */
  readonly tablet: ShellGrid;
  /** 手机档：必填，理由同 `tablet`。窄端要真实产品的移动形态，不是把桌面压成一列。 */
  readonly mobile: ShellGrid;
  /** 每个容器收哪些槽位、按什么顺序、落在哪一段。没列出的容器这一档不收槽位。 */
  readonly containers: Readonly<Record<string, readonly ShellLayoutSlotEntry[]>>;
  /** 这一档里谁顶替谁；没写的槽位不会被顶替。 */
  readonly degraded?: Readonly<Record<string, ShellLayoutDegradation>>;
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

/**
 * 落区声明的校验：容器键、槽位键、段位、重复、与主内容区的一致性，全部当场报错。
 *
 * 这里不校验「这个槽位能不能放得下」——那是求值器按尺寸算的事，声明层只管它写没写对。
 */
function regionEntriesErrors(value: unknown, at: string, tokens: ReadonlySet<string>): string[] {
  if (!isRecord(value)) return [`${at} 必须是对象（键是容器 id，值是该容器按顺序收的槽位）`];
  const errors: string[] = [];
  const seen = new Map<string, string>();
  for (const [region, entries] of Object.entries(value)) {
    if (!SLUG.test(region)) { errors.push(`${at} 的键 ${region} 必须是 kebab-case 容器 id`); continue; }
    if (!Array.isArray(entries)) { errors.push(`${at}.${region} 必须是数组`); continue; }
    if (tokens.size > 0 && !tokens.has(region)) {
      errors.push(`${at}.${region} 不是本档栅格里出现的容器：${[...tokens].join(' / ')}`);
    }
    entries.forEach((entry: unknown, index: number) => {
      const slotAt = `${at}.${region}[${index}]`;
      if (!isRecord(entry)) { errors.push(`${slotAt} 必须是对象`); return; }
      for (const key of Object.keys(entry)) {
        if (!['slot', 'section', 'anchor', 'presentation'].includes(key)) errors.push(`${slotAt} 不认识字段 ${key}`);
      }
      if (typeof entry.slot !== 'string' || !SLUG.test(entry.slot)) { errors.push(`${slotAt}.slot 必须是 kebab-case 槽位 id`); return; }
      const previous = seen.get(entry.slot);
      if (previous !== undefined) errors.push(`${slotAt}.slot 重复：${entry.slot} 已经出现在 ${previous}，一个槽位在同一档只能落一个位置`);
      else seen.set(entry.slot, region);
      if (entry.section !== undefined && !(SHELL_LAYOUT_SECTIONS as readonly string[]).includes(entry.section as string)) {
        errors.push(`${slotAt}.section 必须是 ${SHELL_LAYOUT_SECTIONS.join('/')}`);
      }
      for (const key of ['anchor', 'presentation'] as const) {
        const raw = entry[key];
        if (raw !== undefined && (typeof raw !== 'string' || !SLUG.test(raw))) errors.push(`${slotAt}.${key} 必须是 kebab-case 标识`);
      }
    });
  }
  return errors;
}

function degradedErrors(value: unknown, at: string, placed: ReadonlySet<string>): string[] {
  if (!isRecord(value)) return [`${at} 必须是对象（键是被顶替的槽位，值是顶替者）`];
  const errors: string[] = [];
  for (const [slot, raw] of Object.entries(value)) {
    const slotAt = `${at}.${slot}`;
    if (!SLUG.test(slot)) { errors.push(`${slotAt} 的键必须是 kebab-case 槽位 id`); continue; }
    if (placed.has(slot)) errors.push(`${slotAt} 已经在 regions 里落了位置，不能再声明被顶替`);
    if (!isRecord(raw)) { errors.push(`${slotAt} 必须是对象`); continue; }
    for (const key of Object.keys(raw)) if (!['target', 'mode'].includes(key)) errors.push(`${slotAt} 不认识字段 ${key}`);
    if (typeof raw.target !== 'string' || !SLUG.test(raw.target)) errors.push(`${slotAt}.target 必须是 kebab-case 槽位 id`);
    if (raw.target === slot) errors.push(`${slotAt}.target 不能是自己`);
    if (raw.mode !== undefined && raw.mode !== 'inline' && raw.mode !== 'replace') errors.push(`${slotAt}.mode 必须是 inline/replace`);
  }
  return errors;
}

function tokensOf(grid: ShellGrid): ReadonlySet<string> {
  const tokens = new Set<string>();
  for (const row of grid.areas) for (const token of row.trim().split(/\s+/)) if (token.length > 0) tokens.add(token);
  return tokens;
}

/** 一套布局算法的完整校验；未知字段、缺字段、行列对不齐、落区写错都当场报错，不静默回退。 */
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
    if (typeof source.license !== 'string' || !(SHELL_LAYOUT_LICENSES as readonly string[]).includes(source.license)) {
      errors.push(`source.license 必填且必须是 ${SHELL_LAYOUT_LICENSES.join('/')}：来源不明的档不许进资产层`);
    } else if (source.license !== 'proprietary') {
      if (typeof source.licenseUrl !== 'string' || !/^https?:\/\/.+/.test(source.licenseUrl)) {
        errors.push(`source.licenseUrl 必填（${String(source.license)} 需要可复核的许可证原文地址）`);
      }
    } else if (source.licenseUrl !== undefined && (typeof source.licenseUrl !== 'string' || !/^https?:\/\/.+/.test(source.licenseUrl))) {
      errors.push('source.licenseUrl 若给出必须是 http(s) 地址');
    }
  }
  if (value.appearance === undefined) {
    errors.push('appearance 必填：这套布局用哪套外观语汇（profile）多紧（density），没有外观档的档位等于没有设计');
  } else if (!isRecord(value.appearance)) {
    errors.push('appearance 必须是对象');
  } else {
    const appearance = value.appearance;
    if (typeof appearance.profile !== 'string' || !(SHELL_APPEARANCE_PROFILES as readonly string[]).includes(appearance.profile)) {
      errors.push(`appearance.profile 必须是 ${SHELL_APPEARANCE_PROFILES.join('/')}`);
    }
    if (appearance.density !== undefined && (typeof appearance.density !== 'string' || !(SHELL_APPEARANCE_DENSITIES as readonly string[]).includes(appearance.density))) {
      errors.push(`appearance.density 必须是 ${SHELL_APPEARANCE_DENSITIES.join('/')}`);
    }
    for (const key of Object.keys(appearance)) {
      if (key !== 'profile' && key !== 'density') errors.push(`appearance 不认识字段 ${key}`);
    }
  }
  if (typeof value.mainContainer !== 'string' || !SLUG.test(value.mainContainer)) {
    errors.push('mainContainer 必填：这套布局的主内容区容器 id（kebab-case）');
  }
  errors.push(...gridErrors(value.grid, 'grid'));
  // 三端逐档声明：平板与手机不再允许缺省。缺一档就是 87 组合里少一行真实证据，
  // 而「平板沿用桌面」会让那一行永远显示桌面几何——所以缺口必须在声明里补，不由运行时兜底。
  if (value.tablet === undefined) errors.push('tablet 必填：三端逐档声明，不接受「平板沿用桌面」缺省');
  else errors.push(...gridErrors(value.tablet, 'tablet'));
  if (value.mobile === undefined) errors.push('mobile 必填：三端逐档声明，手机档要真实移动形态');
  else errors.push(...gridErrors(value.mobile, 'mobile'));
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
  const gridOk = gridErrors(value.grid, 'grid').length === 0;
  const tokens = gridOk ? tokensOf(value.grid as ShellGrid) : new Set<string>();
  errors.push(...regionEntriesErrors(value.containers, 'containers', tokens));
  if (value.containers === undefined) errors.push('containers 必填：这一档每个容器收哪些槽位，由布局自己声明');
  if (value.degraded !== undefined) {
    const placed = new Set<string>();
    if (isRecord(value.containers)) {
      for (const entries of Object.values(value.containers)) {
        if (!Array.isArray(entries)) continue;
        for (const entry of entries) if (isRecord(entry) && typeof entry.slot === 'string') placed.add(entry.slot);
      }
    }
    errors.push(...degradedErrors(value.degraded, 'degraded', placed));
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
      ...(own.appearance === undefined ? {} : { appearance: own.appearance }),
      ...(own.tablet === undefined ? {} : { tablet: own.tablet }),
      ...(own.mobile === undefined ? {} : { mobile: own.mobile }),
      ...(own.containers === undefined ? {} : { containers: own.containers }),
      ...(own.degraded === undefined ? {} : { degraded: own.degraded }),
      ...(own.motion === undefined ? {} : { motion: own.motion }),
    });
  }
  const validation = validateShellLayoutAlgorithm({ ...merged, extends: undefined });
  if (!validation.ok) return { ok: false, algorithm: null, errors: validation.errors };
  return { ok: true, algorithm: merged, errors: [] };
}
