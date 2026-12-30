/**
 * Vue 3 页面渲染器：直接用官方 `vue/server-renderer` 把 Vue VNode 渲染为 HTML 字符串。
 * 返回 Promise（官方 API 为异步），渲染管线统一 `await`。
 */
import { Fragment, h, isVNode, type VNode } from 'vue';
import { renderToString } from 'vue/server-renderer';
import type { PageRenderer } from '../../page-definition.ts';

export function vueFragment(children: unknown[]): VNode {
  return h(Fragment as never, null, children as never) as unknown as VNode;
}

export function toVueVNode(view: unknown): VNode {
  return isVNode(view) ? view : vueFragment([view]);
}

export const vueRenderer: PageRenderer = async (view: unknown): Promise<string> => {
  return renderToString(toVueVNode(view) as never);
};
