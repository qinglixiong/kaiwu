/**
 * 页面布局契约（kaiwu.page-layout/1）：
 * 内容区是唯一可固定的三件事——区域划分、滚动归属、可插入点。
 *
 * 布局只描述「给你几个区、各自占多少、谁滚、哪里能插东西」，
 * 不描述内容长什么样（表格 / 看板 / 图纸由业务自由组合），
 * 也不引用任何外壳的槽位名与物理区域名——外壳与布局只在装配器里相遇。
 *
 * 不依赖 Node、DOM 或任何具体资产。
 */
import { SHELL_SLOT_IDS } from '../../shell-slots/src/index.ts';

export const PAGE_LAYOUT_SCHEMA_ID = 'kaiwu.page-layout/1' as const;

/** 平台页面分区有限枚举：布局是封闭集合，实现可以多套，维度不可被实例扩充。 */
export const PAGE_LAYOUT_IDS = ['single', 'split-detail', 'two-column'] as const;
export type PageLayoutId = (typeof PAGE_LAYOUT_IDS)[number];

/** 布局向外壳提出的中立承载要求；外壳用自己的能力声明回答，双方都不引用对方的名字。 */
export const PAGE_LAYOUT_REQUIREMENTS = [
  'second-column',
  'independent-scrolling',
  'floating-layer',
] as const;
export type PageLayoutRequirement = (typeof PAGE_LAYOUT_REQUIREMENTS)[number];

/** 内容区角色的封闭枚举：区名由布局自定，角色只用来表达主次。 */
export const PAGE_REGION_ROLES = ['primary', 'secondary', 'auxiliary'] as const;
export type PageRegionRole = (typeof PAGE_REGION_ROLES)[number];

/** 区最小宽度档：页面不需要知道像素，只需要知道够不够放。 */
export const PAGE_REGION_WIDTHS = ['narrow', 'medium', 'wide', 'fluid'] as const;
export type PageRegionWidth = (typeof PAGE_REGION_WIDTHS)[number];

export const PAGE_SCROLL_OWNERS = ['page', 'region'] as const;
export type PageScrollOwner = (typeof PAGE_SCROLL_OWNERS)[number];
export const PAGE_REGION_SCROLL = ['scroll', 'fixed'] as const;
export type PageRegionScroll = (typeof PAGE_REGION_SCROLL)[number];

/** 插入点接受的内容形态；业务在插入点装配自由组件树，平台到这一步停止约束。 */
export const INSERTION_CONTENT_KINDS = ['content', 'actions', 'detail', 'notice'] as const;
export type InsertionContentKind = (typeof INSERTION_CONTENT_KINDS)[number];

export const PAGE_LAYOUT_BREAKPOINTS = ['tablet', 'mobile'] as const;
export type PageLayoutBreakpoint = (typeof PAGE_LAYOUT_BREAKPOINTS)[number];

export interface PageLayoutRegion {
  /** 区名由布局自己定义，不得与外壳语义槽位重名。 */
  id: string;
  label: string;
  role: PageRegionRole;
  weight: number;
  minWidth: PageRegionWidth;
  collapsible: boolean;
}

export interface PageLayoutInsertionPoint {
  id: string;
  /** 插入点落在哪个区；必须是本布局声明过的区。 */
  region: string;
  accepts: readonly InsertionContentKind[];
}

export interface PageLayoutScroll {
  owner: PageScrollOwner;
  /** owner=region 时逐区声明；未声明的区沿用 fixed。 */
  regions?: Readonly<Record<string, PageRegionScroll>>;
}

export interface PageLayoutBreakpointAdjustment {
  breakpoint: PageLayoutBreakpoint;
  /** 该断点下不参与排布的区域。 */
  hiddenRegions?: readonly string[];
}

export interface PageLayoutDeclaration {
  schema: 'kaiwu.page-layout/1';
  id: PageLayoutId;
  title: string;
  description?: string;
  regions: readonly PageLayoutRegion[];
  scroll: PageLayoutScroll;
  insertionPoints: readonly PageLayoutInsertionPoint[];
  responsive: readonly PageLayoutBreakpointAdjustment[];
  /** 需要外壳提供的承载能力；装配器比对，缺失即拒绝装配。 */
  requires: readonly PageLayoutRequirement[];
}

