/**
 * toast 的 Vue 宿主薄绑定：开启/关闭状态与回调由 createToastController 唯一负责；结构由 Toast() 唯一产出。
 */
import { Toast } from '../toast.ts';
import { createToastController } from '../controller.ts';
import { toVue, type VueApi } from '#kaiwu/view-bindings';

export interface VueToastApi {
  h(tag: unknown, props: Record<string, unknown>, children?: unknown): unknown;
  defineComponent?(options: Record<string, unknown>): unknown;
  shallowRef?(value: unknown): { value: unknown };
  onUnmounted?(fn: () => void): void;
  useId?(): string;
}

export interface VueToastProps {
  tone?: 'brand' | 'success' | 'warning' | 'danger' | 'info';
  title?: string;
  open?: boolean;
  dismissible?: boolean;
  icon?: string;
  id?: string;
  onClose?: (info?: { reason?: string }) => void;
  onOpenChange?: (open: boolean) => void;
  children?: string;
}

export function toVueToastNode(Vue: VueToastApi, node: unknown): unknown {
  return toVue(Vue as VueApi, node);
}

export function createVueToastBinding(Vue: VueToastApi): unknown {
  if (!Vue || typeof Vue.h !== 'function') throw new TypeError('createVueToastBinding 需要注入 Vue.h');
  if (typeof Vue.defineComponent !== 'function') throw new TypeError('createVueToastBinding 需要 Vue.defineComponent');
  return Vue.defineComponent({
    name: 'KaiwuToast',
    inheritAttrs: false,
    setup(props: Record<string, unknown>, ctx?: { attrs?: Record<string, unknown> }) {
      const initial = { ...(ctx?.attrs ?? {}), ...props } as VueToastProps;
      const controller = createToastController({ ...initial, content: initial.children ?? '' });
      const tick: { value: unknown } = Vue.shallowRef ? Vue.shallowRef(0) : { value: 0 };
      const unsubscribe = controller.subscribe(() => { tick.value = Number(tick.value) + 1; });
      Vue.onUnmounted?.(() => { unsubscribe(); controller.destroy(); });
      const generatedId = Vue.useId?.();
      return () => {
        const all = { ...(ctx?.attrs ?? {}), ...props } as VueToastProps;
        const text = all.children ?? '';
        controller.setProps({ ...all, content: text });
        void tick.value;
        const state = controller.getState();
        const { children: _c, onOpenChange: _o, onClose: _oc, ...rest } = all;
        void _c; void _o; void _oc;
        const vnode = Toast({
          ...rest, id: all.id || generatedId, open: state.open,
          onClose: () => controller.dispatch({ type: 'toast.close', reason: 'dismiss' }),
        }, text);
        return toVueToastNode(Vue, vnode);
      };
    },
  });
}
