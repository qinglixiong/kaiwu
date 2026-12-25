// 宿主薄绑定工厂（注入宿主 API，零硬依赖），竖切自 design-system/A08_rendering/src/standard-bindings.mjs
import { toReact, toVue } from './translate.ts';
import type { ReactApi, VueApi } from './translate.ts';

export interface HostBindingOptions {
  prefix?: string;
  createPortal?: (el: unknown, container: unknown) => unknown;
  portalContainer?: unknown;
  customElements?: { define(tag: string, ctor: unknown): void };
  HTMLElement?: unknown;
  props?: Record<string, unknown>;
  content?: unknown;
  tag?: string;
  [key: string]: unknown;
}

export interface ControllerLike {
  getState: () => unknown;
  subscribe: (fn: (s: unknown) => void) => () => void;
  dispatch: (ev: Record<string, unknown>) => void | boolean;
  setProps: (p: Record<string, unknown>) => void;
  destroy: () => void;
}

export type ComponentFactory = (name: string, props: Record<string, unknown>) => ControllerLike;

export function createReactBindings(
  React: ReactApi,
  factory: ComponentFactory,
  names: readonly string[],
  options: HostBindingOptions = {},
): Record<string, (props?: Record<string, unknown>) => unknown> {
  if (!React) throw new TypeError('createReactBindings 需要注入 React 运行时');
  const bindings: Record<string, (props?: Record<string, unknown>) => unknown> = {};
  const prefix = options.prefix || 'Std';
  for (const name of names) {
    const Component = (props: Record<string, unknown> = {}): unknown => {
      const { children, ...rest } = props;
      const refBox = React.useRef?.(null) ?? { current: null as unknown };
      if (refBox.current == null) refBox.current = factory(name, rest);
      const controller = refBox.current as ControllerLike;
      React.useEffect?.(() => () => controller.destroy?.(), []);
      React.useEffect?.(() => { controller.setProps?.(rest); }, Object.values(rest));
      const state = React.useSyncExternalStore
        ? React.useSyncExternalStore(controller.subscribe, controller.getState, controller.getState)
        : controller.getState();
      return toReact(React, { tag: 'div', props: { 'data-component': name, 'data-state': JSON.stringify(state) }, children: [children] }, options);
    };
    const exportName = prefix + name.split('-').map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join('');
    bindings[exportName] = Component;
  }
  return bindings;
}

export function createVueBindings(
  VueApi: VueApi,
  factory: ComponentFactory,
  names: readonly string[],
  options: HostBindingOptions = {},
): Record<string, unknown> {
  if (!VueApi) throw new TypeError('createVueBindings 需要注入 Vue 运行时');
  const defineComponent = VueApi.defineComponent;
  if (!defineComponent) throw new TypeError('createVueBindings 需要注入 Vue defineComponent');
  const bindings: Record<string, unknown> = {};
  const prefix = options.prefix || 'Std';
  for (const name of names) {
    const Component = defineComponent({
      name: prefix + name,
      setup(_props: unknown, ctx: { attrs?: Record<string, unknown> }) {
        const controller = factory(name, { ...(ctx?.attrs || {}) });
        const shallowRef = VueApi.shallowRef;
        const state = shallowRef ? shallowRef(controller.getState()) : { value: controller.getState() };
        const stop = controller.subscribe((next: unknown) => { state.value = next; });
        if (VueApi.onUnmounted) VueApi.onUnmounted(() => { stop?.(); controller.destroy?.(); });
        return () => toVue(VueApi, { tag: 'div', props: { 'data-component': name, 'data-state': JSON.stringify(state.value) } }, options);
      },
    });
    const exportName = prefix + name.split('-').map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join('');
    bindings[exportName] = Component;
  }
  return bindings;
}

export function defineStandardElement(
  name: string,
  mount: (name: string, root: unknown, props: Record<string, unknown>, options: Record<string, unknown>) => { destroy: () => void; update: (p: Record<string, unknown>, c?: unknown) => void },
  options: HostBindingOptions = {},
): string {
  const globals = globalThis as unknown as {
    customElements?: { define(tag: string, ctor: unknown): void };
    HTMLElement?: new () => { attachShadow?(init: { mode: string }): unknown };
  };
  const registry = options.customElements || globals.customElements;
  const Base = (options.HTMLElement as (new () => { attachShadow?(init: { mode: string }): unknown }) | undefined) || globals.HTMLElement;
  if (!registry || !Base) throw new TypeError('defineStandardElement 需要浏览器 customElements 与 HTMLElement');
  const tag = options.tag || 'kw-' + name;
  class StandardElement extends Base {
    __props?: Record<string, unknown> | undefined;
    __content?: unknown;
    __handle?: { destroy(): void; update(p: Record<string, unknown>, c?: unknown): void } | undefined;
    connectedCallback() {
      const root = this.attachShadow ? this.attachShadow({ mode: 'open' }) : this;
      this.__handle = mount(name, root, { ...(options.props || {}), ...(this.__props || {}) }, { ...options, content: this.__content !== undefined ? this.__content : options.content });
    }
    disconnectedCallback() { this.__handle?.destroy(); this.__handle = undefined; }
    set props(value: Record<string, unknown>) {
      const next = value || {};
      this.__props = next;
      this.__handle?.update(next);
    }
    set content(value: unknown) { this.__content = value; this.__handle?.update({}, value); }
  }
  registry.define(tag, StandardElement);
  return tag;
}