export const PAGE_LAYOUT_DECLARATIONS: Readonly<Record<PageLayoutId, PageLayoutDeclaration>> = Object.freeze({
  single: {
    schema: PAGE_LAYOUT_SCHEMA_ID,
    id: 'single',
    title: '单栏',
    description: '内容区只有一个区：表格、看板、图纸都放在这里，整页滚动。',
    regions: [{ id: 'primary', label: '主内容', role: 'primary', weight: 1, minWidth: 'wide', collapsible: false }],
    scroll: { owner: 'page' },
    insertionPoints: [
      { id: 'primary-content', region: 'primary', accepts: ['content'] },
      { id: 'page-actions', region: 'primary', accepts: ['actions'] },
    ],
    responsive: [],
    requires: [],
  },
  'split-detail': {
    schema: PAGE_LAYOUT_SCHEMA_ID,
    id: 'split-detail',
    title: '主从',
    description: '主内容与上下文化详情并排，两区各自滚动；窄屏时详情退出排布，转由外壳的浮层承载。',
    regions: [
      { id: 'primary', label: '主内容', role: 'primary', weight: 2, minWidth: 'wide', collapsible: false },
      { id: 'detail', label: '上下文详情', role: 'secondary', weight: 1, minWidth: 'medium', collapsible: true },
    ],
    scroll: { owner: 'region', regions: { primary: 'scroll', detail: 'scroll' } },
    insertionPoints: [
      { id: 'primary-content', region: 'primary', accepts: ['content'] },
      { id: 'page-actions', region: 'primary', accepts: ['actions'] },
      { id: 'contextual-detail', region: 'detail', accepts: ['detail'] },
    ],
    responsive: [
      { breakpoint: 'tablet', hiddenRegions: ['detail'] },
      { breakpoint: 'mobile', hiddenRegions: ['detail'] },
    ],
    requires: ['second-column', 'independent-scrolling', 'floating-layer'],
  },
  'two-column': {
    schema: PAGE_LAYOUT_SCHEMA_ID,
    id: 'two-column',
    title: '双栏',
    description: '两个等宽区并排，各自滚动；适合一边是表单、一边是实时预览这类并列工作。',
    regions: [
      { id: 'primary', label: '左栏', role: 'primary', weight: 1, minWidth: 'medium', collapsible: false },
      { id: 'secondary', label: '右栏', role: 'secondary', weight: 1, minWidth: 'medium', collapsible: false },
    ],
    scroll: { owner: 'region', regions: { primary: 'scroll', secondary: 'scroll' } },
    insertionPoints: [
      { id: 'primary-content', region: 'primary', accepts: ['content', 'actions'] },
      { id: 'secondary-content', region: 'secondary', accepts: ['content'] },
    ],
    responsive: [{ breakpoint: 'mobile', hiddenRegions: ['secondary'] }],
    requires: ['second-column', 'independent-scrolling'],
  },
} as Record<PageLayoutId, PageLayoutDeclaration>);

export interface PageLayoutValidationResult {
  ok: boolean;
  errors: readonly string[];
}

