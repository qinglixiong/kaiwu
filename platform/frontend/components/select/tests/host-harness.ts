/**
 * 真实宿主浏览器夹具入口（仅测试构建用，不是资产/产品运行时）。
 * 由 host-bindings.test.ts 用 esbuild 打包成 IIFE 后在 Playwright 页面中驱动。
 */
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import * as Vue from 'vue';
import { createReactSelectBinding } from '../src/bindings/react.ts';
import type { ReactSelectApi } from '../src/bindings/react.ts';
import { createVueSelectBinding } from '../src/bindings/vue.ts';
import type { VueSelectApi } from '../src/bindings/vue.ts';
import type { SelectEffect, SelectOption, SelectValue } from '../src/core.ts';

type Framework = 'react' | 'vue';

interface HarnessProps {
  options?: readonly SelectOption[];
  value?: SelectValue;
  disabled?: boolean;
  label?: string;
  id?: string;
  name?: string;
  placeholder?: string;
  size?: string;
  invalid?: boolean;
}

const ReactSelect = createReactSelectBinding(React as unknown as ReactSelectApi) as unknown as React.ComponentType<Record<string, unknown>>;
const VueSelect = createVueSelectBinding(Vue as unknown as VueSelectApi);

interface Instance {
  container: HTMLElement | null;
  props: HarnessProps;
  log: SelectEffect[];
  react: {
    root: ReturnType<typeof createRoot>;
    render: (props: HarnessProps) => void;
  } | undefined;
  vue: {
    app: Vue.App<Element>;
    state: { props: HarnessProps };
    render: () => unknown;
    rerender: () => void;
  } | undefined;
}

const instances: Record<Framework, Instance> = {
  react: { container: null, props: {}, log: [], react: undefined, vue: undefined },
  vue: { container: null, props: {}, log: [], react: undefined, vue: undefined },
};

function withCallbacks(instance: Instance, props: HarnessProps = instance.props): Record<string, unknown> {
  return {
    ...props,
    onChange: (value: SelectValue) => { instance.log.push({ type: 'value-changed', value }); },
    onOpenChange: (open: boolean) => { instance.log.push({ type: 'open-changed', open }); },
  };
}

function mountReact(props: HarnessProps): void {
  const container = document.getElementById('react-root');
  if (!container) throw new Error('缺少 #react-root');
  const instance = instances.react;
  instance.props = { ...props };
  instance.log = [];
  instance.container = container;
  const root = createRoot(container);
  instance.react = {
    root,
    render: (next: HarnessProps) => {
      instance.props = next;
      root.render(React.createElement(ReactSelect, withCallbacks(instance)));
    },
  };
  instance.react.render(instance.props);
}

function mountVue(props: HarnessProps): void {
  const container = document.getElementById('vue-root');
  if (!container) throw new Error('缺少 #vue-root');
  const instance = instances.vue;
  instance.props = { ...props };
  instance.log = [];
  instance.container = container;
  const state = Vue.reactive({ props: instance.props });
  const rerender = (): void => {
    state.props = { ...instance.props };
  };
  const app = Vue.createApp({
    setup() {
      return () => Vue.h(VueSelect as never, withCallbacks(instance, state.props));
    },
  });
  app.mount(container);
  instance.vue = { app, state, render: () => Vue.h(VueSelect as never, withCallbacks(instance, state.props)), rerender };
}

const handlers: Record<Framework, { mount: (props: HarnessProps) => void; unmount: () => void; setProps: (patch: HarnessProps) => void }> = {
  react: {
    mount: mountReact,
    unmount: () => {
      const instance = instances.react;
      instance.react?.root.unmount();
      instance.react = undefined;
      if (instance.container) instance.container.innerHTML = '';
    },
    setProps: (patch) => {
      const instance = instances.react;
      instance.props = { ...instance.props, ...patch };
      instance.react?.render(instance.props);
    },
  },
  vue: {
    mount: mountVue,
    unmount: () => {
      const instance = instances.vue;
      instance.vue?.app.unmount();
      instance.vue = undefined;
      if (instance.container) instance.container.innerHTML = '';
    },
    setProps: (patch) => {
      const instance = instances.vue;
      instance.props = { ...instance.props, ...patch };
      instance.vue?.rerender();
    },
  },
};

(globalThis as unknown as { __KAIWU_SELECT_HARNESS__: unknown }).__KAIWU_SELECT_HARNESS__ = {
  mount: (framework: Framework, props: HarnessProps) => handlers[framework].mount(props),
  unmount: (framework: Framework) => handlers[framework].unmount(),
  setProps: (framework: Framework, patch: HarnessProps) => handlers[framework].setProps(patch),
  getLog: (framework: Framework) => instances[framework].log.slice(),
  clearLog: (framework: Framework) => { instances[framework].log = []; },
};