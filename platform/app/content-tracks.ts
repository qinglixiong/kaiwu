/**
 * 页面分区 → 外壳内容轨道的中性投影。
 *
 * 服务端首屏与客户端接管必须算出同一份结构，否则水合后内容区会整格消失；
 * 所以这里只依赖公开契约与类型，不碰渲染器、不碰读盘模块，两侧共用。
 */
import { PAGE_LAYOUT_IDS, contentCells, layoutTracks, pageLayoutById } from '../public/contracts/page-layout/src/index.ts';
import type { ShellContentTracks, ShellLayoutBinding } from './types.ts';

/** 页面声明的分区；省略即单栏。 */
export function pageLayoutOf(page: unknown): string {
  return (page as { layout?: string } | null | undefined)?.layout ?? 'single';
}

/** 未支持多区的布局被选中即报错：保留位不许静默退回单栏。 */
export function contentTracksFor(binding: ShellLayoutBinding, layoutId: string, detail?: unknown): ShellContentTracks | undefined {
  if (layoutId === 'single') return undefined;
  if (binding.consumesContentTracks !== true) {
    throw new Error(`布局 ${binding.layoutId} 尚未支持多区内容：页面声明了 ${layoutId}，该能力是保留位，选中即报错，不降级为单栏`);
  }
  if (!(PAGE_LAYOUT_IDS as readonly string[]).includes(layoutId)) {
    throw new Error(`未知的内容区分区 ${layoutId}：可选 ${PAGE_LAYOUT_IDS.join(' / ')}`);
  }
  const tracks = layoutTracks(pageLayoutById(layoutId as (typeof PAGE_LAYOUT_IDS)[number]));
  return {
    layoutId,
    columns: tracks.columns,
    regions: tracks.regions.map((region) => ({ id: region.id, scroll: region.scroll })),
    ...(detail === undefined ? {} : { detail }),
  };
}

/** 模型形态的轨道：外壳模型消费的是「每个格子放什么」，不是区清单。 */
export interface ContentTracksModel {
  readonly layoutId: string;
  readonly columns: string;
  readonly cells: ReadonlyArray<{ readonly region: string; readonly scroll: string; readonly content: string }>;
  readonly detail?: unknown;
}

/**
 * 客户端接管内容区时用这一份：与首屏 `shellModel` 同口径（区 → 格），
 * 不用布局各自再算一遍，两侧算出的格子才能逐格对上。
 */
export function contentTracksModel(binding: ShellLayoutBinding, layoutId: string, detail?: unknown): ContentTracksModel | undefined {
  const tracks = contentTracksFor(binding, layoutId, detail);
  if (tracks === undefined) return undefined;
  return {
    layoutId: tracks.layoutId,
    columns: tracks.columns,
    cells: contentCells(tracks.regions),
    ...(tracks.detail === undefined ? {} : { detail: tracks.detail }),
  };
}
