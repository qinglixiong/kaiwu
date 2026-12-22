// A08 渲染与平台绑定层 · Vue 3 薄宿主绑定（调用方注入 vue 的 h/defineComponent/shallowRef/watchEffect/onUnmounted；可选 Teleport）
// 绑定只做三件事：VNode → h()、attrs 同步进控制器、shallowRef 订阅状态。
import { createComponentController, renderHeadless, HEADLESS_NAMES } from './runtime.mjs';

const VUE_ATTR_ALIAS = { class: 'class', for: 'for', tabindex: 'tabindex' };

export function toVue(VueApi, vnode, opts = {}) {
  const { h, Teleport } = VueApi;
  if (vnode === null || vnode === undefined || vnode === false || vnode === true) return null;
  if (typeof vnode === 'string' || typeof vnode === 'number') return vnode;
  if (Array.isArray(vnode)) return vnode.map((c) => toVue(VueApi, c, opts)).filter((c) => c !== null);
  const { tag, props = {}, children = [] } = vnode;
  const kids = (children ?? []).map((c) => toVue(VueApi, c, opts)).filter((c) => c !== null);
  if (tag === '#fragment') return h('template', {}, kids); // 片段：Vue 无 Fragment 节点，用无渲染分组
  if (tag === '#portal') {
    const target = opts.portalContainer ?? 'body';
    return Teleport ? h(Teleport, { to: typeof target === 'string' ? target : 'body' }, kids) : h('template', {}, kids);
  }
  const vp = {};
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined) continue;
    if (k === 'class') { vp.class = v; continue; }
    if (k === 'style') { vp.style = typeof v === 'string' ? v : v; continue; }
    if (k === 'for') { vp.for = v; continue; }
    if (VUE_ATTR_ALIAS[k]) { vp[k] = v; continue; }
    // on<Event> 拼写（onClick/onKeydown/onInput/onPointerenter）与 Vue h() 事件键一致
    vp[k] = v;
  }
  return h(tag, vp, kids);
}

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