const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const SHELL_VOCABULARY: ReadonlySet<string> = new Set<string>(SHELL_SLOT_IDS);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/** 布局声明自检：区唯一、权重为正、滚动与插入点只引用自己的区、不借用外壳词汇。 */
export function validatePageLayoutDeclaration(value: unknown): PageLayoutValidationResult {
  const errors: string[] = [];
  if (!isRecord(value)) return { ok: false, errors: ['布局声明必须是对象'] };
  if (value.schema !== PAGE_LAYOUT_SCHEMA_ID) errors.push(`schema 必须是 ${PAGE_LAYOUT_SCHEMA_ID}`);
  if (typeof value.id !== 'string' || !(PAGE_LAYOUT_IDS as readonly string[]).includes(value.id)) {
    errors.push(`id「${String(value.id)}」不在平台页面分区枚举内`);
  }
  if (!isNonEmptyString(value.title)) errors.push('title 必须非空');

  const regionIds = new Set<string>();
  if (!Array.isArray(value.regions) || value.regions.length === 0) {
    errors.push('regions 必须非空');
  } else {
    for (const [index, region] of value.regions.entries()) {
      const at = `regions[${index}]`;
      if (!isRecord(region)) { errors.push(`${at} 必须是对象`); continue; }
      if (typeof region.id !== 'string' || !SLUG.test(region.id)) errors.push(`${at}.id 必须是 kebab-case 标识`);
      else if (SHELL_VOCABULARY.has(region.id)) errors.push(`${at}.id「${region.id}」与外壳语义槽位重名；布局不得借用外壳词汇`);
      else if (regionIds.has(region.id)) errors.push(`${at}.id「${region.id}」重复`);
      else regionIds.add(region.id);
      if (!isNonEmptyString(region.label)) errors.push(`${at}.label 必须非空`);
      if (!(PAGE_REGION_ROLES as readonly unknown[]).includes(region.role)) errors.push(`${at}.role 不在平台区角色内`);
      if (typeof region.weight !== 'number' || !(region.weight > 0)) errors.push(`${at}.weight 必须为正数`);
      if (!(PAGE_REGION_WIDTHS as readonly unknown[]).includes(region.minWidth)) errors.push(`${at}.minWidth 不在平台宽度档内`);
      if (typeof region.collapsible !== 'boolean') errors.push(`${at}.collapsible 必须是布尔值`);
    }
  }

  const scroll = value.scroll;
  if (!isRecord(scroll)) {
    errors.push('scroll 必须是对象');
  } else {
    if (!(PAGE_SCROLL_OWNERS as readonly unknown[]).includes(scroll.owner)) errors.push('scroll.owner 必须是 page 或 region');
    if (scroll.owner === 'region') {
      if (!isRecord(scroll.regions)) errors.push('scroll.owner=region 时必须逐区声明 regions');
      else {
        for (const [regionId, mode] of Object.entries(scroll.regions)) {
          if (!regionIds.has(regionId)) errors.push(`scroll.regions 引用了不存在的区「${regionId}」`);
          if (!(PAGE_REGION_SCROLL as readonly unknown[]).includes(mode)) errors.push(`scroll.regions.${regionId} 必须是 scroll 或 fixed`);
        }
      }
    } else if (scroll.regions !== undefined) {
      errors.push('scroll.owner=page 时不得声明逐区滚动');
    }
  }

  const pointIds = new Set<string>();
  if (!Array.isArray(value.insertionPoints) || value.insertionPoints.length === 0) {
    errors.push('insertionPoints 必须非空');
  } else {
    for (const [index, point] of value.insertionPoints.entries()) {
      const at = `insertionPoints[${index}]`;
      if (!isRecord(point)) { errors.push(`${at} 必须是对象`); continue; }
      if (typeof point.id !== 'string' || !SLUG.test(point.id)) errors.push(`${at}.id 必须是 kebab-case 标识`);
      else if (pointIds.has(point.id)) errors.push(`${at}.id「${point.id}」重复`);
      else pointIds.add(point.id);
      if (typeof point.region !== 'string' || !regionIds.has(point.region)) errors.push(`${at}.region 必须是本布局声明过的区`);
      if (!Array.isArray(point.accepts) || point.accepts.length === 0) errors.push(`${at}.accepts 必须非空`);
      else for (const kind of point.accepts) {
        if (!(INSERTION_CONTENT_KINDS as readonly unknown[]).includes(kind)) errors.push(`${at}.accepts 含未知内容形态「${String(kind)}」`);
      }
    }
  }

  if (!Array.isArray(value.responsive)) {
    errors.push('responsive 必须是数组');
  } else {
    for (const [index, adjustment] of value.responsive.entries()) {
      const at = `responsive[${index}]`;
      if (!isRecord(adjustment)) { errors.push(`${at} 必须是对象`); continue; }
      if (!(PAGE_LAYOUT_BREAKPOINTS as readonly unknown[]).includes(adjustment.breakpoint)) errors.push(`${at}.breakpoint 不在平台断点内`);
      for (const regionId of (adjustment.hiddenRegions ?? []) as readonly unknown[]) {
        if (typeof regionId !== 'string' || !regionIds.has(regionId)) errors.push(`${at}.hiddenRegions 引用了不存在的区「${String(regionId)}」`);
      }
    }
  }

  if (!Array.isArray(value.requires)) {
    errors.push('requires 必须是数组');
  } else {
    for (const requirement of value.requires) {
      if (!(PAGE_LAYOUT_REQUIREMENTS as readonly unknown[]).includes(requirement)) errors.push(`requires 含未知承载要求「${String(requirement)}」`);
    }
  }

  return { ok: errors.length === 0, errors };
}

