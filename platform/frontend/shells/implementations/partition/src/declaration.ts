/**
 * 分区外壳的声明类型，以及「外壳声明 + 布局算法 → 布局」的唯一解析入口（`kaiwu.shell-slots/4`）。
 *
 * 两层分工：
 *  - 外壳（`shells/forms/<id>/form.json`）只说：有哪几个常驻容器、每个槽位落在哪个容器、窄档用哪个承载位。
 *  - 算法（同目录 `layouts/<id>.json`）只说：这些容器怎么摆、每个轨道给多少、要哪些动效。
 *
 * 尺寸不在外壳里，所以改宽度只改算法的一个数字；同一个外壳可以挂多套并列算法，
 * 也可以原地改其中一套。密度不再是声明字段，由轨道宽度派生（`regionDensityOf`）。
 */

import type { ShellRegionAxis, ShellRegionStickyEdge, ShellSlotCapability, ShellSurface } from '../../../../../public/contracts/shell-slots/src/index.ts';
import type { ShellRegionScroll } from '../../../../../public/contracts/shell-slots/src/index.ts';
import { SHELL_REGION_AXES, SHELL_REGION_SCROLLS, SHELL_REGION_STICKY_EDGES, SHELL_SLOT_IDS, SHELL_SURFACES } from '../../../../../public/contracts/shell-slots/src/index.ts';
import type { ShellLayoutAlgorithm } from '../../../../../public/contracts/shell-layout/src/index.ts';
import { validateShellLayoutAlgorithm } from '../../../../../public/contracts/shell-layout/src/index.ts';

export interface PartitionRegionSpec {
  readonly id: string;
  readonly label: string;
  /** 区的物理走向：竖条或横带。同一走向可出现多次（三层上带、双列侧栏）。 */
  readonly axis: ShellRegionAxis;
  /** 缺省 page（整页滚）；主内容区通常 region（自己滚）。 */
  readonly scroll: ShellRegionScroll;
  /** 整页滚时钉在边上：top 钉上沿、bottom 钉下沿；缺省随内容滚走。 */
  readonly sticky?: ShellRegionStickyEdge;
  /** 贴安全区（手机刘海与底部指示条）。 */
  readonly safeArea: boolean;
  readonly description: string;
}

export interface PartitionLayout {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly regions: readonly PartitionRegionSpec[];
  /**
   * 外壳声明的槽位落区。声明优先，推导兜底：写了就以这里为准，
   * 没写的槽位由 `binding-rules.ts` 按区域集合推出来。
   */
  readonly slots: Readonly<Partial<Record<string, ShellSlotCapability>>>;
  /** 并列的布局算法。顺序即资产总览的展示顺序。 */
  readonly layouts: readonly ShellLayoutAlgorithm[];
  /** 这个入口默认用哪套算法。 */
  readonly defaultLayout: string;
  /** 承载位：窄档把哪些区收进抽屉/浮层。不占常驻面积，不算容器。 */
  readonly surfaces: Readonly<Partial<Record<ShellSurface, readonly string[]>>>;
  /**
   * 按布局档覆盖槽位落区（`declaration.layoutSlots[algorithmId]`）。
   * 同一族不同档的容器身份不同，族级 `slots` 一份表达不了：图标条只接一级入口、侧栏接导航树、
   * 面板接详情，得由档自己说。没写的槽位继续用族级 `slots`，再没有才按区推导。
   */
  readonly layoutSlots: Readonly<Record<string, Readonly<Partial<Record<string, ShellSlotCapability>>>>>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`外壳声明缺少 ${field}`);
  return value;
}

function strings(value: unknown, field: string): readonly string[] {
  if (!Array.isArray(value) || value.length === 0 || value.some((item) => typeof item !== 'string')) {
    throw new Error(`外壳声明的 ${field} 必须是非空字符串数组`);
  }
  return value as readonly string[];
}

function regionsOf(value: unknown): readonly PartitionRegionSpec[] {
  if (!Array.isArray(value) || value.length === 0) throw new Error('外壳声明缺少 regions');
  const seen = new Set<string>();
  return Object.freeze(value.map((item): PartitionRegionSpec => {
    if (!isRecord(item)) throw new Error('regions 的每一项必须是对象');
    const id = text(item.id, 'regions[].id');
    if (seen.has(id)) throw new Error(`region id 重复：${id}`);
    seen.add(id);
    const axis = text(item.axis, `regions[${id}].axis`);
    if (!(SHELL_REGION_AXES as readonly string[]).includes(axis)) {
      throw new Error(`region ${id} 的走向 ${axis} 不在外壳契约的封闭枚举里：${SHELL_REGION_AXES.join(' / ')}`);
    }
    const scrollRaw = item.scroll === undefined ? 'page' : text(item.scroll, `regions[${id}].scroll`);
    if (!(SHELL_REGION_SCROLLS as readonly string[]).includes(scrollRaw)) {
      throw new Error(`region ${id} 的 scroll ${scrollRaw} 不在外壳契约的封闭枚举里：${SHELL_REGION_SCROLLS.join(' / ')}`);
    }
    return Object.freeze({
      id,
      label: text(item.label, `regions[${id}].label`),
      axis: axis as ShellRegionAxis,
      scroll: scrollRaw as ShellRegionScroll,
      ...(item.sticky === undefined ? {} : { sticky: text(item.sticky, `regions[${id}].sticky`) as ShellRegionStickyEdge }),
      safeArea: item.safeArea === true,
      description: typeof item.description === 'string' ? item.description : '',
    });
  }));
}

