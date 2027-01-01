/**
 * 分区外壳的声明类型，以及「外壳声明 + 布局算法 → 布局」的唯一解析入口（`kaiwu.shell-slots/5`）。
 *
 * 三层分工，谁都不许越界：
 *  - 外壳（`shells/forms/<id>/form.json`）只说：有哪几个常驻容器、这套壳能力上有没有某个槽位、窄档用哪个承载位。
 *  - 布局算法（同目录 `layouts/<id>.json`）只说：这些容器怎么摆、每个轨道给多少、**哪个容器是主内容区**、
 *    **每个容器按什么顺序收哪些槽位**、这一档里谁顶替谁。
 *  - 槽位定义（公开契约）只说：这个能力在什么空间里长什么样、尺寸下限多少。
 *
 * 落区放在算法里，是因为「能放哪」只有在壳和这一档几何都确定之后才存在：同一个搜索槽位，
 * VS Code 档落菜单栏、工作台档落工具栏，槽位定义一个字都不该改。
 *
 * 尺寸不在外壳里，所以改宽度只改算法的一个数字；同一个外壳可以挂多套并列算法，
 * 也可以原地改其中一套。
 */

import type { ShellRegionAxis, ShellRegionStickyEdge, ShellSlotCapability, ShellSurface } from '../../../../../public/contracts/shell-slots/src/index.ts';
import type { ShellRegionScroll } from '../../../../../public/contracts/shell-slots/src/index.ts';
import { placementsFrom } from '../../../../../public/contracts/shell-slots/src/index.ts';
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
   * 外壳层的能力表：这套壳有没有这个槽位。**不含落区**——落区由各档算法声明。
   * `provided` 只表示能力上支持，某一档到底放在哪、放不放，看那一档的 `containers`。
   */
  readonly slots: Readonly<Partial<Record<string, ShellSlotCapability>>>;
  /** 并列的布局算法。顺序即资产总览的展示顺序。 */
  readonly layouts: readonly ShellLayoutAlgorithm[];
  /** 这个入口默认用哪套算法。 */
  readonly defaultLayout: string;
  /** 承载位：窄档把哪些区收进抽屉/浮层。不占常驻面积，不算容器。 */
  readonly surfaces: Readonly<Partial<Record<ShellSurface, readonly string[]>>>;
  /**
   * 按档展开后的完整落区表（`layoutSlots[algorithmId][slot]`），由各档 `containers` + `degraded` 生成。
   * 这是求值器唯一的落区来源：档里没列的槽位这一档就没有位置，不会回落到族级或推导。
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

/** `declaration.slots` → 外壳层能力表；键必须是契约里封闭的槽位 id，值只许写 `state`。 */
function slotsOf(value: unknown): Readonly<Partial<Record<string, ShellSlotCapability>>> {
  if (!isRecord(value)) throw new Error('外壳声明缺少 slots');
  const slots: Partial<Record<string, ShellSlotCapability>> = {};
  for (const [slot, raw] of Object.entries(value)) {
    if (!(SHELL_SLOT_IDS as readonly string[]).includes(slot)) {
      throw new Error(`槽位 ${slot} 不在外壳契约的封闭枚举里：${SHELL_SLOT_IDS.join(' / ')}`);
    }
    if (!isRecord(raw)) throw new Error(`槽位 ${slot} 必须是对象`);
    for (const key of Object.keys(raw)) {
      if (key !== 'state') {
        throw new Error(`槽位 ${slot} 在外壳里只声明能力（state），不声明 ${key}：落区与降级由布局档声明`);
      }
    }
    const state = text(raw.state, `slots.${slot}.state`);
    if (state !== 'provided' && state !== 'unsupported') {
      throw new Error(`槽位 ${slot} 在外壳层的状态只能是 provided / unsupported：给这一档放哪儿、谁顶替它，写在布局档里`);
    }
    slots[slot] = Object.freeze({ state });
  }
  return Object.freeze(slots);
}

/**
 * 每档的落区表：`containers` 里数组的第几个，就是这一段的第几个。
 *
 * 序号由位置给出，不再有第二个可写的地方——所以这里也是全仓唯一产生 `order` 的地方。
 * 校验只做「写对没写对」：槽位必须是本壳声明为 provided 的、主内容区必须自洽、
 * 不许一个槽位在同一档落两处。能不能装得下不在这里判。
 */
function layoutSlotsOf(
  layouts: readonly ShellLayoutAlgorithm[],
  slots: Readonly<Partial<Record<string, ShellSlotCapability>>>,
  regionIds: ReadonlySet<string>,
): Readonly<Record<string, Readonly<Partial<Record<string, ShellSlotCapability>>>>> {
  const result: Record<string, Readonly<Partial<Record<string, ShellSlotCapability>>>> = {};
  for (const algorithm of layouts) {
    const seen = new Map<string, string>();
    for (const [regionId, entries] of Object.entries(algorithm.containers ?? {})) {
      if (!regionIds.has(regionId)) throw new Error(`布局 ${algorithm.id} 的容器 ${regionId} 不在这套外壳的 regions 里`);
      for (const entry of entries) {
        const slot = entry.slot;
        if (!(SHELL_SLOT_IDS as readonly string[]).includes(slot)) {
          throw new Error(`布局 ${algorithm.id} 的容器 ${regionId} 收了不在封闭枚举里的槽位：${slot}`);
        }
        const previous = seen.get(slot);
        if (previous !== undefined) throw new Error(`布局 ${algorithm.id} 把槽位 ${slot} 同时放进 ${previous} 和 ${regionId}：一档只能落一处`);
        seen.set(slot, regionId);
        if (slots[slot]?.state !== 'provided') {
          throw new Error(`布局 ${algorithm.id} 用了槽位 ${slot}，但外壳层没有把它声明成 provided`);
        }
      }
    }
    for (const [slot, raw] of Object.entries(algorithm.degraded ?? {})) {
      if (!(SHELL_SLOT_IDS as readonly string[]).includes(slot)) {
        throw new Error(`布局 ${algorithm.id} 的 degraded 含未知槽位：${slot}`);
      }
      if (seen.has(slot)) throw new Error(`布局 ${algorithm.id} 的槽位 ${slot} 既落了位置又声明被顶替`);
      if (!(SHELL_SLOT_IDS as readonly string[]).includes(raw.target)) {
        throw new Error(`布局 ${algorithm.id} 的 degraded.${slot}.target 不是标准槽位：${raw.target}`);
      }
    }
    const map = placementsFrom(algorithm);
    const main = map.main;
    const mainRegion = main?.state === 'provided' ? main.binding?.default.region : undefined;
    if (mainRegion !== undefined && mainRegion !== algorithm.mainContainer) {
      throw new Error(`布局 ${algorithm.id} 的 mainContainer=${algorithm.mainContainer}，但 main 落在 ${mainRegion}：主内容区只能有一个`);
    }
    result[algorithm.id] = Object.freeze(map);
  }
  return Object.freeze(result);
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
  const slots = slotsOf(declaration.slots);
  return Object.freeze({
    id: text(declaration.layout, 'declaration.layout'),
    title: text(declaration.title, 'declaration.title'),
    summary: typeof declaration.description === 'string' ? declaration.description : '',
    regions,
    slots,
    layoutSlots: layoutSlotsOf(layouts, slots, regionIds),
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
