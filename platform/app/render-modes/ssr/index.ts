/** 服务端渲染：每次请求在服务端产出完整首屏，链接走运行时路由。 */
import type { RenderModeStrategy } from '../index.ts';

export const ssrMode: RenderModeStrategy = {
  mode: 'ssr',
  emitsPageMarkup: true,
  usesStaticIndex: false,
};
