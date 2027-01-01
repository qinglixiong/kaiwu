/**
 * 分区外壳的声明类型，以及「形态声明文件 → 布局」的唯一解析入口（`kaiwu.shell-slots/2`）。
 *
 * 唯一事实源是 `shells/forms/<id>.json`：一份声明只说两件事——有哪几个区、每个区占 grid 的哪块格子。
 * 槽位落区与呈现形态不在这里重复写，由 `binding-rules.ts` 按区域集合推导，
 * 所以新增一种形态只要补 regions 与 grid，12 条槽位绑定不会漏写也不会互相矛盾。
 *
 * 布局口径：主区唯一，副区按方位与层数挂载；页内右检查器、页内底部面板、
 * 右侧浮层、手机抽屉都不计入常驻副区（前者属页面布局，后者属断点形态）。
 */

import type { ShellRegionRole, ShellSlotCapability, ShellSlotPlacement } from '../../../../../public/contracts/shell-slots/src/index.ts';
import type { ShellBreakpoint, ShellRegionDensity, ShellRegionScroll } from '../../../../../public/contracts/shell-slots/src/index.ts';
import { SHELL_BREAKPOINTS, SHELL_REGION_DENSITIES, SHELL_REGION_ROLES, SHELL_REGION_SCROLLS, SHELL_SLOT_IDS } from '../../../../../public/contracts/shell-slots/src/index.ts';
import type { LayoutTrack } from '../../../../../public/contracts/layout-tracks/src/index.ts';
import { validateLayoutTracks } from '../../../../../public/contracts/layout-tracks/src/index.ts';

/**
 * grid 分区：`areas` 沿用 CSS `grid-template-areas`（区域跨列跨行天然表达），
 * 轨道尺寸走 `layout-tracks` 契约的五档策略——固定 / 弹性 / 内容自适应 / 上下界 / 上限，
 * 不再在声明里手写 `"232px"` 这种无人可校验的字符串。
 */
export interface PartitionGrid {
  readonly areas: readonly string[];
  readonly columns: readonly LayoutTrack[];
  readonly rows: readonly LayoutTrack[];
}

export interface PartitionRegionSpec {
  readonly id: string;
  readonly label: string;
  /** 缺省 regular，封闭枚举来自外壳契约，不在这里另立一份。 */
  readonly density: ShellRegionDensity;
  /** 区域角色，取自外壳契约的封闭枚举；同一角色可出现多次（三层上带、双列侧栏）。 */
  readonly role: ShellRegionRole;
  /** 缺省 page（整页滚）；主内容区通常 region（自己滚）。 */
  readonly scroll: ShellRegionScroll;
  /** 整页滚时钉在边上。 */
  readonly sticky: boolean;
  /** 贴安全区（手机刘海与底部指示条）。 */
  readonly safeArea: boolean;
  /** 窄档收成更紧的密度档；`at` 表示「这一档及更窄」。 */
  readonly collapse?: { readonly at: ShellBreakpoint; readonly density: ShellRegionDensity };
  readonly description: string;
}

export interface PartitionLayout {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly regions: readonly PartitionRegionSpec[];
  readonly grid: PartitionGrid;
  /** 平板档分区；缺省时按窄屏规则推导。 */
  readonly tablet?: PartitionGrid;
  readonly mobile?: PartitionGrid;
  /** 窄屏从 grid 移除、改由抽屉承载的区域。 */
  readonly drawerRegions?: readonly string[];
  /**
   * 形态自己声明的槽位落区（`declaration.slots`）。声明优先，推导兜底：
   * 写了就以这里为准，没写的槽位由 `binding-rules.ts` 按区域集合推出来。
   */
  readonly slots?: Readonly<Partial<Record<string, ShellSlotCapability>>>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`形态声明缺少 ${field}`);
  return value;
}

function strings(value: unknown, field: string): readonly string[] {
  if (!Array.isArray(value) || value.length === 0 || value.some((item) => typeof item !== 'string')) {
    throw new Error(`形态声明的 ${field} 必须是非空字符串数组`);
  }
  return value as readonly string[];
}

function tracksOf(value: unknown, field: string): readonly LayoutTrack[] {
  const result = validateLayoutTracks(value, field);
  if (!result.ok) throw new Error(`形态声明的 ${field} 有误：${result.errors.join('；')}`);
  return Object.freeze([...(value as readonly LayoutTrack[])]);
}

