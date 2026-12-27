/**
 * Vue 宿主绑定适配器（S06）：注入 Vue API，不 import Vue，不打包框架。
 * 生命周期、事件映射、受控 props 更新与 effect 顺序由 controller + 本文件共同负责。
 */
import { renderSelectView } from '../view.ts';
import type { SelectState } from '../core.ts';
import { createSelectController } from './controller.ts';
import type { SelectBindingProps, SelectController } from './controller.ts';

export interface VueSelectApi {
  h(tag: unknown, props: Record<string, unknown>, children?: unknown): unknown;
  defineComponent?(options: Record<string, unknown>): unknown;
  shallowRef?(value: unknown): { value: unknown };
  onUnmounted?(fn: () => void): void;
  useId?(): string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** 把 01-vnode-v1 节点翻译为 Vue 渲染函数节点（不修改输入，不读写外部状态）。 */
export function toVueSelectNode(Vue: VueSelectApi, node: unknown): unknown {
  if (node === null || node === undefined || node === false || node === true) return null;
  if (typeof node === 'string' || typeof node === 'number') return node;
  if (Array.isArray(node)) {
    return node.map((child) => toVueSelectNode(Vue, child)).filter((child) => child !== null);
  }
  if (!isRecord(node) || typeof node['tag'] !== 'string') return null;
  const props = isRecord(node['props']) ? node['props'] : {};
  const children = Array.isArray(node['children']) ? node['children'] : [];
  const translatedProps: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined) continue;
    if (key === 'class') { translatedProps['class'] = value; continue; }
    if (key === 'for') { translatedProps['for'] = value; continue; }
    if (key === 'tabindex') { translatedProps['tabindex'] = value; continue; }
    if (key === 'readonly') { translatedProps['readonly'] = value; continue; }
    translatedProps[key] = value;
  }
  const translatedChildren = children
    .map((child) => toVueSelectNode(Vue, child))
    .filter((child) => child !== null);
  return Vue.h(node['tag'], translatedProps, translatedChildren);
}

const SELECT_PROPS: Record<string, unknown> = {
  options: { type: Array, default: () => [] },
  value: { type: [String, Number], default: undefined },
  disabled: { type: Boolean, default: false },
  open: { type: Boolean, default: false },
  placeholder: { type: String, default: undefined },
  size: { type: String, default: 'md' },
  invalid: { type: Boolean, default: false },
  name: { type: String, default: undefined },
  id: { type: String, default: undefined },
  label: { type: String, default: undefined },
  'aria-label': { type: String, default: undefined },
  onChange: { type: Function, default: undefined },
  onOpenChange: { type: Function, default: undefined },
};

export type VueSelectProps = SelectBindingProps & {
  id?: string | undefined;
  label?: string | undefined;
  placeholder?: string | undefined;
  size?: 'sm' | 'md' | 'lg' | undefined;
  invalid?: boolean | undefined;
  name?: string | undefined;
  'aria-label'?: string | undefined;
  [dataOrAria: `data-${string}` | `aria-${string}`]: unknown;
};

export function createVueSelectBinding(Vue: VueSelectApi): unknown {
  if (!Vue || typeof Vue.h !== 'function') throw new TypeError('createVueSelectBinding 需要注入 Vue.h');
  if (typeof Vue.defineComponent !== 'function') throw new TypeError('createVueSelectBinding 需要 Vue.defineComponent');
  const defineComponent = Vue.defineComponent.bind(Vue);
  return defineComponent({
    name: 'KaiwuSelect',
    props: SELECT_PROPS,
    setup(props: Record<string, unknown>) {
      const controller: SelectController = createSelectController(props as SelectBindingProps);
      const generatedId = typeof Vue.useId === 'function' ? Vue.useId() : undefined;
      const tick: { value: unknown } = Vue.shallowRef ? Vue.shallowRef(0) : { value: 0 };
      const unsubscribe = controller.subscribe(() => {
        tick.value = Number(tick.value) + 1;
      });
      if (typeof Vue.onUnmounted === 'function') {
        Vue.onUnmounted(() => {
          unsubscribe();
          controller.destroy();
        });
      }
      return () => {
        if (!controller.isDestroyed()) controller.syncProps(props as SelectBindingProps);
        void tick.value;
        const viewProps = {
          ...(props as Record<string, unknown>),
          id: typeof props['id'] === 'string' && props['id'] ? props['id'] : generatedId,
        };
        const vnode = renderSelectView(controller.getModel(), controller.getState(), viewProps, controller.dispatch);
        return toVueSelectNode(Vue, vnode);
      };
    },
  });
}

export type { SelectState };