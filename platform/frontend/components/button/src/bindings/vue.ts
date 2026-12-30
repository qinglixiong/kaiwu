/**
 * button 的 Vue 宿主薄绑定：注入 Vue API，不 import Vue，不打包框架。
 * 结构仍由 Button() 唯一产出；VNode→Vue 的翻译走 view-bindings 的共享实现 toVue。
 */
import { Button } from '../button.ts';
import type { ButtonProps } from '../../contract.d.ts';
import { toVue, type VueApi } from '#kaiwu/view-bindings';

export interface VueButtonApi {
  h(tag: unknown, props: Record<string, unknown>, children?: unknown): unknown;
  defineComponent?(options: Record<string, unknown>): unknown;
}

export type VueButtonProps = ButtonProps & { children?: string | number };

export function toVueButtonNode(Vue: VueButtonApi, node: unknown): unknown {
  return toVue(Vue as VueApi, node);
}

export function createVueButtonBinding(Vue: VueButtonApi): unknown {
  if (!Vue || typeof Vue.h !== 'function') throw new TypeError('createVueButtonBinding 需要注入 Vue.h');
  if (typeof Vue.defineComponent !== 'function') throw new TypeError('createVueButtonBinding 需要 Vue.defineComponent');
  return Vue.defineComponent({
    name: 'KaiwuButton',
    inheritAttrs: false,
    setup(props: Record<string, unknown>, ctx?: { attrs?: Record<string, unknown> }) {
      return () => {
        const p = { ...(ctx?.attrs ?? {}), ...props } as VueButtonProps;
        const { children, ...rest } = p;
        return toVueButtonNode(Vue, Button(rest as Record<string, unknown>, children));
      };
    },
  });
}