function gridOf(value: unknown, field: string): PartitionGrid {
  if (!isRecord(value)) throw new Error(`形态声明缺少 ${field}`);
  const grid = {
    areas: strings(value.areas, `${field}.areas`),
    columns: tracksOf(value.columns, `${field}.columns`),
    rows: tracksOf(value.rows, `${field}.rows`),
  };
  for (const [index, area] of grid.areas.entries()) {
    const tokens = area.trim().split(/\s+/);
    if (tokens.length !== grid.columns.length) {
      throw new Error(`${field}.areas 第 ${index + 1} 行有 ${tokens.length} 格，columns 有 ${grid.columns.length} 列`);
    }
  }
  if (grid.areas.length !== grid.rows.length) {
    throw new Error(`${field}.areas 有 ${grid.areas.length} 行，rows 有 ${grid.rows.length} 行`);
  }
  return Object.freeze(grid);
}

function regionsOf(value: unknown): readonly PartitionRegionSpec[] {
  if (!Array.isArray(value) || value.length === 0) throw new Error('形态声明缺少 regions');
  const seen = new Set<string>();
  return Object.freeze(value.map((item): PartitionRegionSpec => {
    if (!isRecord(item)) throw new Error('regions 的每一项必须是对象');
    const id = text(item.id, 'regions[].id');
    if (seen.has(id)) throw new Error(`region id 重复：${id}`);
    seen.add(id);
    const role = text(item.role, `regions[${id}].role`);
    if (!(SHELL_REGION_ROLES as readonly string[]).includes(role)) {
      throw new Error(`region ${id} 的角色 ${role} 不在外壳契约的封闭枚举里：${SHELL_REGION_ROLES.join(' / ')}`);
    }
    const density = item.density === undefined ? 'regular' : text(item.density, `regions[${id}].density`);
    if (!(SHELL_REGION_DENSITIES as readonly string[]).includes(density)) {
      throw new Error(`region ${id} 的 density ${density} 不在外壳契约的封闭枚举里：${SHELL_REGION_DENSITIES.join(' / ')}`);
    }
    const scrollRaw = item.scroll === undefined ? 'page' : text(item.scroll, `regions[${id}].scroll`);
    if (!(SHELL_REGION_SCROLLS as readonly string[]).includes(scrollRaw)) {
      throw new Error(`region ${id} 的 scroll ${scrollRaw} 不在外壳契约的封闭枚举里：${SHELL_REGION_SCROLLS.join(' / ')}`);
    }
    const collapseRaw = item.collapse;
    const collapse = collapseRaw === undefined
      ? undefined
      : (() => {
        if (!isRecord(collapseRaw)) throw new Error(`region ${id} 的 collapse 必须是对象`);
        const at = text(collapseRaw.at, `regions[${id}].collapse.at`);
        if (!(SHELL_BREAKPOINTS as readonly string[]).includes(at)) {
          throw new Error(`region ${id} 的 collapse.at ${at} 不是断点：${SHELL_BREAKPOINTS.join(' / ')}`);
        }
        const to = text(collapseRaw.density, `regions[${id}].collapse.density`);
        if (!(SHELL_REGION_DENSITIES as readonly string[]).includes(to)) {
          throw new Error(`region ${id} 的 collapse.density ${to} 不在密度枚举里：${SHELL_REGION_DENSITIES.join(' / ')}`);
        }
        return Object.freeze({ at: at as ShellBreakpoint, density: to as ShellRegionDensity });
      })();
    return Object.freeze({
      id,
      label: text(item.label, `regions[${id}].label`),
      density: density as ShellRegionDensity,
      role: role as ShellRegionRole,
      scroll: scrollRaw as ShellRegionScroll,
      sticky: item.sticky === true,
      safeArea: item.safeArea === true,
      ...(collapse === undefined ? {} : { collapse }),
      description: typeof item.description === 'string' ? item.description : '',
    });
  }));
}

