// A08 渲染与平台绑定层 · Vue 3 薄宿主绑定（调用方注入 vue 的 h/defineComponent/shallowRef/watchEffect/onUnmounted；可选 Teleport）
// 绑定只做三件事：VNode → h()、attrs 同步进控制器、shallowRef 订阅状态。
import { createComponentController, renderHeadless, HEADLESS_NAMES } from './runtime.mjs';

import { toVue } from './vnode-translators.mjs';
export { toVue };

export function createVueBindings(VueApi, opts = {}) {
  const { defineComponent, h, shallowRef, watchEffect, onUnmounted } = VueApi;
  if (!defineComponent || !h || !shallowRef || !watchEffect || !onUnmounted) {
    throw new Error('createVueBindings 需要注入 vue 的 defineComponent/h/shallowRef/watchEffect/onUnmounted');
  }
  const cache = new Map();
  function bind(name) {
    if (!HEADLESS_NAMES.includes(name)) throw new Error(`未知无头组件：${name}`);
    if (cache.has(name)) return cache.get(name);
    const Bind = defineComponent({
      name: `Headless${name[0].toUpperCase()}${name.slice(1)}`,
      inheritAttrs: false,
      setup(_props, { attrs }) {
        const ctrl = createComponentController(name, { ...attrs });
        const state = shallowRef(ctrl.getState());
        const off = ctrl.subscribe((s) => { state.value = s; });
        watchEffect(() => { ctrl.setProps({ ...attrs }); });
        onUnmounted(() => { off(); ctrl.destroy(); });
        return () => toVue(VueApi, renderHeadless(name, {
          props: { ...attrs },
          state: state.value,
          dispatch: (ev) => ctrl.dispatch(ev),
        }), opts);
      },
    });
    cache.set(name, Bind);
    return Bind;
  }
  return bind;
}
