/**
 * checkbox 的 Vue 宿主薄绑定：结构由 Checkbox() 唯一产出，本文件只接 Vue 事件载荷与 id 生成。
 */
import { Checkbox } from '../component.ts';
import type { CheckboxProps } from '../component.ts';
import { toVue, mapVNode, type VueApi } from '#kaiwu/view-bindings';

export interface VueCheckboxApi {
  h(tag: unknown, props: Record<string, unknown>, children?: unknown): unknown;
  defineComponent?(options: Record<string, unknown>): unknown;
  useId?(): string;
}

export type VueCheckboxProps = CheckboxProps & { children?: unknown };

interface CheckboxDomEvent { target?: { checked?: unknown; value?: unknown } | null }

export function toVueCheckboxNode(Vue: VueCheckboxApi, node: unknown): unknown {
  return toVue(Vue as VueApi, node);
}

export function createVueCheckboxBinding(Vue: VueCheckboxApi): unknown {
  if (!Vue || typeof Vue.h !== 'function') throw new TypeError('createVueCheckboxBinding 需要注入 Vue.h');
  if (typeof Vue.defineComponent !== 'function') throw new TypeError('createVueCheckboxBinding 需要 Vue.defineComponent');
  return Vue.defineComponent({
    name: 'KaiwuCheckbox',
    inheritAttrs: false,
    setup(props: Record<string, unknown>, ctx?: { attrs?: Record<string, unknown> }) {
      const generatedId = Vue.useId?.();
      return () => {
        const { children, onChange, ...rest } = { ...(ctx?.attrs ?? {}), ...props } as VueCheckboxProps;
        const needsId = rest.id === undefined && (children !== undefined || rest.label !== undefined || rest.hint !== undefined || rest.error !== undefined);
        const node = Checkbox({ ...rest, ...(needsId && generatedId ? { id: generatedId } : {}), onChange }, children as never);
        const mapped = mapVNode(node, (tag, props) => tag === 'input' ? {
          ...props,
          ...(typeof rest.checked === 'boolean' ? { checked: rest.checked } : {}),
          onChange: (event: CheckboxDomEvent) => onChange?.({ checked: Boolean(event?.target?.checked), value: event?.target?.value === undefined ? undefined : String(event.target.value) }),
        } : props);
        return toVueCheckboxNode(Vue, mapped);
      };
    },
  });
}