function placementOf(value: unknown, slot: string, regionIds: ReadonlySet<string>): ShellSlotPlacement {
  if (!isRecord(value)) throw new Error(`槽位 ${slot} 的 binding.default 必须是对象`);
  const region = text(value.region, `slots.${slot}.binding.default.region`);
  if (!regionIds.has(region)) throw new Error(`槽位 ${slot} 落在不存在的区域：${region}`);
  return Object.freeze({
    region,
    presentation: text(value.presentation, `slots.${slot}.binding.default.presentation`),
    ...(typeof value.order === 'number' ? { order: value.order } : {}),
    ...(typeof value.anchor === 'string' ? { anchor: value.anchor } : {}),
  });
}

/** `declaration.slots` → 槽位能力表；键必须是契约里封闭的槽位 id，落区必须指向本形态真实的区域。 */
function slotsOf(value: unknown, regionIds: ReadonlySet<string>): Readonly<Partial<Record<string, ShellSlotCapability>>> {
  if (!isRecord(value)) throw new Error('形态声明缺少 slots');
  const slots: Partial<Record<string, ShellSlotCapability>> = {};
  for (const [slot, raw] of Object.entries(value)) {
    if (!(SHELL_SLOT_IDS as readonly string[]).includes(slot)) {
      throw new Error(`槽位 ${slot} 不在外壳契约的封闭枚举里：${SHELL_SLOT_IDS.join(' / ')}`);
    }
    if (!isRecord(raw)) throw new Error(`槽位 ${slot} 必须是对象`);
    const state = text(raw.state, `slots.${slot}.state`);
    const binding = isRecord(raw.binding) ? raw.binding : undefined;
    const degradation = isRecord(raw.degradation) ? raw.degradation : undefined;
    if (state === 'provided' && binding === undefined) throw new Error(`槽位 ${slot} 声明 provided 但没有 binding`);
    if (state === 'degraded' && degradation === undefined) throw new Error(`槽位 ${slot} 声明 degraded 但没有降级目标`);
    if (state !== 'degraded' && degradation !== undefined) throw new Error(`槽位 ${slot} 只有 degraded 状态允许带降级目标`);
    slots[slot] = Object.freeze({
      state: state as ShellSlotCapability['state'],
      ...(binding === undefined ? {} : {
        binding: Object.freeze({
          default: placementOf(binding.default, slot, regionIds),
          ...(binding.desktop === undefined ? {} : { desktop: placementOf(binding.desktop, slot, regionIds) }),
          ...(binding.tablet === undefined ? {} : { tablet: placementOf(binding.tablet, slot, regionIds) }),
          ...(binding.mobile === undefined ? {} : { mobile: placementOf(binding.mobile, slot, regionIds) }),
        }),
      }),
      ...(degradation === undefined ? {} : {
        degradation: Object.freeze({
          target: text(degradation.target, `slots.${slot}.degradation.target`),
          mode: degradation.mode === 'inline' ? 'inline' as const : 'replace' as const,
        }),
      }),
    });
  }
  return Object.freeze(slots);
}

/**
 * 形态声明文件（`shells/forms/<id>.json`）→ 布局。
 *
 * 字段名沿用契约：文件里是 `declaration.layout / title / description / regions / slots`，
 * 落到运行时是 `id / title / summary / regions / slots`。未知或有缺的字段当场报错，不静默回退。
 */
export function partitionLayoutOf(record: unknown): PartitionLayout {
  if (!isRecord(record)) throw new Error('形态声明文件必须是对象');
  const declaration = record.declaration;
  if (!isRecord(declaration)) throw new Error('形态声明文件缺少 declaration');
  const regions = regionsOf(declaration.regions);
  const regionIds: ReadonlySet<string> = new Set(regions.map((region) => region.id));
  const drawerRegions = record.drawerRegions === undefined ? undefined : strings(record.drawerRegions, 'drawerRegions');
  return Object.freeze({
    id: text(declaration.layout, 'declaration.layout'),
    title: text(declaration.title, 'declaration.title'),
    summary: typeof declaration.description === 'string' ? declaration.description : '',
    regions,
    slots: slotsOf(declaration.slots, regionIds),
    grid: gridOf(record.grid, 'grid'),
    ...(record.tablet === undefined ? {} : { tablet: gridOf(record.tablet, 'tablet') }),
    ...(record.mobile === undefined ? {} : { mobile: gridOf(record.mobile, 'mobile') }),
    ...(drawerRegions === undefined ? {} : { drawerRegions }),
  });
}
