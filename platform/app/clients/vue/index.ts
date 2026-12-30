/**
 * Vue 客户端运行时：保留位。
 *
 * 位置与 `clients/react` 对称：控制台装配、壳运行时、预览三个入口各就各位，
 * 实现随真实 Vue 消费方补（Vue 3 + `createApp().mount()`）。
 */
import { RESERVED_REASON } from '../../renderers/vue/renderer.ts';

export const mountVueConsoleClient = (): never => {
  throw new Error(RESERVED_REASON);
};

export const mountVueShellClient = (): never => {
  throw new Error(RESERVED_REASON);
};

export const mountVuePreviewClient = (): never => {
  throw new Error(RESERVED_REASON);
};
