/**
 * switch 的 Vue 宿主薄绑定：结构由 Switch() 唯一产出，本文件只接 Vue 事件载荷与 id 生成。
 */
import { Switch } from '../component.ts';
import type { SwitchProps } from '../component.ts';
import { toVue, mapVNode, type VueApi } from '#kaiwu/view-bindings';

export interface VueSwitchApi {
  h(tag: unknown, props: Record<string, unknown>, children?: unknown): unknown;
  defineComponent?(options: Record<string, unknown>): unknown;
  useId?(): string;
}

export type VueSwitchProps = SwitchProps & { children?: unknown };

interface SwitchDomEvent { target?: { checked?: unknown; value?: unknown } | null }

export function toVueSwitchNode(Vue: VueSwitchApi, node: unknown): unknown {
  return toVue(Vue as VueApi, node);
}

export function createVueSwitchBinding(Vue: VueSwitchApi): unknown {
  if (!Vue || typeof Vue.h !== 'function') throw new TypeError('createVueSwitchBinding 需要注入 Vue.h');
  if (typeof Vue.defineComponent !== 'function') throw new TypeError('createVueSwitchBinding 需要 Vue.defineComponent');
  return Vue.defineComponent({
    name: 'KaiwuSwitch',
    inheritAttrs: false,
    setup(props: Record<string, unknown>, ctx?: { attrs?: Record<string, unknown> }) {
      const generatedId = Vue.useId?.();
      return () => {
        const { children, onChange, ...rest } = { ...(ctx?.attrs ?? {}), ...props } as VueSwitchProps;
        const needsId = rest.id === undefined && (children !== undefined || rest.label !== undefined || rest.hint !== undefined || rest.error !== undefined);
        const node = Switch({ ...rest, ...(needsId && generatedId ? { id: generatedId } : {}), onChange }, children as never);
        const mapped = mapVNode(node, (tag, props) => tag === 'input' ? {
          ...props,
          ...(typeof rest.checked === 'boolean' ? { checked: rest.checked } : {}),
          onChange: (event: SwitchDomEvent) => onChange?.({ checked: Boolean(event?.target?.checked), value: event?.target?.value === undefined ? undefined : String(event.target.value) }),
        } : props);
        return toVueSwitchNode(Vue, mapped);
      };
    },
  });
}
