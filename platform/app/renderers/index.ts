/**
 * 渲染器登记：一家框架一份实现，契约是 `PageRenderer`（`(nodes: unknown) => string`）。
 *
 * 结构上并列表达「多套渲染」：装配点按名字取实现，页面契约、数据装载、资源路径都不跟着框架走。
 * 新增框架只加一个目录并在这里登记，不改 `page-definition.ts`。
 */
import type { PageRenderer } from '../page-definition.ts';
import { reactRenderer } from './react/renderer.ts';

export const RENDERERS: Readonly<Record<string, PageRenderer>> = {
  react: reactRenderer,
};

/** 装配点默认渲染器：当前产品模板以 React 为默认绑定，其它框架按名取用。 */
export const DEFAULT_RENDERER: PageRenderer = reactRenderer;
