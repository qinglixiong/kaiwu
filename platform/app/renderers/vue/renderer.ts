/**
 * Vue 渲染器：保留位。
 *
 * 结构上这里就是第二套页面渲染的位置，签名与 React 那套完全相同；实现等真实 Vue 消费方
 * 出现时补上（`@vue/server-renderer` 的 `renderToString`）。被选中即抛出，不静默降级。
 */
import type { PageRenderer } from '../../page-definition.ts';

export const RESERVED_REASON = 'Vue 页面渲染器尚未实现：等真实 Vue 消费方出现时补 @vue/server-renderer 的 renderToString';

export const vueRenderer: PageRenderer = () => {
  throw new Error(RESERVED_REASON);
};
