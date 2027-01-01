/**
 * 页面分区 → 外壳内容轨道的中性投影。
 *
 * 服务端首屏与客户端接管必须算出同一份结构，否则水合后内容区会整格消失；
 * 所以这里只依赖公开契约与类型，不碰渲染器、不碰读盘模块，两侧共用。
 *
 * 内容归属由「页面声明的插入点」× 「分区声明的点 → 区」共同决定，不按格序猜、也不静默丢弃：
 * 页面只说自己往哪个插入点放什么，换分区时业务声明一个字不用改。
 */
import { PAGE_LAYOUT_IDS, contentCells, layoutTracks } from '../public/contracts/page-layout/src/index.ts';
import { pageLayoutById } from './page-layouts.ts';
import type { PageInsertion, PageLayoutDeclaration } from '../public/contracts/page-layout/src/index.ts';
import type { ShellContentTracks, ShellLayoutBinding } from './types.ts';

/** 页面侧的内容寻址最小面：声明了哪些点、每个点放什么。 */
export interface InsertionContentSource {
  readonly insertions?: readonly PageInsertion[];
  readonly contents?: Readonly<Record<string, unknown>>;
}

/** 页面声明的分区；省略即单栏。 */
export function pageLayoutOf(page: unknown): string {
  return (page as { layout?: string } | null | undefined)?.layout ?? 'single';
}

function primaryRegionOf(layout: PageLayoutDeclaration): string | undefined {
  return layout.regions.find((region) => region.role === 'primary')?.id ?? layout.regions[0]?.id;
}

/**
 * 插入点内容 → 区内容。一个点只属于一个区；同区多点按声明顺序合成一个节点序列。
 * 三条硬规矩：点必须被页面声明过、点必须由所选分区提供、主区不接受插入点内容（主区放页面视图）。
 */
function contentByRegion(layout: PageLayoutDeclaration, source?: InsertionContentSource): ReadonlyMap<string, unknown> {
  const contents = source?.contents;
  if (contents === undefined) return new Map();
  const declared = new Set((source?.insertions ?? []).map((insertion) => insertion.point));
  const primary = primaryRegionOf(layout);
  const grouped = new Map<string, unknown[]>();

  for (const [point, node] of Object.entries(contents)) {
    if (!declared.has(point)) {
      throw new Error(`插入点 ${point} 没有在页面声明里列出：内容无处安放，不把它静默丢弃（在 insertions 里声明该点）`);
    }
    const insertionPoint = layout.insertionPoints.find((item) => item.id === point);
    if (insertionPoint === undefined) {
      const available = layout.insertionPoints.map((item) => item.id).join(' / ');
      throw new Error(`插入点 ${point} 不在分区 ${layout.id} 的声明里：可选 ${available}`);
    }
    if (insertionPoint.region === primary) {
      throw new Error(`插入点 ${point} 落在主区 ${String(primary)}：主区内容由页面视图承载，不接受额外内容`);
    }
    const list = grouped.get(insertionPoint.region) ?? [];
    list.push(node);
    grouped.set(insertionPoint.region, list);
  }

  const merged = new Map<string, unknown>();
  for (const [region, nodes] of grouped) merged.set(region, nodes.length === 1 ? nodes[0] : nodes);
  return merged;
}

/** 未支持多区的布局被选中即报错：保留位不许静默退回单栏。 */
export function contentTracksFor(binding: ShellLayoutBinding, layoutId: string, source?: InsertionContentSource): ShellContentTracks | undefined {
  if (layoutId === 'single') {
    const points = Object.keys(source?.contents ?? {});
    if (points.length > 0) {
      throw new Error(`单栏没有从区：插入点内容无处安放（页面给了 ${points.join('、')}）`);
    }
    return undefined;
  }
  if (binding.consumesContentTracks !== true) {
    throw new Error(`布局 ${binding.layoutId} 尚未支持多区内容：页面声明了 ${layoutId}，该能力是保留位，选中即报错，不降级为单栏`);
  }
  if (!(PAGE_LAYOUT_IDS as readonly string[]).includes(layoutId)) {
    throw new Error(`未知的内容区分区 ${layoutId}：可选 ${PAGE_LAYOUT_IDS.join(' / ')}`);
  }
  const layout = pageLayoutById(layoutId as (typeof PAGE_LAYOUT_IDS)[number]);
  const byRegion = contentByRegion(layout, source);
  const tracks = layoutTracks(layout);
  return {
    layoutId,
    columns: tracks.columns,
    regions: tracks.regions.map((region) => ({
      id: region.id,
      scroll: region.scroll,
      ...(byRegion.has(region.id) ? { content: byRegion.get(region.id) } : {}),
    })),
  };
}

/** 模型形态的轨道：外壳模型消费的是「每个格子放什么」，不是区清单。 */
export interface ContentTracksModel {
  readonly layoutId: string;
  readonly columns: string;
  readonly cells: ReadonlyArray<{
    readonly region: string;
    readonly scroll: string;
    /** page：主区放页面视图；detail：本格放自己那个插入点的内容。 */
    readonly content: 'page' | 'detail';
    /** 本格内容；省略即该格留空。 */
    readonly node?: unknown;
  }>;
}

/**
 * 客户端接管内容区时用这一份：与首屏 `shellModel` 同口径（区 → 格 → 本格内容），
 * 不用布局各自再算一遍，两侧算出的格子才能逐格对上。
 */
export function contentTracksModel(binding: ShellLayoutBinding, layoutId: string, source?: InsertionContentSource): ContentTracksModel | undefined {
  const tracks = contentTracksFor(binding, layoutId, source);
  if (tracks === undefined) return undefined;
  return {
    layoutId: tracks.layoutId,
    columns: tracks.columns,
    cells: contentCells(tracks.regions).map((cell) => {
      const region = tracks.regions.find((item) => item.id === cell.region);
      return {
        region: cell.region,
        scroll: cell.scroll,
        content: cell.content,
        ...(region?.content === undefined ? {} : { node: region.content }),
      };
    }),
  };
}