/** 平台内置声明自检：任何一条不合规，契约在加载期即失败，不带病运行。 */
export function validateDeclaredPageLayouts(): PageLayoutValidationResult {
  const errors: string[] = [];
  if (Object.keys(PAGE_LAYOUT_DECLARATIONS).length !== PAGE_LAYOUT_IDS.length) {
    errors.push('PAGE_LAYOUT_DECLARATIONS 与 PAGE_LAYOUT_IDS 数量不一致');
  }
  for (const id of PAGE_LAYOUT_IDS) {
    const declaration = PAGE_LAYOUT_DECLARATIONS[id];
    if (!declaration) { errors.push(`缺少页面分区声明「${id}」`); continue; }
    if (declaration.id !== id) errors.push(`PAGE_LAYOUT_DECLARATIONS.${id} 的 id 与键不一致`);
    errors.push(...validatePageLayoutDeclaration(declaration).errors);
  }
  return { ok: errors.length === 0, errors };
}

/** 断点下生效的区域：被隐藏的区退出排布，其余保持声明顺序。 */
export function visibleRegions(layout: PageLayoutDeclaration, breakpoint: PageLayoutBreakpoint | 'desktop' = 'desktop'): readonly PageLayoutRegion[] {
  if (breakpoint === 'desktop') return layout.regions;
  const hidden = new Set(layout.responsive.find((item) => item.breakpoint === breakpoint)?.hiddenRegions ?? []);
  return layout.regions.filter((region) => !hidden.has(region.id));
}

/** 区在这一断点下的滚动归属；整页滚时统一返回 scroll。 */
export function regionScroll(layout: PageLayoutDeclaration, regionId: string, breakpoint: PageLayoutBreakpoint | 'desktop' = 'desktop'): PageRegionScroll {
  if (layout.scroll.owner === 'page') return 'scroll';
  if (breakpoint !== 'desktop' && !visibleRegions(layout, breakpoint).some((region) => region.id === regionId)) return 'fixed';
  return layout.scroll.regions?.[regionId] ?? 'fixed';
}

export interface LayoutCompatibilityInput {
  /** 外壳声明它能提供的承载能力。 */
  provided: readonly PageLayoutRequirement[];
}

export interface LayoutCompatibilityResult {
  ok: boolean;
  /** 不满足时给出稳定诊断码与缺失清单，供装配器阻断。 */
  code: 'incompatible-shell-layout' | null;
  missing: readonly PageLayoutRequirement[];
}

/** 外壳承载能力是否满足布局要求；缺失即拒绝装配，不静默降级。 */
export function checkLayoutCompatibility(layout: PageLayoutDeclaration, shell: LayoutCompatibilityInput): LayoutCompatibilityResult {
  const provided = new Set(shell.provided);
  const missing = layout.requires.filter((requirement) => !provided.has(requirement));
  return missing.length === 0
    ? { ok: true, code: null, missing: [] }
    : { ok: false, code: 'incompatible-shell-layout', missing };
}

export function pageLayoutById(id: PageLayoutId): PageLayoutDeclaration {
  return PAGE_LAYOUT_DECLARATIONS[id];
}

/**
 * 外壳对布局承载要求的答复契约（kaiwu.page-layout-answer/1）：
 * 答复是外壳侧的一份数据，字段与词表归本契约，外壳实现不持有第二份类型。
 */
export const SHELL_LAYOUT_ANSWER_SCHEMA_ID = 'kaiwu.page-layout-answer/1' as const;

export interface ShellLayoutCapabilityAnswer {
  requirement: PageLayoutRequirement;
  /** 结构依据：必须引用该外壳真实声明的区域 id（如 content / overlay），用于机器复核答复不凭空许诺。 */
  basis: string;
}

export interface ShellLayoutAnswer {
  schema: 'kaiwu.page-layout-answer/1';
  shell: string;
  answers: readonly ShellLayoutCapabilityAnswer[];
}

