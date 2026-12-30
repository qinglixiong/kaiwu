/**
 * input 的 Vue 宿主薄绑定：状态与校验由 createInputBehavior 唯一负责；结构由 Input() 唯一产出。
 */
import { Input } from '../component.ts';
import type { InputProps } from '../component.ts';
import { createInputBehavior } from '../behavior.ts';
import { toVue, mapVNode, type VueApi } from '#kaiwu/view-bindings';

export interface VueInputApi {
  h(tag: unknown, props: Record<string, unknown>, children?: unknown): unknown;
  defineComponent?(options: Record<string, unknown>): unknown;
  shallowRef?(value: unknown): { value: unknown };
  onUnmounted?(fn: () => void): void;
  useId?(): string;
}

export type VueInputProps = InputProps & { children?: string | number };

interface InputDomEvent { target?: { value?: unknown; key?: unknown } | null; key?: unknown }

export function toVueInputNode(Vue: VueInputApi, node: unknown): unknown {
  return toVue(Vue as VueApi, node);
}

export function createVueInputBinding(Vue: VueInputApi): unknown {
  if (!Vue || typeof Vue.h !== 'function') throw new TypeError('createVueInputBinding 需要注入 Vue.h');
  if (typeof Vue.defineComponent !== 'function') throw new TypeError('createVueInputBinding 需要 Vue.defineComponent');
  return Vue.defineComponent({
    name: 'KaiwuInput',
    inheritAttrs: false,
    setup(props: Record<string, unknown>, ctx?: { attrs?: Record<string, unknown> }) {
      const initial = { ...(ctx?.attrs ?? {}), ...props } as Record<string, unknown>;
      const { children: _c, ...initRest } = initial;
      const behavior = createInputBehavior(initRest);
      const tick: { value: unknown } = Vue.shallowRef ? Vue.shallowRef(0) : { value: 0 };
      const rerender = (): void => { tick.value = Number(tick.value) + 1; };
      const generatedId = Vue.useId?.();
      return () => {
        const all = { ...(ctx?.attrs ?? {}), ...props } as VueInputProps;
        const { children, ...rest } = all;
        behavior.setProps(rest as Record<string, unknown>);
        void tick.value;
        const viewProps = behavior.toProps();
        if (typeof rest.id === 'string' && rest.id) viewProps.id = rest.id;
        else if (rest.label && !viewProps.id && generatedId) viewProps.id = generatedId;
        const domProps: Record<string, unknown> = {
          ...viewProps,
          onChange: (event: InputDomEvent) => {
            if (behavior.dispatch({ type: 'input.change', value: event?.target?.value, source: 'input' })) rerender();
          },
          onBlur: (event: InputDomEvent) => {
            if (behavior.dispatch({ type: 'blur', value: event?.target?.value })) rerender();
          },
          onKeydown: (event: InputDomEvent) => {
            const key = event?.key ?? event?.target?.key;
            if (behavior.dispatch({ type: 'keydown', key: typeof key === 'string' ? key : undefined, value: event?.target?.value })) rerender();
          },
        };
        const node = Input(domProps as InputProps, children);
        const mapped = mapVNode(node, (tag, p) => tag === 'input' ? { ...p, onInput: p['onChange'] } : p);
        return toVueInputNode(Vue, mapped);
      };
    },
  });
}
