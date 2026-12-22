// A08 渲染与平台绑定层 · 标准组件多宿主薄绑定（React / Vue / Web Components）
// 宿主差异只在这里翻译；组件结构、状态、无障碍与外观全部复用同一份 A01/A02/A03/A10。
import { STANDARD_COMPONENTS } from '../A01_view/index-browser.mjs';
import { createStandardController, renderStandardVNode, STANDARD_COMPONENT_NAMES } from './standard.mjs';
import { toReact } from './vnode-translators.mjs';
import { toVue } from './vnode-translators.mjs';
import { mountStandard } from './standard-dom.mjs';

export function createStandardReactBindings(React, options = {}) {
  if (!React) throw new TypeError('createStandardReactBindings 需要注入 React 运行时');
  const bindings = {};
  const prefix = options.prefix || 'Std';
  for (const name of STANDARD_COMPONENT_NAMES) {
    const Component = (props = {}) => {
      const { children, ...rest } = props;
      let controllerRef = React.useRef?.(null);
      if (!controllerRef || controllerRef.current === null || controllerRef.current === undefined) {
        const created = createStandardController(name, rest);
        if (controllerRef) controllerRef.current = created;
        else controllerRef = { current: created };
      }
      const controller = controllerRef.current;
      React.useEffect?.(() => () => controller.destroy?.(), []);
      React.useEffect?.(() => { controller.setProps?.(rest); }, Object.values(rest));
      const state = React.useSyncExternalStore
        ? React.useSyncExternalStore(controller.subscribe, controller.getState, controller.getState)
        : controller.getState();
      const vnode = renderStandardVNode(name, { props: rest, content: children, state, dispatch: (ev) => controller.dispatch(ev) });
      return toReact(React, vnode, options);
    };
    const exportName = prefix + name.split('-').map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join('');
    bindings[exportName] = Component;
  }
  return bindings;
}

export function createStandardVueBindings(VueApi, options = {}) {
  if (!VueApi) throw new TypeError('createStandardVueBindings 需要注入 Vue 运行时');
  const bindings = {};
  const prefix = options.prefix || 'Std';
  for (const name of STANDARD_COMPONENT_NAMES) {
    const Component = VueApi.defineComponent({
      name: prefix + name,
      props: { content: { type: null, default: undefined } },
      setup(props, ctx) {
        let initial = {};
        if (ctx && ctx.attrs) initial = { ...ctx.attrs };
        const controller = createStandardController(name, initial);
        const state = VueApi.shallowRef(controller.getState());
        const stop = controller.subscribe((next) => { state.value = next; });
        if (VueApi.onUnmounted) VueApi.onUnmounted(() => { stop?.(); controller.destroy?.(); });
        return () => {
          const p = { ...(ctx?.attrs || {}) };
          const vnode = renderStandardVNode(name, { props: p, content: props.content, state: state.value, dispatch: (ev) => controller.dispatch(ev) });
          return toVue(VueApi, vnode, options);
        };
      },
    });
    const exportName = prefix + name.split('-').map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join('');
    bindings[exportName] = Component;
  }
  return bindings;
}

export function defineStandardElement(name, options = {}) {
  if (!Object.prototype.hasOwnProperty.call(STANDARD_COMPONENTS, name)) throw new RangeError(`未知标准组件：${String(name)}`);
  const registry = options.customElements || globalThis.customElements;
  const Base = options.HTMLElement || globalThis.HTMLElement;
  if (!registry || !Base) throw new TypeError('defineStandardElement 需要浏览器 customElements 与 HTMLElement');
  const tag = options.tag || `kw-${name}`;
  class StandardElement extends Base {
    connectedCallback() {
      const root = this.attachShadow ? this.attachShadow({ mode: 'open' }) : this;
      this.__handle = mountStandard(name, root, { ...(options.props || {}), ...(this.__props || {}) }, { ...options, content: this.__content !== undefined ? this.__content : options.content, document: this.ownerDocument || options.document });
    }
    disconnectedCallback() { this.__handle?.destroy(); this.__handle = null; }
    set props(value) { this.__props = value || {}; this.__handle?.update(this.__props); }
    set content(value) { this.__content = value; this.__handle?.update({}, value); }
  }
  registry.define(tag, StandardElement);
  return StandardElement;
}

export function defineStandardElements(options = {}) {
  const out = {};
  for (const name of STANDARD_COMPONENT_NAMES) out[name] = defineStandardElement(name, options);
  return out;
}
