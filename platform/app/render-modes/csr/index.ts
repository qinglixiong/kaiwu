/** 纯客户端：文档只有骨架与同源数据，页面标记由客户端渲染。 */
import type { RenderModeStrategy } from '../index.ts';

export const csrMode: RenderModeStrategy = {
  mode: 'csr',
  emitsPageMarkup: false,
  usesStaticIndex: false,
};