/** 答复自检：外壳标识合法、答复不为空、要求不重复且都在平台词表内、每条附结构依据。 */
export function validateShellLayoutAnswer(value: unknown): PageLayoutValidationResult {
  const errors: string[] = [];
  if (!isRecord(value)) return { ok: false, errors: ['外壳答复必须是对象'] };
  if (value.schema !== SHELL_LAYOUT_ANSWER_SCHEMA_ID) errors.push(`schema 必须是 ${SHELL_LAYOUT_ANSWER_SCHEMA_ID}`);
  if (typeof value.shell !== 'string' || !SLUG.test(value.shell)) errors.push('shell 必须是 kebab-case 标识');
  if (!Array.isArray(value.answers) || value.answers.length === 0) {
    errors.push('answers 必须非空');
    return { ok: errors.length === 0, errors };
  }
  const seen = new Set<string>();
  for (const [index, answer] of value.answers.entries()) {
    const at = `answers[${index}]`;
    if (!isRecord(answer)) { errors.push(`${at} 必须是对象`); continue; }
    if (!(PAGE_LAYOUT_REQUIREMENTS as readonly unknown[]).includes(answer.requirement)) {
      errors.push(`${at}.requirement 含未知承载要求「${String(answer.requirement)}」`);
    } else if (seen.has(answer.requirement as string)) {
      errors.push(`${at}.requirement「${String(answer.requirement)}」重复答复`);
    } else {
      seen.add(answer.requirement as string);
    }
    if (typeof answer.basis !== 'string' || !SLUG.test(answer.basis)) errors.push(`${at}.basis 必须是外壳区域 id`);
  }
  return { ok: errors.length === 0, errors };
}

/** 答复提供了哪些承载要求；判定只看这一份投影，不读外壳实现。 */
export function shellProvides(answer: ShellLayoutAnswer): readonly PageLayoutRequirement[] {
  return answer.answers.map((item) => item.requirement);
}

/** 按某套外壳的答复判定它能否承载该布局；缺失即拒绝，不静默降级。 */
export function checkShellLayoutAnswer(answer: ShellLayoutAnswer, layout: PageLayoutDeclaration): LayoutCompatibilityResult {
  return checkLayoutCompatibility(layout, { provided: shellProvides(answer) });
}

/**
 * 页面使用布局的声明（kaiwu.page-layout-usage/1）：
 * 页面只说「我用哪套分区、把内容放进哪个插入点、放的是什么形态」，
 * 不说外壳、不说槽位名、不说像素——换外壳时这份声明一个字都不用改。
 */
export const PAGE_LAYOUT_USAGE_SCHEMA_ID = 'kaiwu.page-layout-usage/1' as const;

export interface PageInsertion {
  /** 插入点 id，必须由所选分区声明提供。 */
  point: string;
  kind: InsertionContentKind;
}

export interface PageLayoutUsage {
  schema: 'kaiwu.page-layout-usage/1';
  page: string;
  layout: PageLayoutId;
  /** 页面实际装配点；至少一条，且同一个插入点不得重复声明。 */
  insertions: readonly PageInsertion[];
}

export interface PageLayoutUsageCheck {
  ok: boolean;
  /** 稳定诊断码，供装配器阻断时复用。 */
  code: 'unknown-insertion-point' | 'unaccepted-content-kind' | 'missing-content-insertion' | null;
  errors: readonly string[];
}

/** 声明自检：形状与词表；与布局的对应关系交给 checkPageLayoutUsage。 */
export function validatePageLayoutUsage(value: unknown): PageLayoutValidationResult {
  const errors: string[] = [];
  if (!isRecord(value)) return { ok: false, errors: ['页面使用声明必须是对象'] };
  if (value.schema !== PAGE_LAYOUT_USAGE_SCHEMA_ID) errors.push(`schema 必须是 ${PAGE_LAYOUT_USAGE_SCHEMA_ID}`);
  if (typeof value.page !== 'string' || !SLUG.test(value.page)) errors.push('page 必须是 kebab-case 标识');
  if (typeof value.layout !== 'string' || !(PAGE_LAYOUT_IDS as readonly string[]).includes(value.layout)) {
    errors.push(`layout「${String(value.layout)}」不在平台页面分区枚举内`);
  }
  if (!Array.isArray(value.insertions) || value.insertions.length === 0) {
    errors.push('insertions 必须非空');
    return { ok: errors.length === 0, errors };
  }
  const seen = new Set<string>();
  for (const [index, insertion] of value.insertions.entries()) {
    const at = `insertions[${index}]`;
    if (!isRecord(insertion)) { errors.push(`${at} 必须是对象`); continue; }
    if (typeof insertion.point !== 'string' || !SLUG.test(insertion.point)) errors.push(`${at}.point 必须是 kebab-case 标识`);
    else if (seen.has(insertion.point)) errors.push(`${at}.point「${insertion.point}」重复声明`);
    else seen.add(insertion.point);
    if (!(INSERTION_CONTENT_KINDS as readonly unknown[]).includes(insertion.kind)) errors.push(`${at}.kind 不在平台内容形态内`);
  }
  return { ok: errors.length === 0, errors };
}

