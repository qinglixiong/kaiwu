/** 静态导出：构建期把每个状态页写成分目录文件，链接按状态索引解析。 */
import type { RenderModeStrategy } from '../index.ts';

export const staticMode: RenderModeStrategy = {
  mode: 'static',
  emitsPageMarkup: true,
  usesStaticIndex: true,
};