function placementOf(value: unknown, slot: string, regionIds: ReadonlySet<string>) {
  if (!isRecord(value)) throw new Error(`槽位 ${slot} 的 binding.default 必须是对象`);
  const region = text(value.region, `slots.${slot}.binding.default.region`);
  if (!regionIds.has(region)) throw new Error(`槽位 ${slot} 落在不存在的区域：${region}`);
  // 契约允许钉形态（`preferred`）；解析不保留它，就等于声明了也不生效、还不报错。
  return Object.freeze({
    region,
    ...(typeof value.presentation === 'string' ? { presentation: value.presentation } : {}),
    ...(typeof value.order === 'number' ? { order: value.order } : {}),
    ...(typeof value.anchor === 'string' ? { anchor: value.anchor } : {}),
  });
}

/** `declaration.slots` → 槽位能力表；键必须是契约里封闭的槽位 id，落区必须指向本外壳真实的区域。 */
function slotsOf(value: unknown, regionIds: ReadonlySet<string>): Readonly<Partial<Record<string, ShellSlotCapability>>> {
  if (!isRecord(value)) throw new Error('外壳声明缺少 slots');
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
 * 档级槽位覆盖：键必须在这套外壳登记过的档里，值按与族级 `slots` 完全相同的口径解析，
 * 所以「族级」与「档级」不会出现两套写法。没写就是没有覆盖。
 */
function layoutSlotsOf(
  value: unknown,
  regionIds: ReadonlySet<string>,
  layoutIds: readonly string[],
): Readonly<Record<string, Readonly<Partial<Record<string, ShellSlotCapability>>>>> {
  if (value === undefined) return {};
  if (!isRecord(value)) throw new Error('declaration.layoutSlots 必须是对象');
  const result: Record<string, Readonly<Partial<Record<string, ShellSlotCapability>>>> = {};
  for (const [algorithmId, override] of Object.entries(value)) {
    if (!layoutIds.includes(algorithmId)) {
      throw new Error(`layoutSlots.${algorithmId} 不是这套外壳登记的档：${layoutIds.join(' / ')}`);
    }
    if (!isRecord(override)) throw new Error(`layoutSlots.${algorithmId} 必须是对象`);
    result[algorithmId] = slotsOf(override, regionIds);
  }
  return result;
}

function surfacesOf(value: unknown): Readonly<Partial<Record<ShellSurface, readonly string[]>>> {
  if (value === undefined) return Object.freeze({});
  if (!isRecord(value)) throw new Error('surfaces 必须是对象');
  const surfaces: Partial<Record<ShellSurface, readonly string[]>> = {};
  for (const [surface, regions] of Object.entries(value)) {
    if (!(SHELL_SURFACES as readonly string[]).includes(surface)) {
      throw new Error(`承载位 ${surface} 不在封闭枚举里：${SHELL_SURFACES.join(' / ')}`);
    }
    surfaces[surface as ShellSurface] = Object.freeze([...strings(regions, `surfaces.${surface}`)]);
  }
  return Object.freeze(surfaces);
}

function algorithmOf(value: unknown): ShellLayoutAlgorithm {
  const validation = validateShellLayoutAlgorithm(value);
  if (!validation.ok) throw new Error(`布局算法有误：${validation.errors.join('；')}`);
  return value as ShellLayoutAlgorithm;
}

/**
 * 外壳声明文件（`shells/forms/<id>/form.json`）+ 它下面并列的算法文件 → 布局。
 *
 * 未知或缺的字段当场报错，不静默回退；默认算法必须在并列清单里，
 * 算法 id 也必须与清单登记一致——这两条保证了「外壳说的算法」和「磁盘上有的算法」不会错位。
 */
export function partitionLayoutOf(record: unknown, algorithmRecords: readonly unknown[]): PartitionLayout {
  if (!isRecord(record)) throw new Error('外壳声明文件必须是对象');
  const declaration = record.declaration;
  if (!isRecord(declaration)) throw new Error('外壳声明文件缺少 declaration');
  const regions = regionsOf(declaration.regions);
  const regionIds: ReadonlySet<string> = new Set(regions.map((region) => region.id));
  const layouts = Object.freeze(algorithmRecords.map(algorithmOf));
  if (layouts.length === 0) throw new Error('外壳至少需要一套布局算法（layouts/<id>.json）');
  const declaredIds = strings(declaration.layouts, 'declaration.layouts');
  const diskIds = new Set(layouts.map((algorithm) => algorithm.id));
  for (const id of declaredIds) {
    if (!diskIds.has(id)) throw new Error(`外壳登记了算法 ${id}，但 layouts/ 下没有这个文件`);
  }
  for (const id of diskIds) {
    if (!declaredIds.includes(id)) throw new Error(`layouts/ 下有算法 ${id}，但外壳没有登记它`);
  }
  const defaultLayout = text(declaration.defaultLayout, 'declaration.defaultLayout');
  if (!declaredIds.includes(defaultLayout)) throw new Error(`默认算法 ${defaultLayout} 不在登记的算子里`);
  return Object.freeze({
    id: text(declaration.layout, 'declaration.layout'),
    title: text(declaration.title, 'declaration.title'),
    summary: typeof declaration.description === 'string' ? declaration.description : '',
    regions,
    slots: slotsOf(declaration.slots, regionIds),
    layoutSlots: Object.freeze(layoutSlotsOf(declaration.layoutSlots, regionIds, layouts.map((algorithm) => algorithm.id))),
    layouts,
    defaultLayout,
    surfaces: surfacesOf(declaration.surfaces),
  });
}

/** 按 id 取一套算法；缺省取外壳声明的默认算法。 */
export function algorithmOfLayout(layout: PartitionLayout, id: string = layout.defaultLayout): ShellLayoutAlgorithm {
  const found = layout.layouts.find((algorithm) => algorithm.id === id);
  if (found === undefined) throw new Error(`外壳 ${layout.id} 没有算法 ${id}`);
  return found;
}