/** 页面声明是否被该分区接住：插入点必须存在、形态必须被该点接受、至少有一条内容形态。 */
export function checkPageLayoutUsage(usage: PageLayoutUsage, layout: PageLayoutDeclaration): PageLayoutUsageCheck {
  const points = new Map(layout.insertionPoints.map((point) => [point.id, point]));
  const errors: string[] = [];
  let code: PageLayoutUsageCheck['code'] = null;

  for (const insertion of usage.insertions) {
    const point = points.get(insertion.point);
    if (!point) {
      errors.push(`插入点「${insertion.point}」不在分区「${layout.id}」提供的插入点内`);
      code = code ?? 'unknown-insertion-point';
      continue;
    }
    if (!point.accepts.includes(insertion.kind)) {
      errors.push(`插入点「${insertion.point}」不接受内容形态「${insertion.kind}」（接受：${point.accepts.join('、')}）`);
      code = code ?? 'unaccepted-content-kind';
    }
  }

  if (!usage.insertions.some((insertion) => insertion.kind === 'content')) {
    errors.push(`分区「${layout.id}」下页面必须至少声明一条 content 形态，否则内容区无处承载`);
    code = code ?? 'missing-content-insertion';
  }

  return { ok: errors.length === 0, code, errors };
}

/** 渲染投影：一套分区在某断点下要几条列轨道、每区怎么滚。
 *  外壳据此排布内容区，不得自己再算一遍比例；展示层只消费这份投影。 */
export interface PageContentCell {
  readonly region: string;
  readonly scroll: PageRegionScroll;
  /** page：承载页面主体；detail：承载从区内容。 */
  readonly content: 'page' | 'detail';
}

export interface PageLayoutTracks {
  breakpoint: PageLayoutBreakpoint | 'desktop';
  /** 仍参与排布的区，按声明顺序。 */
  regions: readonly { id: string; weight: number; track: string; scroll: PageRegionScroll }[];
  /** 直接可用的 CSS 列轨道串，例如 "minmax(0, 2fr) minmax(0, 1fr)"。 */
  columns: string;
  /** 断点下退出排布的区，外壳可转入浮层承载。 */
  hidden: readonly string[];
}

/**
 * 列轨道投影：权重转轨道、隐藏区剔除、滚动归属逐区落地。
 * 整页滚时所有区返回 scroll（由页面根滚动容器承担），逐区滚时按声明。
 */
/**
 * 区 → 内容格子的归属规则：首区放页面，其余放从区。
 * 各外壳的内容区分格都按这一条走，不在每个外壳里各写一遍。
 */
export function contentCells(regions: readonly { readonly id: string; readonly scroll: PageRegionScroll }[]): readonly PageContentCell[] {
  return regions.map((region, index) => ({ region: region.id, scroll: region.scroll, content: index === 0 ? 'page' : 'detail' }));
}

export function layoutTracks(layout: PageLayoutDeclaration, breakpoint: PageLayoutBreakpoint | 'desktop' = 'desktop'): PageLayoutTracks {
  const visible = visibleRegions(layout, breakpoint);
  const hidden = layout.regions.filter((region) => !visible.some((item) => item.id === region.id)).map((region) => region.id);
  // 只剩一个区时权重失去意义：统一成 1fr，避免产出 "minmax(0, 2fr)" 这种看似两栏的单栏轨道。
  const single = visible.length === 1;
  const regions = visible.map((region) => ({
    id: region.id,
    weight: single ? 1 : region.weight,
    track: `minmax(0, ${single ? 1 : region.weight}fr)`,
    scroll: regionScroll(layout, region.id, breakpoint),
  }));
  return { breakpoint, regions, columns: regions.map((region) => region.track).join(' '), hidden };
}
