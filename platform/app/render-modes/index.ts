/**
 * 渲染形态登记：一家形态一个目录，各自只回答「什么时候产出什么」。
 *
 * 新形态（例如流式）＝新增目录并在这里登记；装配、页面契约、链接拼法不跟着变。
 */
import type { RenderMode } from '../types.ts';
import { ssrMode } from './ssr/index.ts';
import { staticMode } from './static/index.ts';
import { csrMode } from './csr/index.ts';

/** 一种渲染形态的静态事实：是否在文档里出页面标记、链接是否从静态索引解析。 */
export interface RenderModeStrategy {
  readonly mode: RenderMode;
  /** 文档首屏是否直接包含页面标记；false 表示交给客户端拉数据后渲染。 */
  readonly emitsPageMarkup: boolean;
  /** 链接是否按静态导出的状态目录解析，而不是运行时路由。 */
  readonly usesStaticIndex: boolean;
}

export const RENDER_MODES: Readonly<Record<RenderMode, RenderModeStrategy>> = {
  ssr: ssrMode,
  static: staticMode,
  csr: csrMode,
};

/** 默认形态：没声明时按服务端渲染装配（产品模板与平台自身的有状态页面需要首屏标记）。 */
export const DEFAULT_RENDER_MODE: RenderMode = 'ssr';
